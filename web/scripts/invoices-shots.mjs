// node scripts/invoices-shots.mjs [output-dir]
// node scripts/invoices-shots.mjs [output-dir] --signed-out /pay/<id>
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { bytesToHex } from "viem";
import { base, fund, newPerson } from "./smoke-invoices.mjs";

const outDir = process.argv[2] || "/tmp/codex-invoices/shots";
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true });
const errors = [];
async function pageFor(storage) {
  const context = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  if (storage) await context.addInitScript(values => {
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, JSON.stringify(value));
  }, storage);
  const page = await context.newPage();
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(45000);
  return page;
}
async function shot(page, name) {
  await page.evaluate(() => document.fonts.ready);
  assert.ok(await page.evaluate(() => document.querySelector(".scroller").scrollWidth <= window.innerWidth), "No horizontal overflow");
  await page.screenshot({ path: `${outDir}/${name}.png` });
  console.log(`${outDir}/${name}.png`);
}
async function signedOut(path) {
  const guest = await pageFor();
  await guest.goto(base + path);
  await guest.getByRole("button", { name: "Sign in to pay" }).waitFor();
  await shot(guest, "pay-signed-out");
  for (const name of ["Create account", "Sign in to pay"]) {
    await guest.getByRole("button", { name }).click();
    await guest.waitForURL(base + "/");
    assert.equal(await guest.evaluate(() => sessionStorage.getItem("ioniq.returnTo")), path);
    await guest.goto(base + path);
  }
}
async function run() {
  if (process.argv.includes("--signed-out")) {
    const path = process.argv.at(-1);
    assert.match(path, /^\/pay\/0x[\da-f]{64}$/i);
    await signedOut(path);
    return;
  }
  const merchant = await pageFor(JSON.parse(readFileSync(new URL("../.demo-viewer.json", import.meta.url))));
  await merchant.goto(base + "/request");
  for (const digit of ["1", "2", ".", "5", "0"]) await merchant.getByRole("button", { name: digit, exact: true }).click();
  await merchant.getByRole("textbox", { name: "Note" }).fill("Lunch at the market");
  await merchant.getByRole("textbox", { name: "Note" }).blur();
  await shot(merchant, "request");
  await merchant.getByRole("button", { name: "Create request" }).click();
  const qr = merchant.getByRole("link", { name: "Open payment link" });
  await qr.waitFor();
  const path = new URL(await qr.getAttribute("href")).pathname;
  await shot(merchant, "request-share");
  await merchant.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
  await merchant.getByRole("button", { name: "Copy link" }).click();
  assert.equal(await merchant.evaluate(() => navigator.clipboard.readText()), base + path);
  if (!(await merchant.evaluate(() => typeof navigator.share === "function"))) {
    await merchant.getByRole("button", { name: "Share", exact: true }).click();
    assert.equal(await merchant.getByRole("textbox", { name: "Payment link" }).inputValue(), base + path);
    await merchant.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  }

  const payer = await newPerson("visitor");
  await fund(payer);
  const credentialId = randomBytes(16).toString("base64url");
  const viewer = await pageFor({
    "ioniq.profile.v1": { account: payer.account, name: payer.name, qx: payer.qx, qy: payer.qy, credentialId },
    "ioniq.devAuthenticator.v1": { [credentialId]: bytesToHex(payer.secret) },
  });
  await viewer.goto(base + path);
  const pay = viewer.getByRole("button", { name: /^Pay / });
  await pay.waitFor();
  await shot(viewer, "pay-signed-in");
  await signedOut(path);
  await pay.click();
  await viewer.getByRole("button", { name: "Done" }).click();
  await viewer.getByText(/^Proof ID/).waitFor();
  await shot(viewer, "pay-paid");

  await merchant.goto(base + "/invoices/new");
  await merchant.getByLabel("Customer name").fill("Northside Studio");
  await merchant.getByLabel("Customer username").fill("@" + payer.name);
  await merchant.getByLabel("Due date").fill(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
  await merchant.getByLabel("Item 1 description").fill("Letterpress prints");
  await merchant.getByLabel("Quantity").fill("2");
  await merchant.getByLabel("Unit price ($)").fill("8.50");
  await merchant.getByRole("button", { name: "Add item" }).click();
  await merchant.getByLabel("Item 2 description").fill("Archival envelope");
  await merchant.getByLabel("Unit price ($)").nth(1).fill("2.00");
  await merchant.getByRole("button", { name: "Remove item 2" }).click();
  await merchant.evaluate(() => document.querySelector(".scroller").scrollTo(0, 0));
  await shot(merchant, "invoices-new");
  await merchant.getByRole("button", { name: "Create invoice" }).click();
  await merchant.waitForURL(/\/invoices\/0x/);
  await merchant.getByRole("link", { name: "Open payment link" }).waitFor();
  await shot(merchant, "invoice-detail");
  const invoicePay = await merchant.getByRole("link", { name: "Open payment link" }).getAttribute("href");
  const pdfPath = await merchant.getByRole("link", { name: "Download PDF" }).getAttribute("href");
  const download = await merchant.request.get(base + pdfPath);
  assert.equal(download.headers()["content-type"], "application/pdf");
  await merchant.goto(base + "/invoices");
  await merchant.getByRole("heading", { name: "Northside Studio" }).first().waitFor();
  await shot(merchant, "invoices");
  console.log("Open invoice pay page:", invoicePay);
  for (const width of [360, 430]) {
    await viewer.setViewportSize({ width, height: 790 });
    await viewer.goto(invoicePay);
    await viewer.getByRole("button", { name: /^Pay / }).waitFor();
    assert.ok(await viewer.evaluate(() => document.querySelector(".scroller").scrollWidth <= window.innerWidth));
  }
  await merchant.goto(base + "/request");
  await merchant.getByRole("button", { name: "1", exact: true }).click();
  await merchant.getByRole("button", { name: "Create request" }).click();
  await merchant.getByRole("link", { name: "Open payment link" }).click();
  await merchant.getByRole("button", { name: "Cancel request" }).click();
  await merchant.getByRole("dialog").getByRole("button", { name: "Cancel request" }).click();
  await merchant.getByText("Cancelled", { exact: true }).waitFor();
  console.log("Verified both guest return paths, payment success, merchant cancellation and invoice download.");
}
try { await run(); assert.deepEqual(errors, []); }
finally { await browser.close(); }
