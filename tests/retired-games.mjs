import {
  rushGames,
  rushMenuGames,
  quickRushGames,
} from "../dist/daily/rush-games.js";
import { boardGames } from "../dist/games/board-catalog.js";
import { gameName } from "../dist/game-names.js";
import { initialMixedRun } from "./rush-helpers.mjs";
import { ciWidths, ciColorSchemes } from "./ci-parts.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import { retiredGames } from "../dist/retired-games.js";
import { useLineup, base, collectErrors } from "./browser-helpers.mjs";

const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
const output = "test-results/retired-games";
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch();
const receipts = [],
  reports = [];
const retiredLabels = [
  "Angles",
  "Split",
  "Estimates",
  "Rhythm",
  "Count",
  "Sort",
  "Track",
];
try {
  for (const viewport of policy.viewports.filter((v) =>
    ciWidths([390, 1440]).includes(v.width),
  ))
    for (const colorScheme of ciColorSchemes()) {
      const page = await browser.newPage({ viewport, colorScheme });
      page.setDefaultTimeout(10000);
      await useLineup(page);
      await initialMixedRun(page, "2026-11-26");
      const errors = collectErrors(page);
      await page.route("**/api/daily-score", (route) =>
        route.fulfill({ status: 404 }),
      );
      await page.clock.setFixedTime(new Date("2026-11-26T17:00:00Z"));
      // Existing skips for retired games must not affect the new Daily roster.
      await page.addInitScript((retired) => {
        localStorage.setItem(
          "dailyo:daily-feed:skipped:2026-11-26",
          JSON.stringify(retired),
        );
      }, retiredGames);
      for (const mix of ["daily", "rush"]) {
        for (const game of retiredGames) {
          await page.goto(
            `${base}/${mix === "rush" ? "rush/" : ""}${game}/?practice=1`,
          );
          await page.waitForURL(`${base}/${mix}/`);
          await page.locator(".site-masthead").waitFor();
          assert.equal(
            await page.locator(`iframe[title="${game}"]`).count(),
            0,
          );
        }
        await page.evaluate(() => {
          localStorage.clear();
          sessionStorage.clear();
        });
        await page.goto(`${base}/${mix}/`);
        await page.locator("iframe:not(.feed-loading)").first().waitFor();
        const menu = page.locator(".site-more");
        await menu.locator("summary").press("Enter");
        const labels = await menu.locator("a span").allTextContents();
        for (const label of retiredLabels)
          assert.ok(!labels.includes(label), label);
        assert.equal(
          labels.length,
          (mix === "rush" ? rushMenuGames.length : 18 + quickRushGames.length) +
            boardGames.length +
            1,
        ); // Daily's directory includes Subway cities.
        reports.push({
          viewport,
          colorScheme,
          state: `${mix}-menu`,
          ...(await checkPage(page, policy)),
        });
        await page.screenshot({
          path: `${output}/${viewport.width}-${colorScheme}-${mix}-menu.png`,
          fullPage: true,
        });
        await menu.locator("summary").press("Enter");
        if (mix === "daily") {
          for (let round = 0; round < 16; round++) {
            await page
              .locator("#feed-progress")
              .filter({ hasText: `${round + 1} of 16` })
              .waitFor();
            await page.locator("#feed-skip").click();
          }
        } else {
          for (let round = 0; round < rushGames.length; round++) {
            if (
              await page
                .getByRole("button", { name: "Resume", exact: true })
                .isVisible()
            )
              await page
                .getByRole("button", { name: "Resume", exact: true })
                .click();
            await page
              .locator("#rush-status")
              .filter({
                hasText: `${gameName(rushGames[round].label)} · Round 1`,
              })
              .waitFor();
            const title = await page
              .locator("iframe[title]:not([hidden])")
              .getAttribute("title");
            assert.ok(!retiredGames.includes(title));
            await page
              .getByRole("button", { name: "Skip game", exact: true })
              .click();
          }
        }
        await page
          .getByRole("heading", {
            name: mix === "daily" ? "Daily recap" : "Rush recap",
          })
          .waitFor();
        if (mix === "rush")
          await page.locator(".rush-breakdown > summary").click();
        assert.equal(
          await page.locator("#feed-results li").count(),
          mix === "daily" ? 16 : rushGames.length,
        );
        for (const label of retiredLabels)
          assert.equal(
            await page
              .locator("#feed-results li strong")
              .filter({ hasText: new RegExp(`^${label}$`) })
              .count(),
            0,
          );
        // The heading, score and rows enter separately. Contrast needs the
        // settled recap rather than a frame while its text is still moving.
        await page.waitForFunction(() =>
          document
            .getAnimations()
            .every((a) => a.playState !== "running" && !a.pending),
        );
        reports.push({
          viewport,
          colorScheme,
          state: `${mix}-recap`,
          ...(await checkPage(page, policy)),
        });
        await page.screenshot({
          path: `${output}/${viewport.width}-${colorScheme}-${mix}-recap.png`,
          fullPage: true,
        });
        await page.evaluate(() => {
          localStorage.clear();
          sessionStorage.clear();
        });
      }
      assert.deepEqual(errors, []);
      receipts.push({
        viewport,
        colorScheme,
        redirects: retiredGames.length * 2,
        daily: 14,
        rush: 8,
      });
      await page.close();
    }
} finally {
  for (const page of browser.contexts().flatMap((context) => context.pages())) {
    await page.screenshot({ path: `${output}/last-state.png`, fullPage: true });
  }
  await browser.close();
  await fs.writeFile(
    `${output}/receipt.json`,
    JSON.stringify(
      { base, command: "node tests/retired-games.mjs", receipts, reports },
      null,
      2,
    ),
  );
}
assert.deepEqual(
  reports.flatMap((r) => r.findings),
  [],
);
console.log(
  "Retired games: redirects, menus, complete Daily/Rush rotations and recaps; mobile/desktop, both system preferences, UI policy passed.",
);
