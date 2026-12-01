import { ciWidths, ciColorSchemes } from "./ci-parts.mjs";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { base, tokenColor, tokenRgb as rgb } from "./browser-helpers.mjs";
const browser = await chromium.launch({ headless: true }),
  reports = [];
try {
  for (const width of ciWidths([390, 1440]))
    for (const colorScheme of ciColorSchemes()) {
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        colorScheme,
      });
      await page.goto(new URL("/trainrot/", base).href);
      await page.locator("#reveal").waitFor();
      assert.equal(
        await page.locator("meta[name=theme-color]").getAttribute("content"),
        tokenColor("paper"),
      );
      const actual = await page.evaluate(() => ({
        scheme: getComputedStyle(document.documentElement).colorScheme,
        background: getComputedStyle(document.querySelector(".planner"))
          .backgroundColor,
        land: getComputedStyle(document.querySelector("#city-map path")).fill,
        water: getComputedStyle(document.querySelector(".map-panel"))
          .backgroundColor,
      }));
      assert.deepEqual(actual, {
        scheme: "dark",
        background: rgb("paper"),
        land: rgb("map-land"),
        water: rgb("well"),
      });
      const helpButton = page.getByRole("button", {
        name: "How to play",
        exact: true,
      });
      const helpDialog = page.getByRole("dialog", { name: "How to play" });
      await helpButton.press("Enter");
      await helpDialog.waitFor();
      assert.equal(
        await helpDialog.evaluate((n) => getComputedStyle(n).backgroundColor),
        rgb("panel"),
      );
      await helpDialog
        .getByRole("button", { name: "Close", exact: true })
        .click();
      await helpDialog.waitFor({ state: "hidden" });
      assert.equal(
        await helpButton.evaluate((n) => n === document.activeElement),
        true,
      );
      await helpButton.click();
      await helpDialog.waitFor();
      await page.keyboard.press("Escape");
      await helpDialog.waitFor({ state: "hidden" });
      await page.screenshot({
        path: `test-results/${width}-${colorScheme}-dark-default.png`,
        fullPage: true,
      });
      reports.push({ width, systemPreference: colorScheme, ...actual });
      for (const route of [
        "/flags/",
        "/orderrot/",
        "/chessrot/",
        "/maprot/",
        "/daily/",
        "/rush/flagrot/",
        "/rush/anagram/",
        "/rush/numbertarget/",
        "/capitalrot/",
        "/rush/capitalrot/",
      ]) {
        await page.goto(new URL(route, base).href);
        await page.locator(".site-masthead").waitFor();
        const theme = await page.evaluate(() => ({
          scheme: getComputedStyle(document.documentElement).colorScheme,
          background: getComputedStyle(document.body).backgroundColor,
        }));
        assert.deepEqual(
          theme,
          { scheme: "dark", background: rgb("paper") },
          `${route} stays dark with ${colorScheme} system preference`,
        );
        reports.push({ width, systemPreference: colorScheme, route, ...theme });
        if (route === "/daily/" || route.startsWith("/rush/")) {
          const embedded = page.frameLocator(
            "iframe:not(.feed-loading):not([hidden])",
          );
          await (
            route.startsWith("/rush/")
              ? page.getByRole("button", { name: "How to play", exact: true })
              : embedded.locator(".game-help button")
          ).waitFor();
          assert.deepEqual(
            await embedded.locator("body").evaluate((body) => ({
              scheme: getComputedStyle(document.documentElement).colorScheme,
              background: getComputedStyle(body).backgroundColor,
            })),
            {
              scheme: "dark",
              background: rgb(
                (await embedded.locator("body").evaluate(() => innerWidth)) <
                  700
                  ? "paper"
                  : "panel",
              ),
            },
            `${route} embedded game stays dark with ${colorScheme} system preference`,
          );
        }
      }

      await page.close();
    }
  console.log(JSON.stringify(reports, null, 2));
} finally {
  await fs.mkdir("test-results", { recursive: true });
  await fs.writeFile(
    `test-results/dark-theme${process.argv
      .slice(2)
      .map((a) => a.replace(/[^a-zA-Z0-9_.-]/g, "-"))
      .join("")}.json`,
    JSON.stringify(reports, null, 2),
  );
  await browser.close();
}
