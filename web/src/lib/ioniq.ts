import { encodeFunctionData, erc20Abi, type Address, type Hex } from "viem";
import { ioniqAccountAbi, ioniqFactoryAbi, ioniqNamesAbi } from "./abis";
import { publicClient } from "./clients";
import { ioniq } from "./config";
import { signChallenge, type Passkey } from "./passkey";

/** What the app remembers about the signed-in person (localStorage; no secrets). */
export interface Profile {
  account: Address;
  qx: Hex;
  qy: Hex;
  credentialId?: string;
  name?: string;
}

export interface Call {
  target: Address;
  value: bigint;
  data: Hex;
}

export type Stage = "authorize" | "sending" | "confirming";

const PROFILE_KEY = "ioniq.profile.v1";

export function loadProfile(): Profile | null {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    return raw ? (JSON.parse(raw) as Profile) : null;
  } catch {
    return null;
  }
}

export function saveProfile(p: Profile) {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
}

export function clearProfile() {
  localStorage.removeItem(PROFILE_KEY);
}

// ---------------------------------------------------------------- relayer

export async function postRelay(body: Record<string, unknown>): Promise<{ hash: Hex | null; account?: Address }> {
  const res = await fetch("/api/relay", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as { hash?: Hex | null; account?: Address; error?: string };
  if (!res.ok) throw new Error(json.error ?? "ioniq couldn't send that. Please try again.");
  return { hash: json.hash ?? null, account: json.account };
}

export const wire = (calls: Call[]) => calls.map((c) => ({ target: c.target, value: c.value.toString(), data: c.data }));

/** Waits for the transaction; throws a plain sentence if it failed. */
export async function confirmTx(hash: Hex) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 90_000, pollingInterval: 1_000 });
  if (receipt.status !== "success") throw new Error("That didn't go through. Nothing was charged.");
  return receipt;
}

// ---------------------------------------------------------------- account

export async function createAccount(pk: Passkey): Promise<Address> {
  const { hash, account } = await postRelay({ kind: "create", qx: pk.qx, qy: pk.qy });
  if (hash) await confirmTx(hash);
  if (!account) throw new Error("Couldn't create your account. Please try again.");
  return account;
}

/** Runs `calls` from the account after one Face ID. Resolves with the transaction hash once confirmed. */
export async function sendWithPasskey(profile: Profile, calls: Call[], onStage?: (s: Stage) => void): Promise<Hex> {
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
  const challenge = await publicClient.readContract({
    address: profile.account,
    abi: ioniqAccountAbi,
    functionName: "passkeyChallenge",
    args: [calls, deadline],
  });
  onStage?.("authorize");
  const { assertion } = await signChallenge(challenge, profile.credentialId);
  onStage?.("sending");
  const { hash } = await postRelay({
    kind: "passkey",
    account: profile.account,
    calls: wire(calls),
    deadline: deadline.toString(),
    auth: assertion,
  });
  if (!hash) throw new Error("ioniq couldn't send that. Please try again.");
  onStage?.("confirming");
  await confirmTx(hash);
  return hash;
}

/** Sign in on this device with an existing passkey: works out which account it controls. */
export async function signInWithPasskey(): Promise<Profile> {
  const { factory, names } = ioniq();
  const challenge = `0x${Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("")}` as Hex;
  const signed = await signChallenge(challenge);
  for (const key of signed.candidates) {
    const account = await publicClient.readContract({
      address: factory,
      abi: ioniqFactoryAbi,
      functionName: "getAddress",
      args: [key.qx, key.qy],
    });
    const exists = await publicClient.readContract({ address: factory, abi: ioniqFactoryAbi, functionName: "isAccount", args: [account] });
    if (exists) {
      const name = await publicClient.readContract({ address: names, abi: ioniqNamesAbi, functionName: "nameOf", args: [account] });
      return { account, qx: key.qx, qy: key.qy, credentialId: signed.credentialId, name: name || undefined };
    }
  }
  throw new Error("We couldn't find an ioniq account for that passkey. Create a new one instead.");
}

// ---------------------------------------------------------------- reads

export async function balanceOf(account: Address): Promise<bigint> {
  return publicClient.readContract({ address: ioniq().token, abi: erc20Abi, functionName: "balanceOf", args: [account] });
}

export async function resolveName(name: string): Promise<Address | null> {
  const a = await publicClient.readContract({ address: ioniq().names, abi: ioniqNamesAbi, functionName: "resolve", args: [name] });
  return /^0x0{40}$/i.test(a) ? null : a;
}

export async function nameOf(account: Address): Promise<string | null> {
  const n = await publicClient.readContract({ address: ioniq().names, abi: ioniqNamesAbi, functionName: "nameOf", args: [account] });
  return n || null;
}

// ---------------------------------------------------------------- call builders

export function payCall(from: Address, to: Address, units: bigint, memo: string): Call {
  return {
    target: from,
    value: 0n,
    data: encodeFunctionData({ abi: ioniqAccountAbi, functionName: "transferWithMemo", args: [to, units, memo] }),
  };
}

export function registerNameCall(name: string): Call {
  return { target: ioniq().names, value: 0n, data: encodeFunctionData({ abi: ioniqNamesAbi, functionName: "register", args: [name] }) };
}

export function approveCall(spender: Address, units: bigint): Call {
  return { target: ioniq().token, value: 0n, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spender, units] }) };
}
