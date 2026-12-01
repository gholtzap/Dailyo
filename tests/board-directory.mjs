import { ciWidths } from "./ci-parts.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { boardGames } from "../dist/games/board-catalog.js";
import { base } from "./browser-helpers.mjs";
const browser = await chromium.launch();
const ciWidth = process.argv.find((arg) => arg.startsWith("--ci-width="));
const variant = ciWidth ? `-${ciWidth.split("=")[1]}` : "";
const receipts = [];
const popular = [
  "Word guess",
  "Groups",
  "Letter hive",
  "Mini crossword",
  "Path",
  "Mini Sudoku",
  "Crowns",
  "Balance",
];
try {
  for (const width of ciWidths([390, 1440])) {
    const page = await browser.newPage({
      viewport: { width, height: 1000 },
      colorScheme: "light",
    });
    let releaseFrame = () => {};
    let readyFrame = Promise.resolve();
    await page.route("**/*", async (route) => {
      if (
        route.request().isNavigationRequest() &&
        route.request().frame().parentFrame()
      )
        await readyFrame;
      await route.continue();
    });
    for (const game of boardGames) {
      readyFrame = new Promise((resolve) => {
        releaseFrame = resolve;
      });
      await page.goto(base, { waitUntil: "domcontentloaded" });
      await page
        .locator("iframe.feed-loading")
        .first()
        .waitFor({ state: "attached" });
      await page.locator(".site-more summary").click();
      releaseFrame();
      await page.locator("iframe[title]:not(.feed-loading)").waitFor();
      assert.ok(
        await page.locator(".site-more").evaluate((menu) => menu.open),
        "A game finishing loading must preserve the open Games menu",
      );
      assert.deepEqual(
        (await page.locator(".site-more-links a span").allTextContents()).slice(
          0,
          popular.length,
        ),
        popular,
        "The full directory leads with familiar, approachable games",
      );
      const link = page
        .getByRole("navigation", { name: "Games", exact: true })
        .getByRole("link", { name: game.name, exact: true });
      assert.equal(await link.getAttribute("href"), `/${game.id}/`);
      await link.click();
      await page.locator(".puzzle-grid").waitFor();
      assert.equal(
        await page.locator("body").getAttribute("data-game"),
        game.id,
      );
      assert.deepEqual(
        (await page.locator(".site-more-links a span").allTextContents()).slice(
          0,
          popular.length - 1,
        ),
        popular
          .filter((name) => name !== game.name)
          .slice(0, popular.length - 1),
        "Standalone games preserve the directory order while omitting themselves",
      );
      receipts.push({ width, game: game.id, url: page.url() });
    }
    await page.close();
  }
} finally {
  await browser.close();
  await fs.mkdir("test-results/board-games", { recursive: true });
  await fs.writeFile(
    `test-results/board-games/directory${variant}.json`,
    JSON.stringify({ base, receipts }, null, 2),
  );
}
console.log(
  `Every board game is reachable through Games at ${ciWidths([390, 1440]).join(" and ")}px.`,
);
