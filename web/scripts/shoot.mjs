// Headless screenshots of ioniq (uses the system Chrome). Run `node scripts/seed-demo.mjs .demo-viewer.json`
// first so there's a signed-in demo user with payments. Usage (from web/):
//   node scripts/shoot.mjs <outDir> <desktop|mobile> <shot...> [--signed-out]
// shot = route[#action], e.g. home, home#pay, send#amount, send#review, activity#detail, me, welcome, welcome#username
import { chromium } from "playwright-core";
import { readFileSync, mkdirSync } from "node:fs";

const args = process.argv.slice(2);
const signedOut = args.includes("--signed-out");
const [outDir, mode, ...shots] = args.filter((a) => !a.startsWith("--"));
const BASE = "http://localhost:3000";
mkdirSync(outDir, { recursive: true });
const storage = JSON.parse(readFileSync(new URL("../.demo-viewer.json", import.meta.url), "utf8"));

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true });
const context = await browser.newContext(
  mode === "mobile"
    ? { viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
);
if (!signedOut) {
  await context.addInitScript((s) => {
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v));
  }, storage);
}
const page = await context.newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));

const ROUTES = {
  welcome: "/",
  home: "/home",
  activity: "/activity",
  me: "/me",
  assistant: "/assistant",
  send: "/send",
};
const ACTIONS = {
  "home#pay": async () => page.getByRole("button", { name: /move money/i }).click(),
  "send#amount": async () => page.goto(`${BASE}/send?to=ben&amount=12.50&note=Lunch`),
  "send#review": async () => {
    await page.goto(`${BASE}/send?to=ben&amount=12.50&note=Lunch`);
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: /^review/i }).click();
  },
  "send#progress": async () => {
    await page.goto(`${BASE}/send?to=ben&amount=3.25&note=Snacks`);
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: /^review/i }).click();
    await page.waitForTimeout(700);
    await page.getByRole("button", { name: /^pay \$/i }).click();
    await page.waitForTimeout(250);
  },
  "send#success": async () => {
    await page.goto(`${BASE}/send?to=ben&amount=3.25&note=Snacks`);
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: /^review/i }).click();
    await page.waitForTimeout(700);
    await page.getByRole("button", { name: /^pay \$/i }).click();
    await page.getByRole("button", { name: /^done$/i }).waitFor({ timeout: 30000 });
  },
  "activity#detail": async () => page.locator("main button").filter({ hasText: "@" }).first().click(),
  "welcome#username": async () => page.getByRole("button", { name: /get started|create/i }).click(),
};

for (const shot of shots) {
  const [route] = shot.split("#");
  await page.goto(BASE + (ROUTES[route] ?? `/${route}`));
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1200);
  if (ACTIONS[shot]) {
    await ACTIONS[shot]();
    await page.waitForTimeout(1400);
  }
  const file = `${outDir}/${mode}-${shot.replace("#", "-")}.png`;
  await page.screenshot({ path: file });
  console.log(file);
}
if (errors.length) console.log("console errors:\n  " + [...new Set(errors)].join("\n  "));
await browser.close();
