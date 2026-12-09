#!/usr/bin/env node
// End-to-end smoke test against a running dev server on the local fork (no browser needed).
// It does what the app does: create accounts via the relayer, sign WebAuthn-format assertions with a
// software P-256 key, claim usernames, get the welcome bonus, pay with a note, read activity.
// Usage (from web/): node scripts/smoke-fork.mjs [http://localhost:3000]
import { createPublicClient, http, encodeFunctionData, concat, sha256, bytesToHex, hexToBytes, erc20Abi, formatUnits } from "viem";
import { p256 } from "@noble/curves/nist.js";
import { readFileSync } from "node:fs";

const BASE = process.argv[2] ?? "http://localhost:3000";
const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => l.split(/=(.*)/s).slice(0, 2)),
);
const accountAbi = JSON.parse(readFileSync(new URL("../../contracts/out/IoniqAccount.sol/IoniqAccount.json", import.meta.url))).abi;
const namesAbi = JSON.parse(readFileSync(new URL("../../contracts/out/IoniqNames.sol/IoniqNames.json", import.meta.url))).abi;

const client = createPublicClient({ transport: http(`${BASE}/api/rpc`) });
const PREFIX = '{"type":"webauthn.get","challenge":"';
const b64url = (b) => Buffer.from(b).toString("base64url");
const hex32 = (n) => `0x${n.toString(16).padStart(64, "0")}`;
const ok = (m) => console.log(`  ✓ ${m}`);
const die = (m) => {
  console.error(`  ✗ ${m}`);
  process.exit(1);
};

async function post(path, body) {
  const res = await fetch(`${BASE}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, json: await res.json() };
}

function newKey() {
  const secret = p256.utils.randomSecretKey();
  const pub = p256.getPublicKey(secret, false);
  return { secret, qx: bytesToHex(pub.slice(1, 33)), qy: bytesToHex(pub.slice(33)) };
}

function assertionFor(key, challenge) {
  const authData = concat([sha256(new TextEncoder().encode("localhost"), "bytes"), new Uint8Array([5, 0, 0, 0, 1])]);
  const suffix = `,"origin":"${BASE}","crossOrigin":false}`;
  const clientData = new TextEncoder().encode(`${PREFIX}${b64url(hexToBytes(challenge))}"${suffix}`);
  const hash = sha256(concat([authData, sha256(clientData, "bytes")]), "bytes");
  const sig = p256.Signature.fromBytes(p256.sign(hash, key.secret, { prehash: false, lowS: true }), "compact");
  return { authenticatorData: bytesToHex(authData), clientDataSuffix: suffix, r: hex32(sig.r), s: hex32(sig.s) };
}

async function passkeyExec(key, account, calls) {
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
  const challenge = await client.readContract({ address: account, abi: accountAbi, functionName: "passkeyChallenge", args: [calls, deadline] });
  const auth = assertionFor(key, challenge);
  const body = { kind: "passkey", account, calls: calls.map((c) => ({ ...c, value: "0" })), deadline: deadline.toString(), auth };
  const r = await post("/api/relay", body);
  if (r.status !== 200) return { error: r.json.error, body };
  await client.waitForTransactionReceipt({ hash: r.json.hash });
  return { hash: r.json.hash, body };
}

async function onboard(name) {
  const key = newKey();
  const created = await post("/api/relay", { kind: "create", qx: key.qx, qy: key.qy });
  if (created.status !== 200) die(`create ${name}: ${created.json.error}`);
  if (created.json.hash) await client.waitForTransactionReceipt({ hash: created.json.hash });
  const account = created.json.account;
  const reg = await passkeyExec(key, account, [
    { target: env.NEXT_PUBLIC_NAMES, value: 0n, data: encodeFunctionData({ abi: namesAbi, functionName: "register", args: [name] }) },
  ]);
  if (reg.error) die(`register @${name}: ${reg.error}`);
  ok(`@${name} → ${account}`);
  return { key, account, name };
}

const suffix = Math.random().toString(36).slice(2, 7);
console.log(`Smoke test against ${BASE}`);
const rina = await onboard(`rina_${suffix}`);
const ben = await onboard(`ben_${suffix}`);

const bonus = await post("/api/faucet", { account: rina.account });
if (bonus.status !== 200) die(`faucet: ${bonus.json.error}`);
await client.waitForTransactionReceipt({ hash: bonus.json.hash });
const bal = await client.readContract({ address: env.NEXT_PUBLIC_TOKEN, abi: erc20Abi, functionName: "balanceOf", args: [rina.account] });
ok(`welcome bonus: $${formatUnits(bal, 6)}`);

const again = await post("/api/faucet", { account: rina.account });
again.status === 409 ? ok(`second bonus refused: "${again.json.error}"`) : die("second bonus was not refused");

const pay = await passkeyExec(rina.key, rina.account, [
  { target: rina.account, value: 0n, data: encodeFunctionData({ abi: accountAbi, functionName: "transferWithMemo", args: [ben.account, 5_000000n, "coffee ☕"] }) },
]);
if (pay.error) die(`pay: ${pay.error}`);
ok(`@${rina.name} paid @${ben.name} $5 "coffee ☕" (${pay.hash.slice(0, 10)}…)`);

const replay = await post("/api/relay", pay.body);
replay.status === 400 ? ok(`replay refused: "${replay.json.error}"`) : die(`replay not refused (${replay.status})`);

const tooMuch = await passkeyExec(rina.key, rina.account, [
  { target: rina.account, value: 0n, data: encodeFunctionData({ abi: accountAbi, functionName: "transferWithMemo", args: [ben.account, 1_000_000000n, "too much"] }) },
]);
tooMuch.error ? ok(`overspend refused: "${tooMuch.error}"`) : die("overspend went through");

const taken = await passkeyExec(ben.key, ben.account, [
  { target: env.NEXT_PUBLIC_NAMES, value: 0n, data: encodeFunctionData({ abi: namesAbi, functionName: "register", args: [rina.name] }) },
]);
taken.error ? ok(`taken name refused: "${taken.error}"`) : die("taken name went through");

for (const who of [rina, ben]) {
  const res = await fetch(`${BASE}/api/activity?account=${who.account}`);
  const { items } = await res.json();
  const p = items.find((i) => i.kind === "payment");
  if (!p) die(`no payment in @${who.name}'s activity: ${JSON.stringify(items)}`);
  ok(`@${who.name} activity: ${items.length} items · ${p.direction} $${formatUnits(BigInt(p.amount), 6)} ${p.direction === "out" ? "to" : "from"} @${p.counterpartyName} "${p.memo}"`);
}
console.log("All good.");
