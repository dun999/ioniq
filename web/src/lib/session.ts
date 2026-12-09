"use client";

import { useQuery } from "@tanstack/react-query";
import { encodeFunctionData, toHex, type Address, type Hex } from "viem";
import { useIoniq } from "@/components/ioniq-provider";
import { ioniqAccountAbi } from "./abis";
import { publicClient } from "./clients";
import { confirmTx, postRelay, wire, type Call, type Profile, type Stage } from "./ioniq";

/**
 * The assistant's spending key. It's a P-256 key made by WebCrypto on this device and stored non-extractable in
 * IndexedDB: the page can ask it to sign, but nobody (not even this code) can read the private half. The account
 * contract lets it spend only within limits the person set with Face ID, and only on payments to people and groups.
 */
export interface SessionKey {
  keyId: Hex;
  qx: Hex;
  qy: Hex;
  privateKey: CryptoKey;
}

export interface SessionStatus {
  active: boolean;
  perTxCap: bigint;
  remainingToday: bigint;
  expiresAt: number; // unix seconds
}

const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const DB = "ioniq";
const STORE = "session-keys";

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

const keyName = (account: Address) => `session:${account.toLowerCase()}`;

export async function loadSessionKey(account: Address): Promise<SessionKey | null> {
  try {
    return (await idb<SessionKey | undefined>("readonly", (s) => s.get(keyName(account)))) ?? null;
  } catch {
    return null;
  }
}

export async function forgetSessionKey(account: Address) {
  await idb("readwrite", (s) => s.delete(keyName(account))).catch(() => {});
}

/** Makes a new device key (not yet allowed to spend: that needs grantSession, approved with Face ID). Save it once granted. */
export async function newSessionKey(account: Address): Promise<SessionKey> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)); // 0x04 ‖ x ‖ y
  const qx = toHex(raw.slice(1, 33));
  const qy = toHex(raw.slice(33, 65));
  const keyId = await publicClient.readContract({ address: account, abi: ioniqAccountAbi, functionName: "sessionKeyId", args: [qx, qy] });
  return { keyId, qx, qy, privateKey: pair.privateKey };
}

export async function saveSessionKey(account: Address, key: SessionKey) {
  await idb("readwrite", (s) => s.put(key, keyName(account)));
}

export async function readSessionStatus(account: Address, keyId: Hex): Promise<SessionStatus> {
  const [active, perTxCap, remainingToday, expiresAt] = await publicClient.readContract({
    address: account,
    abi: ioniqAccountAbi,
    functionName: "sessionStatus",
    args: [keyId],
  });
  return { active, perTxCap, remainingToday, expiresAt: Number(expiresAt) };
}

/** Whether a batch spending `spend` can go through the assistant key without Face ID. */
export function withinLimits(status: SessionStatus | null | undefined, spend: bigint): boolean {
  if (!status?.active) return false;
  if (status.expiresAt * 1000 < Date.now() + 60_000) return false;
  return spend <= status.perTxCap && spend <= status.remainingToday;
}

// ---------------------------------------------------------------- calls (all onlySelf: they run through a passkey batch)

export const grantSessionCall = (account: Address, key: SessionKey, perTxCap: bigint, dailyCap: bigint, expiresAt: number): Call => ({
  target: account,
  value: 0n,
  data: encodeFunctionData({ abi: ioniqAccountAbi, functionName: "grantSession", args: [key.qx, key.qy, perTxCap, dailyCap, BigInt(expiresAt)] }),
});

export const revokeSessionCall = (account: Address, keyId: Hex): Call => ({
  target: account,
  value: 0n,
  data: encodeFunctionData({ abi: ioniqAccountAbi, functionName: "revokeSession", args: [keyId] }),
});

export const revokeAllSessionsCall = (account: Address): Call => ({
  target: account,
  value: 0n,
  data: encodeFunctionData({ abi: ioniqAccountAbi, functionName: "revokeAllSessions" }),
});

// ---------------------------------------------------------------- send

/** Runs `calls` signed by the device key: no Face ID. The contract enforces the limits and the allowed calls. */
export async function sendWithSession(profile: Profile, key: SessionKey, calls: Call[], onStage?: (s: Stage) => void): Promise<Hex> {
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
  const digest = await publicClient.readContract({
    address: profile.account,
    abi: ioniqAccountAbi,
    functionName: "sessionDigest",
    args: [key.keyId, calls, deadline],
  });
  onStage?.("sending");
  // WebCrypto hashes the data with SHA-256 before signing, so this signs sha256(digest) — what the contract checks.
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key.privateKey, hexBytes(digest)));
  const r = BigInt(toHex(sig.slice(0, 32)));
  let s = BigInt(toHex(sig.slice(32, 64)));
  if (s > N / 2n) s = N - s; // the verifier only accepts low-s signatures
  const { hash } = await postRelay({
    kind: "session",
    account: profile.account,
    keyId: key.keyId,
    calls: wire(calls),
    deadline: deadline.toString(),
    r: toHex(r, { size: 32 }),
    s: toHex(s, { size: 32 }),
  });
  if (!hash) throw new Error("ioniq couldn't send that. Please try again.");
  onStage?.("confirming");
  await confirmTx(hash);
  return hash;
}

function hexBytes(h: Hex): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer((h.length - 2) / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(2 + i * 2, 4 + i * 2), 16);
  return out;
}

// ---------------------------------------------------------------- hook

/** This device's assistant key (if any) and what it may still spend, refreshed from the account. */
export function useAssistantSession() {
  const { profile } = useIoniq();
  return useQuery({
    queryKey: ["assistant-session", profile?.account],
    enabled: Boolean(profile),
    refetchInterval: 20_000,
    queryFn: async (): Promise<{ key: SessionKey | null; status: SessionStatus | null }> => {
      const key = await loadSessionKey(profile!.account);
      if (!key) return { key: null, status: null };
      return { key, status: await readSessionStatus(profile!.account, key.keyId) };
    },
  });
}
