#!/usr/bin/env node
// Seeds a believable demo on the local fork: a viewer account plus friends who pay each other with notes.
// Writes the viewer's test passkey + profile to a JSON file so a browser can sign in as them
// (dev authenticator only — local chains). Usage (from web/):
//   node scripts/seed-demo.mjs <out.json> [viewerName] [http://localhost:3000]
import { createPublicClient, createWalletClient, http, encodeFunctionData, concat, sha256, bytesToHex, hexToBytes, erc20Abi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { p256 } from "@noble/curves/nist.js";
import { readFileSync, writeFileSync } from "node:fs";

const [out, viewerName = "rina", BASE = "http://localhost:3000"] = process.argv.slice(2);
if (!out) throw new Error("usage: seed-demo.mjs <out.json> [viewerName] [baseUrl]");

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => l.split(/=(.*)/s).slice(0, 2)),
);
const abi = (name) => JSON.parse(readFileSync(new URL(`../../contracts/out/${name}.sol/${name}.json`, import.meta.url))).abi;
const accountAbi = abi("IoniqAccount");
const namesAbi = abi("IoniqNames");
const client = createPublicClient({ transport: http(`${BASE}/api/rpc`) });

const PREFIX = '{"type":"webauthn.get","challenge":"';
const hex32 = (n) => `0x${n.toString(16).padStart(64, "0")}`;
const post = async (path, body) => {
  const res = await fetch(`${BASE}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, json: await res.json() };
};

function sign(secret, challenge) {
  const authData = concat([sha256(new TextEncoder().encode("localhost"), "bytes"), new Uint8Array([5, 0, 0, 0, 1])]);
  const suffix = `,"origin":"${BASE}","crossOrigin":false}`;
  const clientData = new TextEncoder().encode(`${PREFIX}${Buffer.from(hexToBytes(challenge)).toString("base64url")}"${suffix}`);
  const hash = sha256(concat([authData, sha256(clientData, "bytes")]), "bytes");
  const sig = p256.Signature.fromBytes(p256.sign(hash, secret, { prehash: false, lowS: true }), "compact");
  return { authenticatorData: bytesToHex(authData), clientDataSuffix: suffix, r: hex32(sig.r), s: hex32(sig.s) };
}

async function exec(user, calls) {
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
  const challenge = await client.readContract({ address: user.account, abi: accountAbi, functionName: "passkeyChallenge", args: [calls, deadline] });
  const r = await post("/api/relay", {
    kind: "passkey",
    account: user.account,
    calls: calls.map((c) => ({ ...c, value: "0" })),
    deadline: deadline.toString(),
    auth: sign(user.secret, challenge),
  });
  if (r.status !== 200) throw new Error(`${user.name}: ${r.json.error}`);
  await client.waitForTransactionReceipt({ hash: r.json.hash });
}

const FORK_RPC = env.RPC_URL || "http://127.0.0.1:8555";
async function topUp(to, dollars) {
  if (!env.FAUCET_PRIVATE_KEY || env.NEXT_PUBLIC_CHAIN === "aevum") throw new Error("top-up is for the local fork only");
  const wallet = createWalletClient({ account: privateKeyToAccount(env.FAUCET_PRIVATE_KEY), transport: http(FORK_RPC) });
  const chainId = await client.getChainId();
  const hash = await wallet.writeContract({
    chain: { id: chainId, name: "fork", nativeCurrency: { name: "Q", symbol: "Q", decimals: 18 }, rpcUrls: { default: { http: [FORK_RPC] } } },
    address: env.NEXT_PUBLIC_TOKEN,
    abi: erc20Abi,
    functionName: "transfer",
    args: [to, BigInt(dollars * 1e6)],
    type: "legacy",
  });
  await client.waitForTransactionReceipt({ hash });
}

async function freeName(base) {
  for (let i = 0; i < 50; i++) {
    const name = i ? `${base}${i + 1}` : base;
    const owner = await client.readContract({ address: env.NEXT_PUBLIC_NAMES, abi: namesAbi, functionName: "resolve", args: [name] });
    if (/^0x0+$/.test(owner)) return name;
  }
  throw new Error(`no free name like ${base}`);
}

async function user(base) {
  const secret = p256.utils.randomSecretKey();
  const pub = p256.getPublicKey(secret, false);
  const qx = bytesToHex(pub.slice(1, 33));
  const qy = bytesToHex(pub.slice(33));
  let c = await post("/api/relay", { kind: "create", qx, qy });
  while (c.status === 429) {
    process.stdout.write("  (rate limited, waiting 20s)\n");
    await new Promise((r) => setTimeout(r, 20_000));
    c = await post("/api/relay", { kind: "create", qx, qy });
  }
  if (c.status !== 200) throw new Error(`create ${base}: ${c.json.error}`);
  if (c.json.hash) await client.waitForTransactionReceipt({ hash: c.json.hash });
  const u = { name: await freeName(base), account: c.json.account, secret, qx, qy };
  await exec(u, [{ target: env.NEXT_PUBLIC_NAMES, value: 0n, data: encodeFunctionData({ abi: namesAbi, functionName: "register", args: [u.name] }) }]);
  const bonus = await post("/api/faucet", { account: u.account });
  if (bonus.status === 200) await client.waitForTransactionReceipt({ hash: bonus.json.hash });
  else await topUp(u.account, 25); // the faucet rate-limits by IP; on the local fork, pay from its key directly
  console.log(`  @${u.name}  ${u.account}`);
  return u;
}

const pay = (from, to, dollars, memo) =>
  exec(from, [
    {
      target: from.account,
      value: 0n,
      data: encodeFunctionData({ abi: accountAbi, functionName: "transferWithMemo", args: [to.account, BigInt(Math.round(dollars * 1e6)), memo] }),
    },
  ]).then(() => console.log(`  @${from.name} → @${to.name}  $${dollars.toFixed(2)}  “${memo}”`));

// Someone to pay: an existing account by name (no key needed), or a fresh one.
async function payee(name) {
  const account = await client.readContract({ address: env.NEXT_PUBLIC_NAMES, abi: namesAbi, functionName: "resolve", args: [name] });
  return /^0x0+$/.test(account) ? user(name) : { name, account };
}

console.log("Accounts");
const viewer = await user(viewerName);
const ines = await user("ines");
const theo = await user("theo");
const omar = await user("omar");
const ben = await payee("ben");
const nadia = await payee("nadia");

console.log("Payments");
await pay(ines, viewer, 24, "Dinner at Kintsugi");
await pay(viewer, ben, 5, "Coffee");
await pay(theo, viewer, 12.5, "Movie tickets");
await pay(viewer, nadia, 18.4, "Groceries");
await pay(omar, viewer, 9, "Taxi home");

const credentialId = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url");
writeFileSync(
  out,
  JSON.stringify(
    {
      "ioniq.devAuthenticator.v1": { [credentialId]: bytesToHex(viewer.secret) },
      "ioniq.profile.v1": { account: viewer.account, qx: viewer.qx, qy: viewer.qy, credentialId, name: viewer.name },
    },
    null,
    2,
  ),
);
console.log(`Viewer @${viewer.name} saved to ${out}`);
