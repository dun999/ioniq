// End-to-end on the real Aevum testnet with two people, through the app's own screens and real passkeys
// (Chrome's virtual authenticator signs P-256 WebAuthn assertions; the account contracts verify them on chain).
// Records every transaction hash the relayer and faucet return, checks each receipt, and writes a report.
//
// Needs the testnet build running (from web/):
//   source scripts/aevum-env.sh && pnpm exec next build && pnpm exec next start -p 3100
// then:  node scripts/e2e-aevum.mjs [baseUrl] [report.json]
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createPublicClient, erc20Abi, formatUnits, http } from "viem";

const BASE = process.argv[2] ?? "http://localhost:3100";
const REPORT = process.argv[3] ?? new URL("../../docs/testnet-e2e.json", import.meta.url).pathname;
const RPC = "https://rpc-test.qday.info";
const EXPLORER = "https://explorer-test.qday.info";
const TUSD8 = "0x456569838f1d43009A91ebA4263147Afd7233483";
const SHOTS = process.env.SHOTS; // optional folder for screenshots

const chain = createPublicClient({ transport: http(RPC) });
if ((await chain.getChainId()) !== 44005) throw new Error("Not Aevum testnet");
const served = await (await fetch(`${BASE}/api/rpc`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }) })).json();
if (served.result !== "0xabe5") throw new Error(`${BASE} isn't the Aevum testnet build (chain ${served.result})`);

const faucet = BigInt((await (await fetch(`${BASE}/api/faucet`)).json()).amount); // demo money per new account
const tag = Math.random().toString(36).slice(2, 6);
const txs = [];
const failures = [];
let label = "setup";

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true });

async function person(name) {
  const context = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  page.on("response", async (res) => {
    const url = new URL(res.url());
    if (res.request().method() !== "POST" || !["/api/relay", "/api/faucet"].includes(url.pathname)) return;
    const body = await res.json().catch(() => ({}));
    const kind = url.pathname === "/api/faucet" ? "faucet" : JSON.parse(res.request().postData() ?? "{}").kind;
    if (body.hash) txs.push({ step: label, by: name, via: kind, hash: body.hash });
    else if (!res.ok()) console.log(`  ! ${name} ${kind}: ${res.status()} ${body.error ?? ""}`);
  });
  page.on("pageerror", (e) => console.log(`  ! ${name} page error: ${e.message}`));
  return { name, page, username: `${name}_${tag}` };
}

async function step(title, fn) {
  label = title;
  const before = txs.length;
  const t = Date.now();
  process.stdout.write(`• ${title} … `);
  try {
    await fn();
    const fresh = txs.slice(before);
    await Promise.all(fresh.map(async (x) => {
      const r = await chain.waitForTransactionReceipt({ hash: x.hash, timeout: 120_000 });
      Object.assign(x, { status: r.status, block: Number(r.blockNumber), gasUsed: Number(r.gasUsed) });
    }));
    console.log(`ok (${((Date.now() - t) / 1000).toFixed(0)}s) ${fresh.map((x) => `${x.via}:${x.hash.slice(0, 10)}…${x.status === "success" ? "" : ` ${x.status}`}`).join(" ")}`);
  } catch (e) {
    console.log(`FAILED: ${String(e.message).split("\n")[0]}`);
    failures.push({ step: title, error: String(e.message).split("\n")[0] });
  }
}

/** Every payment ends on the success screen, which links to the proof of payment on the explorer. */
const proof = (p) => p.page.getByRole("link", { name: /View proof of payment/ }).waitFor({ timeout: 180_000 });
const shot = async (p, n) => SHOTS && (mkdirSync(SHOTS, { recursive: true }), p.page.screenshot({ path: `${SHOTS}/${n}.png` }));
const balance = async (account) => formatUnits(await chain.readContract({ address: TUSD8, abi: erc20Abi, functionName: "balanceOf", args: [account] }), 6);
const profileOf = async (p) => p.page.evaluate(() => JSON.parse(localStorage.getItem("ioniq.profile.v1")));

async function signUp(p) {
  await p.page.goto(BASE);
  await p.page.getByRole("button", { name: "Get started" }).click();
  await p.page.getByLabel("Username").fill(p.username);
  await p.page.getByRole("button", { name: /Continue with Face ID/ }).click();
  await p.page.waitForURL(/\/home$/, { timeout: 240_000 });
  await p.page.getByText(/received this week/).first().waitFor({ timeout: 120_000 });
  p.account = (await profileOf(p)).account;
}

async function ask(p, text, button) {
  await p.page.getByRole("textbox", { name: "Message the assistant" }).fill(text);
  await p.page.getByRole("button", { name: "Send", exact: true }).click();
  await p.page.getByLabel("Thinking").waitFor({ state: "detached", timeout: 60_000 });
  return p.page.getByRole("button", { name: button }).last().waitFor({ timeout: 5_000 }).then(() => true, () => false);
}

/** Asks the assistant (once more, reworded, if it answers with a question instead of a card) and confirms the card. */
async function viaAssistant(p, prompts, button, doneText) {
  for (const text of prompts) {
    if (await ask(p, text, button)) {
      const oneTap = await p.page.getByText("One tap, within your assistant limit").last().isVisible();
      await p.page.getByRole("button", { name: button }).last().click();
      await p.page.getByText(doneText, { exact: true }).last().waitFor({ timeout: 180_000 });
      return oneTap;
    }
  }
  throw new Error(`The assistant didn't offer "${button}"`);
}

const alice = await person("ana");
const bob = await person("leo");

await step(`Ana signs up: passkey, account, @username, $${formatUnits(faucet, 6)} demo money`, () => signUp(alice));
await step(`Leo signs up: passkey, account, @username, $${formatUnits(faucet, 6)} demo money`, () => signUp(bob));

await step("Ana sends Leo $0.30 with Face ID", async () => {
  await alice.page.goto(`${BASE}/send?to=${bob.username}&amount=0.30&note=e2e%20coffee`);
  await alice.page.getByRole("button", { name: /^review/i }).click({ timeout: 30_000 });
  await alice.page.getByRole("button", { name: /^pay \$/i }).click();
  await alice.page.getByRole("link", { name: /View proof of payment/ }).waitFor({ timeout: 180_000 });
  await shot(alice, "send-success");
});

let requestUrl;
await step("Leo requests $0.25 with a payment link", async () => {
  await bob.page.goto(`${BASE}/request`);
  for (const k of [".", "2", "5"]) await bob.page.getByRole("button", { name: k, exact: true }).click();
  await bob.page.getByLabel("Note").fill("e2e tickets");
  await bob.page.getByRole("button", { name: "Create request" }).click();
  const link = bob.page.getByRole("link", { name: "Open payment link" });
  await link.waitFor({ timeout: 180_000 });
  requestUrl = await link.getAttribute("href");
});

await step("Ana pays Leo's request link with Face ID", async () => {
  await alice.page.goto(requestUrl);
  await alice.page.getByRole("button", { name: /^Pay \$/ }).click({ timeout: 30_000 });
  await proof(alice);
  await shot(alice, "request-paid");
});

await step("Ana turns on assistant limits with Face ID ($25 per payment)", async () => {
  await alice.page.goto(`${BASE}/limits`);
  await alice.page.getByRole("button", { name: /Turn on with Face ID/ }).click({ timeout: 30_000 });
  await alice.page.getByText("Pays without Face ID").waitFor({ timeout: 180_000 });
});

await step("Assistant pays Leo $0.10, one tap, no Face ID (device key)", async () => {
  await alice.page.goto(`${BASE}/assistant`);
  await alice.page.getByText(/One tap up to/).waitFor({ timeout: 30_000 });
  const oneTap = await viaAssistant(alice, [`Send @${bob.username} $0.10 for a snack`, `Pay @${bob.username} $0.10, note: snack`], /^Pay \$0\.10/, "Paid");
  if (!oneTap) throw new Error("Card asked for Face ID instead of one tap");
  await shot(alice, "assistant-paid");
});

let splitUrl;
await step("Assistant splits a $0.40 lunch with Leo (one tap)", async () => {
  await viaAssistant(alice, [`Split $0.40 lunch with @${bob.username}`, `Split a $0.40 bill for lunch between me and @${bob.username}`], "Send split", "Split sent");
  splitUrl = BASE + (await alice.page.getByRole("link", { name: "Open" }).last().getAttribute("href"));
});

await step("Leo pays his $0.20 share with Face ID", async () => {
  await bob.page.goto(splitUrl);
  await bob.page.getByRole("button", { name: /Pay my share/ }).click({ timeout: 30_000 });
  await proof(bob);
});

let invoiceUrl;
await step("Assistant invoices Leo $0.15 (one tap)", async () => {
  await viaAssistant(
    alice,
    [`Invoice @${bob.username} for 1 design review at $0.15, due in 7 days`, `Create an invoice for customer @${bob.username}: 1 x design review, $0.15 each, due in 7 days`],
    "Create invoice",
    "Invoice ready",
  );
  const href = await alice.page.getByRole("link", { name: "Open" }).last().getAttribute("href");
  invoiceUrl = `${BASE}/pay/${href.split("/").pop()}`;
});

await step("Leo pays the invoice link with Face ID", async () => {
  await bob.page.goto(invoiceUrl);
  await bob.page.getByRole("button", { name: /^Pay \$/ }).click({ timeout: 30_000 });
  await proof(bob);
});

await step("Assistant sets up $0.05 to Leo every 2 minutes, 2 times (Face ID)", async () => {
  await viaAssistant(
    alice,
    [`Pay @${bob.username} $0.05 every 2 minutes, 2 times, note: e2e allowance`, `Set up a recurring payment to @${bob.username}: $0.05 every 2 minutes, 2 payments`],
    "Set up",
    "Scheduled",
  );
});

const keeper = async () => {
  const res = await fetch(`${BASE}/api/cron/schedules`);
  const json = await res.json().catch(() => ({}));
  for (const h of JSON.stringify(json).match(/0x[0-9a-f]{64}/gi) ?? []) if (!txs.some((x) => x.hash === h)) txs.push({ step: label, by: "keeper", via: "cron", hash: h });
  return json;
};
await step("Keeper runs the 1st recurring payment", async () => {
  // The app also runs due payments when it's open, so either may send it first.
  const until = Date.now() + 150_000;
  while (Date.now() < until && !txs.some((x) => x.step === label)) {
    await keeper();
    if (!txs.some((x) => x.step === label)) await new Promise((r) => setTimeout(r, 10_000));
  }
  if (!txs.some((x) => x.step === label)) throw new Error("No run within 150s");
});
await step("Keeper runs the 2nd recurring payment, 2 minutes later", async () => {
  await new Promise((r) => setTimeout(r, 115_000));
  const until = Date.now() + 180_000;
  while (Date.now() < until && !txs.some((x) => x.step === label)) {
    await keeper();
    if (!txs.some((x) => x.step === label)) await new Promise((r) => setTimeout(r, 10_000));
  }
  if (!txs.some((x) => x.step === label)) throw new Error("No second run within 5 minutes");
});

const balances = { [alice.username]: await balance(alice.account), [bob.username]: await balance(bob.account) };
await browser.close();

const report = {
  network: "Aevum testnet (chain 44005)",
  app: BASE,
  ranAt: new Date().toISOString(),
  people: { [alice.username]: alice.account, [bob.username]: bob.account },
  balances,
  // Ana: -0.30 -0.25 -0.10 +0.20 +0.15 -0.05 -0.05 = -0.40. Leo: the opposite.
  expected: { [alice.username]: formatUnits(faucet - 400_000n, 6), [bob.username]: formatUnits(faucet + 400_000n, 6) },
  failures,
  transactions: txs.map((x) => ({ ...x, explorer: `${EXPLORER}/tx/${x.hash}` })),
};
mkdirSync(dirname(REPORT), { recursive: true });
writeFileSync(REPORT, JSON.stringify(report, null, 2) + "\n");
console.log(`\n${txs.length} transactions, ${txs.filter((x) => x.status === "success").length} succeeded, ${failures.length} failed steps.`);
console.log(`Balances: ${Object.entries(balances).map(([n, b]) => `@${n} $${b}`).join(", ")} (expected ${Object.values(report.expected).map((b) => "$" + b).join(" / ")})`);
console.log(`Report: ${REPORT}`);
process.exit(failures.length ? 1 : 0);
