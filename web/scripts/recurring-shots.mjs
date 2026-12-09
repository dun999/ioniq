// From web/: node scripts/recurring-shots.mjs [output directory] [viewport width]
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { createPublicClient, http } from "viem";

const base = "http://localhost:3000";
assert.equal(await createPublicClient({ transport: http(base + "/api/rpc") }).getChainId(), 440050);
const dir = process.argv[2] ?? "/tmp/codex-recurring/shots";
const width = Number(process.argv[3] ?? 393);
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome" });
try {
  const context = await browser.newContext({ viewport: { width, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const storage = JSON.parse(readFileSync(new URL("../.demo-viewer.json", import.meta.url), "utf8"));
  await context.addInitScript(values => {
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, JSON.stringify(value));
  }, storage);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const button = (name, scope = page) => scope.getByRole("button", { name, exact: true });
  async function shot(name) {
    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.locator("main").evaluate(el => el.scrollWidth > el.clientWidth);
    assert.equal(overflow, false, `${name} overflows horizontally`);
    const path = join(dir, name + ".png");
    await page.screenshot({ path, animations: "disabled" });
    console.log(path);
  }

  await page.goto(base + "/recurring/new");
  await page.getByRole("textbox", { name: "Payee username" }).fill("ben");
  await button("@ben").click();
  await button("Enter payment amount").click();
  for (const digit of ["1", "2", ".", "5", "0"]) await button(digit).click();
  await button("Done").click();
  await page.getByLabel("How often").selectOption("604800");
  await page.getByLabel("First payment", { exact: true }).selectOption("date");
  const start = new Date();
  start.setDate(start.getDate() + 7);
  start.setHours(9, 0, 0, 0);
  const localDate = new Date(+start - start.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  await page.getByLabel("First payment date and time").fill(localDate);
  await page.getByLabel("Number of payments").fill("6");
  await page.getByLabel("Note", { exact: true }).fill("Coffee club");
  await page.getByLabel("Note", { exact: true }).blur();
  await shot("new");
  await button("Review").click();
  await page.getByRole("dialog", { name: "Review recurring payment" }).waitFor();
  await page.waitForTimeout(500);
  await shot("review");
  await button("Set up with Face ID").click();
  await button("Done").waitFor({ timeout: 45_000 });
  await button("Done").click();
  const card = page.getByRole("listitem").filter({ hasText: "@ben" }).filter({ hasText: "6 payments left" }).last();
  await card.waitFor();
  await shot("list");
  // Stop the future fixture after capturing it so it cannot debit the shared demo user.
  await button("Cancel", card).click();
  await button("Cancel with Face ID").click();
  await page.getByText("Recurring payment cancelled", { exact: true }).waitFor({ timeout: 45_000 });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
