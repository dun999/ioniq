// Run against the configured local fork: node scripts/smoke-invoices.mjs
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { p256 } from "@noble/curves/nist.js";
import { bytesToHex, concat, createPublicClient, encodeFunctionData, erc20Abi, hexToBytes, http, sha256, zeroAddress } from "viem";

export const base = "http://localhost:3000";
const client = createPublicClient({ transport: http(`${base}/api/rpc`), pollingInterval: 300 });
const deployment = JSON.parse(readFileSync(new URL("../../contracts/deployments/440050.json", import.meta.url)));
function artifact(name) {
  return JSON.parse(readFileSync(new URL(`../../contracts/out/${name}.sol/${name}.json`, import.meta.url))).abi;
}
const accountAbi = artifact("IoniqAccount");
const invoiceAbi = artifact("IoniqInvoices");
const namesAbi = artifact("IoniqNames");
const call = (target, abi, functionName, args) => ({ target, value: 0n, data: encodeFunctionData({ abi, functionName, args }) });
const hex32 = n => `0x${n.toString(16).padStart(64, "0")}`;

async function post(path, body) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json();
    if (res.status === 429 && attempt < 8) { await wait(20_000); continue; }
    assert.ok(res.ok, `${path} ${res.status} ${json.error ?? ""}`);
    if (json.hash) assert.equal((await client.waitForTransactionReceipt({ hash: json.hash })).status, "success");
    return json;
  }
}

async function execute(person, calls) {
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
  const challenge = await client.readContract({ address: person.account, abi: accountAbi, functionName: "passkeyChallenge", args: [calls, deadline] });
  const authData = concat([sha256(new TextEncoder().encode("localhost"), "bytes"), new Uint8Array([5, 0, 0, 0, 1])]);
  const suffix = `,"origin":"${base}","crossOrigin":false}`;
  const data = new TextEncoder().encode(`{"type":"webauthn.get","challenge":"${Buffer.from(hexToBytes(challenge)).toString("base64url")}"${suffix}`);
  const hash = sha256(concat([authData, sha256(data, "bytes")]), "bytes");
  const sig = p256.Signature.fromBytes(p256.sign(hash, person.secret, { prehash: false, lowS: true }), "compact");
  return post("/api/relay", { kind: "passkey", account: person.account, deadline: deadline.toString(), calls: calls.map(c => ({ ...c, value: "0" })),
    auth: { authenticatorData: bytesToHex(authData), clientDataSuffix: suffix, r: hex32(sig.r), s: hex32(sig.s) } });
}

export async function newPerson(prefix) {
  assert.equal(await client.getChainId(), 440050, "Requires the local Aevum fork");
  const secret = p256.utils.randomSecretKey();
  const pub = p256.getPublicKey(secret, false);
  const qx = bytesToHex(pub.slice(1, 33));
  const qy = bytesToHex(pub.slice(33));
  const { account } = await post("/api/relay", { kind: "create", qx, qy });
  const name = prefix + "_" + randomBytes(3).toString("hex");
  const person = { account, name, secret, qx, qy };
  await execute(person, [call(deployment.names, namesAbi, "register", [name])]);
  return person;
}

export const fund = person => post("/api/faucet", { account: person.account });

async function smoke() {
  const merchant = await newPerson("studio");
  const payer = await newPerson("client");
  await fund(payer);
  const dest = deployment.invoices;
  const due = BigInt(Math.floor(Date.now() / 1000) + 7 * 86400);
  const metas = [
    { v: 1, kind: "request", note: "Coffee" },
    { v: 1, kind: "invoice", number: "INV-0007", customer: "Mira Studio", items: [{ description: "Print proof", qty: 2, unitPrice: "0.12" }], note: "December edition" },
  ];
  const amount = [250000n, 240000n];
  const ids = [];
  const hashes = [];
  const dir = "/tmp/codex-invoices";
  mkdirSync(dir, { recursive: true });
  async function pdf(id, stage) {
    const res = await fetch(`${base}/api/invoices/${id}/pdf`);
    assert.equal(res.headers.get("content-type"), "application/pdf", `PDF response ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
    writeFileSync(`${dir}/invoice-${stage}.pdf`, bytes);
  }
  for (const [i, meta] of metas.entries()) {
    const salt = bytesToHex(randomBytes(32));
    const id = await client.readContract({ address: dest, abi: invoiceAbi, functionName: "invoiceId", args: [merchant.account, salt] });
    ids.push(id);
    await execute(merchant, [call(dest, invoiceAbi, "create", [salt, amount[i], i ? due : 0n, i ? payer.account : zeroAddress, JSON.stringify(meta)])]);
    const state = () => client.readContract({ address: dest, abi: invoiceAbi, functionName: "getInvoice", args: [id] });
    assert.equal((await state()).status, 1);
    if (i) await pdf(id, "open");
    const { hash } = await execute(payer, [call(deployment.token, erc20Abi, "approve", [dest, amount[i]]), call(dest, invoiceAbi, "pay", [id])]);
    hashes.push(hash);
    const paid = await state();
    assert.equal(paid.status, 2);
    assert.equal(paid.paidBy.toLowerCase(), payer.account.toLowerCase());
    assert.ok(paid.paidAt > 0n);
    if (i) await pdf(id, "paid");
    console.log(`Paid ${meta.kind} ${id}`);
  }
  const { items } = await (await fetch(`${base}/api/invoices?merchant=${merchant.account}`)).json();
  assert.deepEqual(items.map(i => i.id), [...ids].reverse());
  for (const [i, id] of ids.entries()) {
    const row = items.find(r => r.id === id);
    assert.equal(row.paidHash, hashes[i]);
    assert.equal(row.merchantName, merchant.name);
    assert.deepEqual(row.meta, metas[i]);
    assert.equal(row.status, "Paid");
  }
  assert.equal(await client.readContract({ address: deployment.token, abi: erc20Abi, functionName: "balanceOf", args: [merchant.account] }), amount[0] + amount[1]);
  console.log("Passed request, restricted invoice, both payments, merchant history, proof IDs and open/paid PDFs.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await smoke();
