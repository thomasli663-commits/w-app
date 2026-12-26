// Uses the app in Chrome the way it is used on the iPhone. Needs Chrome, and a camera picture with the barcode
// 20003166 as a Y4M file:
//   CAMERA=/tmp/code.y4m node tests/app.e2e.js

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { chromium } from "playwright-core";

const ROOT = join(import.meta.dirname, "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const server = createServer(async ({ url }, answer) => {
  const path = new URL(url, "http://localhost").pathname.replace(/^\/w-app\//, "/").replace(/\/$/, "/index.html");
  try {
    const content = await readFile(join(ROOT, path));
    answer.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }).end(content);
  } catch {
    answer.writeHead(404).end();
  }
}).listen(0);
const address = `http://localhost:${server.address().port}/w-app/`;

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/usr/bin/google-chrome",
  args: [
    "--no-sandbox",
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    `--use-file-for-fake-video-capture=${process.env.CAMERA}`,
  ],
});
const phone = { viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" };
const problems = [];

async function openApp(options = {}, prepare = () => {}) {
  const context = await browser.newContext({ ...phone, permissions: ["camera", "clipboard-read", "clipboard-write"], ...options });
  await context.route("https://world.openfoodfacts.org/**", (route) =>
    readFile(join(ROOT, "tests/products/20003166.json")).then((body) => route.fulfill({ body, contentType: "application/json" })),
  );
  const page = await context.newPage();
  page.on("pageerror", (error) => problems.push(error.stack));
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
  await prepare(page);
  await page.goto(address);
  await page.waitForSelector("main");
  const screen = page.locator("main.screen:not([hidden])");
  return {
    page,
    context,
    screen,
    tap: (name) => screen.getByRole("button", { name, exact: true }).first().click(),
    type: async (keys) => {
      for (const key of keys) await screen.locator(".key", { hasText: key }).click();
    },
    shows: (text) => page.getByText(text, { exact: false }).locator("visible=true").first().waitFor({ timeout: 5_000 }),
  };
}

const steps = {
  async "scan, weigh, undo"() {
    const { page, screen, tap, type, shows } = await openApp();
    await tap("Scan");
    await shows("Haferflocken");
    await type("50");
    await shows("186");
    await tap("Add to today");
    await shows("Haferflocken added, 50 g");
    assert.equal(await screen.locator(".entry").count(), 1);
    await page.getByRole("button", { name: "Undo" }).click();
    assert.equal(await screen.locator(".entry").count(), 0);
  },

  async "scan the ingredients of a meal one after the other"() {
    const { screen, tap, type, shows } = await openApp();
    await tap("+ New");
    await tap("Scan ingredients");
    await tap("Scan");
    await shows("Crownfield");
    await type("300");
    await tap("Add, scan next");
    await shows("Crownfield");
    await type("200");
    await tap("Add to meal");
    await shows("Whole:");
    assert.equal(await screen.locator(".row").count(), 2);
    await screen.getByLabel("Total weight (g)").fill("1000");
    await screen.getByLabel("Name this meal").fill("Porridge");
    await tap("More portions");
    await shows("930 kcal");
    await tap("Save");
    await tap("Porridge 500 g, 930 kcal");
    await shows("Porridge added, 500 g");
  },

  async "data from the Pixel, undo, and everything still there after a restart"() {
    const { page, screen, tap, shows } = await openApp();
    await tap("Bring my data from the Pixel");
    await screen.locator("input[type=file]").setInputFiles(join(ROOT, "tests/android-backup.json"));
    await shows("In this file");
    await tap("Bring it in");
    await shows("All your data is here");
    await page.evaluate(() => wApp.store.saved());
    await page.reload();
    await page.waitForSelector("main");
    assert.equal(await page.evaluate(() => wApp.log.weights().length), 1);
    await screen.getByText("Backup").click();
    const [download] = await Promise.all([page.waitForEvent("download"), tap("Save a backup")]);
    const saved = JSON.parse(await readFile(await download.path(), "utf8"));
    assert.deepEqual([saved.tables.foods.length, saved.photos.length], [3, 1]);
    await shows("Last backup");
    await shows("Today");
  },

  async "calories burned from Apple Health"() {
    const { page, screen, tap, type, shows } = await openApp();
    const [first, second] = await page.evaluate(async () => {
      const { plusDays } = await import("./js/dates.js");
      return [2, 1].map((ago) => plusDays(wApp.log.today(), -ago).split("-").reverse().join("."));
    });
    await screen.locator(".tile").nth(1).click();
    await screen.getByText("Calories burned").click();
    assert.equal(await screen.locator("a.button").getAttribute("href"), "shortcuts://run-shortcut?name=W%20app");
    await page.evaluate(() => navigator.clipboard.writeText("hello"));
    await tap("2. Paste");
    await shows("That isn't what the shortcut copies");
    await page.evaluate((text) => navigator.clipboard.writeText(text), `${first}, 00:00\n${second}, 00:00\n600,4\n1.000,2`);
    await tap("2. Paste");
    await shows("Burned at rest");
    await type("1900");
    await tap("Save");
    await shows("2 days read from Apple Health");
    await shows("2,700");
    assert.equal(await page.evaluate(() => wApp.log.burn().kcal), 2700);
  },

  async "going back with the phone's gesture closes one screen"() {
    const { page, screen, tap } = await openApp();
    const name = () => screen.getAttribute("data-screen");
    await tap("Meals");
    await tap("Add a preset meal");
    await page.goBack();
    await page.waitForTimeout(100);
    assert.equal(await name(), "Meals");
    await page.goBack();
    await page.waitForTimeout(100);
    assert.equal(await name(), "Today");
    await tap("+ kcal");
    await tap("Back");
    assert.equal(await name(), "Today");
  },

  async "opens without a connection, and says so when a product can't be looked up"() {
    const { page, context, tap, shows } = await openApp();
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForSelector("main");
    await context.unroute("https://world.openfoodfacts.org/**");
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector("main");
    await tap("Scan");
    await shows("Couldn't reach the food database");
    problems.splice(0, problems.length, ...problems.filter((text) => !text.includes("ERR_INTERNET_DISCONNECTED")));
  },

  async "in Safari on the iPhone, it first asks to be installed"() {
    const userAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
    const safari = await openApp({ userAgent });
    await safari.shows("Add to Home Screen");
    const installed = await openApp({ userAgent }, (page) =>
      page.addInitScript(() => Object.defineProperty(Navigator.prototype, "standalone", { get: () => true })),
    );
    await installed.shows("Bring my data from the Pixel");
  },
};

try {
  for (const [name, step] of Object.entries(steps)) {
    await step();
    assert.deepEqual(problems, [], name);
    console.log(`ok - ${name}`);
  }
} finally {
  await browser.close();
  server.close();
}
