// Run from web/ against the already-running local fork.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { createPublicClient, http, concat, sha256, bytesToHex, hexToBytes, encodeFunctionData, erc20Abi } from "viem";
import { createWalletClient } from "viem";
import { p256 } from "@noble/curves/nist.js";

const base = "http://localhost:3000";
const client = createPublicClient({ transport: http(base + "/api/rpc") });
assert.equal(await client.getChainId(), 440050, "Run on the local Aevum fork");
const deployment = JSON.parse(readFileSync(new URL("../../contracts/deployments/440050.json", import.meta.url)));
const abi = (name) => JSON.parse(readFileSync(new URL(`../../contracts/out/${name}.sol/${name}.json`, import.meta.url))).abi;
const groups = abi("IoniqGroups"), accountAbi = abi("IoniqAccount"), names = abi("IoniqNames");
const read = (functionName, args) => client.readContract({ address: deployment.groups, abi: groups, functionName, args });
const call = (target, abi, functionName, args) => ({ target, value: 0n, data: encodeFunctionData({ abi, functionName, args }) });
const act = (name, args) => call(deployment.groups, groups, name, args);
const approve = (n) => call(deployment.token, erc20Abi, "approve", [deployment.groups, n]);
const balance = (address) => client.readContract({ address: deployment.token, abi: erc20Abi, functionName: "balanceOf", args: [address] });
const salt = () => bytesToHex(randomBytes(32));

async function post(path, body) {
  for (;;) {
    const res = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (res.status === 429) { console.log("Rate limited. Retrying in 20 seconds."); await wait(20000); continue; }
    const json = await res.json();
    assert.ok(res.ok, json.error);
    if (json.hash) assert.equal((await client.waitForTransactionReceipt({ hash: json.hash })).status, "success");
    return json;
  }
}

async function send(user, calls) {
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
  const challenge = await client.readContract({ address: user.account, abi: accountAbi, functionName: "passkeyChallenge", args: [calls, deadline] });
  const authenticatorData = concat([sha256(Buffer.from("localhost"), "bytes"), Uint8Array.of(5, 0, 0, 0, 1)]);
  const clientDataSuffix = `,"origin":"${base}","crossOrigin":false}`;
  const json = `{"type":"webauthn.get","challenge":"${Buffer.from(hexToBytes(challenge)).toString("base64url")}"${clientDataSuffix}`;
  const digest = sha256(concat([authenticatorData, sha256(Buffer.from(json), "bytes")]), "bytes");
  const sig = p256.sign(digest, user.key, { prehash: false, lowS: true });
  await post("/api/relay", { kind: "passkey", account: user.account, deadline: String(deadline), calls: calls.map(c => ({ ...c, value: "0" })),
    auth: { authenticatorData: bytesToHex(authenticatorData), clientDataSuffix, r: bytesToHex(sig.slice(0, 32)), s: bytesToHex(sig.slice(32)) } });
}

const run = randomBytes(2).toString("hex");
async function onboard(first) {
  const key = p256.utils.randomSecretKey();
  const pub = p256.getPublicKey(key, false);
  const { account } = await post("/api/relay", { kind: "create", qx: bytesToHex(pub.slice(1, 33)), qy: bytesToHex(pub.slice(33)) });
  const user = { account, key, name: first + "_" + run };
  await send(user, [call(deployment.names, names, "register", [user.name])]);
  return user;
}

const organizer = await onboard("bea");
const alex = await onboard("alex");
const sam = await onboard("sam");
// Same fork-only top-up as seed-demo for an unavailable faucet. The signer remains local.
async function fund(user) {
  try {
    await post("/api/faucet", { account: user.account });
  } catch (error) {
    if (!String(error).includes("Demo money ran out")) throw error;
    const rpc = "http://127.0.0.1:8555";
    const signer = createWalletClient({ account: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8", transport: http(rpc) });
    assert.equal(await signer.getChainId(), 440050);
    const hash = await signer.writeContract({ chain: null, address: deployment.token, abi: erc20Abi, functionName: "transfer",
      args: [user.account, 1000000n], type: "legacy", gasPrice: (await client.getBlock()).baseFeePerGas * 2n + 1000000000n });
    assert.equal((await client.waitForTransactionReceipt({ hash })).status, "success");
  }
}
for (const user of [alex, sam]) await fund(user);

async function createSplit(members, shares, memo) {
  const s = salt();
  const id = await read("splitId", [organizer.account, s]);
  await send(organizer, [act("createSplit", [s, organizer.account, members, shares, memo])]);
  return id;
}
async function createPot(goal, beneficiary, memo, deadline) {
  const s = salt();
  const id = await read("potId", [organizer.account, s]);
  await send(organizer, [act("createPot", [s, beneficiary, goal, deadline, memo])]);
  return id;
}
const shares = [200000n, 300000n];
const splitId = await createSplit([alex.account, sam.account], shares, "Market lunch");
let expectedPaid = 0n;
const before = await balance(organizer.account);
for (const [i, user] of [alex, sam].entries()) {
  assert.equal(await read("hasPaid", [splitId, user.account]), false);
  assert.equal(await read("shareOf", [splitId, user.account]), shares[i]);
  await send(user, [approve(shares[i]), act("payShare", [splitId])]);
  expectedPaid += shares[i];
  assert.equal(await read("hasPaid", [splitId, user.account]), true);
  const split = await read("getSplit", [splitId]);
  assert.equal(split.total, 500000n);
  assert.equal(split.paidCount, i + 1);
  assert.equal(split.paidTotal, expectedPaid);
}
assert.equal(await balance(organizer.account), before + expectedPaid);
console.log("Split: both shares paid, counts, totals and payee balance verified.");

const deadline = BigInt(Math.floor(Date.now() / 1000) + 7 * 86400);
const potId = await createPot(300000n, organizer.account, "Picnic supplies", deadline);
for (const user of [alex, sam]) {
  await send(user, [approve(200000n), act("contribute", [potId, 200000n])]);
  assert.equal(await read("contributed", [potId, user.account]), 200000n);
}
const beforeRelease = await balance(organizer.account);
await send(sam, [act("release", [potId])]);
const pot = await read("getPot", [potId]);
assert.equal(pot.released, true);
assert.equal(pot.raised, 400000n);
assert.equal(await balance(organizer.account), beforeRelease + pot.raised);
console.log("Pot: two contributors, over-goal release by a contributor and beneficiary balance verified.");

// Open examples for browser checks. Only public IDs and names are persisted.
const sofia = await client.readContract({ address: deployment.names, abi: names, functionName: "resolve", args: ["sofia"] });
assert.ok(!/^0x0+$/.test(sofia));
const openSplit = await createSplit([sofia, alex.account], [6250000n, 150000n], "Dinner at Kintsugi");
await send(alex, [approve(150000n), act("payShare", [openSplit])]);
const openPot = await createPot(18000000n, sofia, "Saturday picnic", deadline);
await send(sam, [approve(250000n), act("contribute", [openPot, 250000n])]);
await send(alex, [approve(200000n), act("contribute", [openPot, 200000n])]);
mkdirSync("/tmp/codex-groups", { recursive: true });
writeFileSync("/tmp/codex-groups/fixtures.json", JSON.stringify({ openSplit, openPot, splitId, potId, member: alex.name, organizer: organizer.account, contributor: sam.account }));
console.log("Screenshot fixtures saved.");
