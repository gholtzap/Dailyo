import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { base, collectErrors, useLineup } from "./browser-helpers.mjs";

const games = [
  "flags",
  "languages",
  "vocabulary",
  "maprot",
  "yearrot",
  "borderrot",
  "ladderrot",
  "cluerot",
  "skyrot",
  "pricerot",
  "skylinerot",
  "zoomrot",
  "orderrot",
  "capitalrot",
  "chessrot",
  "shaperot",
  "trainrot",
  "trainrot-world/nyc",
  "trainrot-world/london",
];
const browser = await chromium.launch();
const receipts = [];
try {
  for (const game of games) {
    const context = await browser.newContext();
    const page = await context.newPage();
    const requests = [],
      errors = [];
    page.on("request", (request) =>
      requests.push(new URL(request.url()).pathname),
    );
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}/${game}/`);
    await page
      .locator(
        ".choice, #question-title, #round-title, #extra-title, [data-route]",
      )
      .first()
      .waitFor();
    const hints = await page
      .locator("link[data-puzzle-preload]")
      .evaluateAll((links) => links.map((link) => new URL(link.href).pathname));
    assert.ok(hints.length, `${game}: missing puzzle data hints`);
    const resources = await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .map(({ name, initiatorType }) => ({
          path: new URL(name).pathname,
          initiatorType,
        })),
    );
    for (const path of hints) {
      assert.equal(
        requests.filter((url) => url === path).length,
        1,
        `${game}: ${path} must be downloaded once`,
      );
      assert.equal(
        resources.find((resource) => resource.path === path)?.initiatorType,
        "link",
        `${game}: HTML must start ${path}`,
      );
    }
    if (game === "trainrot-world/london")
      assert.ok(
        !requests.some((path) => path.endsWith("/boroughs.json")),
        "Non-NYC maps must not download unused geography",
      );
    assert.deepEqual(errors, []);
    receipts.push({ game, hints, singleDownload: true });
    await context.close();
  }
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route("**/games/data/flags.json", (route) =>
    route.fulfill({ status: 503 }),
  );
  await page.goto(`${base}/flags/`);
  const reload = page.getByRole("button", { name: "Reload game", exact: true });
  await reload.waitFor();
  await page.unroute("**/games/data/flags.json");
  await reload.click();
  await page.locator(".choice").first().waitFor();
  await context.close();
  const shared = await browser.newContext();
  await shared.addInitScript(() => {
    window.datasetReads = [];
    for (const method of ["text", "json"]) {
      const original = Response.prototype[method];
      Response.prototype[method] = function (...args) {
        if (this.url.includes("/games/data/"))
          window.datasetReads.push(this.url);
        return original.apply(this, args);
      };
    }
  });
  const rush = await shared.newPage();
  await rush.goto(`${base}/rush/pricerot/`);
  await rush.waitForFunction(
    () =>
      [...document.querySelectorAll("iframe")].filter((frame) =>
        frame.contentDocument?.querySelector("#price-dollars"),
      ).length >= 2,
  );
  const reads = (
    await Promise.all(
      rush
        .frames()
        .map((frame) => frame.evaluate(() => window.datasetReads ?? [])),
    )
  ).flat();
  assert.equal(
    reads.filter((url) => url.endsWith("/pricerot.json")).length,
    1,
    "Current and upcoming Rush rounds must share one parsed dataset",
  );
  await rush.route("**/games/data/pricerot.json", (route) =>
    route.fulfill({ status: 503 }),
  );
  await rush.reload();
  await rush.locator("#rush-retry:not([hidden])").waitFor();
  await rush.unroute("**/games/data/pricerot.json");
  await rush.locator("#rush-retry").click();
  await rush.frameLocator("iframe[title]").locator("#price-dollars").waitFor();
  await shared.close();
  const daily = await browser.newContext();
  await useLineup(daily, ["flags", "languages", "vocabulary"]);
  await daily.addInitScript(() => {
    window.datasetReads = [];
    const original = Response.prototype.text;
    Response.prototype.text = function (...args) {
      if (this.url.includes("/games/data/"))
        window.top.datasetReads.push(new URL(this.url).pathname);
      return original.apply(this, args);
    };
  });
  const feed = await daily.newPage();
  const errors = collectErrors(feed);
  await feed.goto(`${base}/daily/`);
  const game = (name) => feed.frameLocator(`iframe[title="${name}"]`);
  await game("flagrot").locator(".choice").first().waitFor();
  await feed.locator("#feed-skip").click();
  await game("langrot").locator(".choice").first().waitFor();
  await feed.locator("#feed-undo").click();
  await game("flagrot").locator(".choice").first().waitFor();
  const dailyReads = await feed.evaluate(() => window.datasetReads);
  for (const name of ["flags", "languages"])
    assert.equal(
      dailyReads.filter((path) => path === `/games/data/${name}.json`).length,
      1,
      `Daily Skip → Undo must reuse the prepared ${name} dataset`,
    );
  receipts.push({ dailySkipUndo: true, reads: dailyReads });
  // A rejected cache entry must not keep Retry stuck on the original failure.
  const recovery = await daily.newPage();
  const recoveryErrors = collectErrors(recovery);
  await recovery.route("**/games/data/flags.json", (route) =>
    route.fulfill({ status: 503 }),
  );
  await recovery.goto(`${base}/daily/`);
  await recovery.locator("#feed-retry").waitFor({ state: "visible" });
  await recovery.unroute("**/games/data/flags.json");
  await recovery.locator("#feed-retry").click();
  await recovery
    .frameLocator('iframe[title="flagrot"]')
    .locator(".choice")
    .first()
    .waitFor();
  assert.deepEqual(errors, []);
  assert.deepEqual(recoveryErrors, []);
  receipts.push({ dailyFailedDatasetRetry: true });
  await daily.close();
  console.log(
    `${games.length} game pages: early data downloads reused once; failed preload recovers on reload.`,
  );
} finally {
  await browser.close();
  await fs.mkdir("test-results/performance", { recursive: true });
  await fs.writeFile(
    "test-results/performance/puzzle-preloads.json",
    JSON.stringify(receipts, null, 2),
  );
}
