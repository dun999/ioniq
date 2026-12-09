// From web/: node scripts/smoke-recurring.mjs [--open-app]
// --open-app checks the signed-in browser trigger without advancing fork time.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { p256 } from "@noble/curves/nist.js";
import { bytesToHex, concat, createPublicClient, createWalletClient, encodeFunctionData, erc20Abi, hexToBytes, http, sha256, toHex } from "viem";

const base = "http://localhost:3000";
const rpc = "http://127.0.0.1:8555";
const client = createPublicClient({ transport: http(rpc), pollingInterval: 300, cacheTime: 0 });
const appClient = createPublicClient({ transport: http(`${base}/api/rpc`), cacheTime: 0 });
const abi = JSON.parse(readFileSync(new URL("../../contracts/out/IoniqAccount.sol/IoniqAccount.json", import.meta.url))).abi;
const deployment = JSON.parse(readFileSync(new URL("../../contracts/deployments/440050.json", import.meta.url)));
assert.equal(await client.getChainId(), 440050);
assert.equal(await appClient.getChainId(), 440050);
assert.match((await client.request({ method: "web3_clientVersion" })).toLowerCase(), /anvil/);
const head = await client.getBlock();
assert.equal((await appClient.getBlock({ blockNumber: head.number })).hash, head.hash);

async function post(path, body) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(base + path, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
    if (res.status === 429 && attempt < 6) { await wait(20_000); continue; }
    const data = await res.json();
    assert.ok(res.ok, `${path} (${res.status}): ${data.error}`);
    return data;
  }
}
async function mined(hash) {
  const receipt = await client.waitForTransactionReceipt({ hash, timeout: 30_000 });
  assert.equal(receipt.status, "success");
  return receipt;
}
async function create() {
  const key = p256.utils.randomSecretKey();
  const pub = p256.getPublicKey(key, false);
  const { hash, account } = await post("/api/relay", { kind: "create", qx: bytesToHex(pub.slice(1, 33)), qy: bytesToHex(pub.slice(33)) });
  if (hash) await mined(hash);
  return { account, key };
}
const payer = await create();
const payee = await create();
const bonus = await fetch(base + "/api/faucet", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: payer.account }),
});
if (bonus.ok) {
  await mined((await bonus.json()).hash);
} else {
  // The shared dev faucet may be rate-limited. Its funded Anvil fixture is unlocked locally.
  const faucet = createWalletClient({ account: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8", transport: http(rpc) });
  await mined(await faucet.sendTransaction({ to: deployment.token, type: "legacy",
    data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [payer.account, 100_000n] }),
    chain: null,
  }));
}
const contract = { address: payer.account, abi };
const balance = account => client.readContract({ address: deployment.token, abi: erc20Abi, functionName: "balanceOf", args: [account] });
async function signedCall(functionName, args) {
  const calls = [{ target: payer.account, value: 0n, data: encodeFunctionData({ abi, functionName, args }) }];
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 840);
  const challenge = await client.readContract({ ...contract, functionName: "passkeyChallenge", args: [calls, deadline] });
  const authData = concat([sha256(new TextEncoder().encode("localhost"), "bytes"), Uint8Array.of(5, 0, 0, 0, 1)]);
  const suffix = `,"origin":"${base}","crossOrigin":false}`;
  const json = `{"type":"webauthn.get","challenge":"${Buffer.from(hexToBytes(challenge)).toString("base64url")}"${suffix}`;
  const digest = sha256(concat([authData, sha256(new TextEncoder().encode(json), "bytes")]), "bytes");
  const sig = p256.Signature.fromBytes(p256.sign(digest, payer.key, { prehash: false, lowS: true }), "compact");
  const auth = { authenticatorData: bytesToHex(authData), clientDataSuffix: suffix, r: toHex(sig.r, { size: 32 }), s: toHex(sig.s, { size: 32 }) };
  const { hash } = await post("/api/relay", {
    kind: "passkey", account: payer.account, calls: calls.map(c => ({ ...c, value: "0" })), deadline: String(deadline), auth,
  });
  return mined(hash);
}
const id = await client.readContract({ ...contract, functionName: "scheduleCount" });
const schedule = () => client.readContract({ ...contract, functionName: "getSchedule", args: [id] });
async function keeper(method) {
  const headers = process.env.CRON_SECRET ? { authorization: `Bearer ${process.env.CRON_SECRET}` } : {};
  const res = await fetch(base + "/api/cron/schedules", { method, headers });
  const data = await res.json();
  assert.ok(res.ok, `Keeper (${res.status}): ${data.error}`);
  return data;
}
const amount = 100_000n;
if (process.argv.includes("--open-app")) {
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome" });
  let cleanupId;
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
    const pub = p256.getPublicKey(payer.key, false);
    await page.addInitScript(profile => localStorage.setItem("ioniq.profile.v1", JSON.stringify(profile)), {
      account: payer.account, qx: bytesToHex(pub.slice(1, 33)), qy: bytesToHex(pub.slice(33)),
    });
    const before = await balance(payee.account);
    await signedCall("addSchedule", [payee.account, amount, 120n, 0n, 1, "Open app"]);
    cleanupId = id;
    let posts = 0;
    const isRun = req => req.url() === base + "/api/relay" && req.method() === "POST" && req.postDataJSON()?.kind === "runSchedule";
    page.on("request", req => { if (isRun(req)) posts++; });
    const response = page.waitForResponse(res => isRun(res.request()));
    await page.goto(base + "/recurring");
    const res = await response;
    assert.equal(res.status(), 200);
    await mined((await res.json()).hash);
    assert.equal(await balance(payee.account), before + amount);
    assert.equal((await schedule()).runsLeft, 0);
    await page.goto("about:blank");
    await signedCall("addSchedule", [payee.account, amount, 120n, 0n, 1, "Throttle check"]);
    cleanupId = id + 1n;
    await page.goto(base + "/recurring");
    await page.getByText("1 payment left", { exact: true }).waitFor();
    await page.waitForTimeout(1000);
    assert.equal(posts, 1, "Remount submitted a second due schedule inside the minute");
    console.log("PASS: opening the app paid $0.10 via /api/relay. Reopening within one minute submitted nothing.");
  } finally {
    await browser.close();
    if (cleanupId !== undefined) await signedCall("cancelSchedule", [cleanupId]);
  }
} else {
  const first = (await client.getBlock({ blockTag: "pending" })).timestamp + 60n;
  const before = await balance(payee.account);
  assert.ok(await balance(payer.account) >= amount);
  await signedCall("addSchedule", [payee.account, amount, 60n, first, 3, "Weekly coffee test"]);
  try {
    assert.equal((await schedule()).nextRun, first);
    await keeper("GET");
    assert.equal((await schedule()).runsLeft, 3);
    // Two intervals on the shared dev fork, once. The missed installment must be skipped.
    await client.request({ method: "evm_increaseTime", params: [121] });
    await client.request({ method: "evm_mine", params: [] });
    let run;
    for (let pass = 0; pass < 20 && !run; pass++) {
      const summary = await keeper("POST");
      run = summary.submitted.find(s => s.account.toLowerCase() === payer.account.toLowerCase() && s.id === String(id));
      if (summary.busy) await wait(300);
    }
    assert.ok(run, "Keeper did not submit the due schedule");
    const receipt = await mined(run.hash);
    const after = await schedule();
    assert.equal(after.runsLeft, 2);
    assert.equal(after.nextRun, (await client.getBlock({ blockNumber: receipt.blockNumber })).timestamp + 60n);
    assert.equal(await balance(payee.account), before + amount);
    await keeper("GET");
    assert.equal((await schedule()).runsLeft, 2);
    console.log("PASS: one $0.10 payment, 3 → 2 remaining, missed interval skipped, repeat GET did not double pay.");
  } finally {
    await signedCall("cancelSchedule", [id]);
    assert.equal((await schedule()).runsLeft, 0);
    console.log("PASS: signed cancellation, 0 payments remaining.");
  }
}
