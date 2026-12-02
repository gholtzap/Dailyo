import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { checkPage } from "lintapple";
import { makeBoard } from "../dist/games/board-factory.js";
import { base, collectErrors } from "./browser-helpers.mjs";
const game = "crowns",
  day = "2026-11-30",
  puzzle = makeBoard(game, day);
const engine = process.env.WEBKIT ? webkit : chromium;
const browser = await engine.launch();
const output = `test-results/${game}-feel-${engine.name()}`;
await fs.mkdir(output, { recursive: true });
const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8")),
  reports = [];
try {
  for (const width of [390, 1440])
    for (const colorScheme of ["light", "dark"])
      for (const reducedMotion of ["no-preference", "reduce"]) {
        const viewport = { width, height: width === 390 ? 844 : 1000 };
        const context = await browser.newContext({
          viewport,
          colorScheme,
          reducedMotion,
          hasTouch: width === 390,
        });
        await context.addInitScript(() =>
          Object.defineProperty(navigator, "webdriver", { get: () => false }),
        );
        const page = await context.newPage();
        page.setDefaultTimeout(10000);
        const errors = collectErrors(page);
        await page.clock.setFixedTime(new Date(day + "T17:00:00Z"));
        const ready = () => page.locator(".crowns-grid").first().waitFor();
        const press = (selector) =>
          page.locator(selector)[width === 390 ? "tap" : "click"]();
        const inspect = async (state) => {
          await page.waitForFunction(() =>
            document.getAnimations().every((a) => a.playState !== "running"),
          );
          const report = await checkPage(page, policy);
          reports.push({ width, colorScheme, reducedMotion, state, ...report });
          await page.screenshot({
            path: `${output}/${width}-${colorScheme}-${reducedMotion}-${state}.png`,
            fullPage: true,
          });
        };
        await page.goto(`${base}/${game}/`);
        await ready();
        assert.equal(
          await page.evaluate(
            () => getComputedStyle(document.documentElement).colorScheme,
          ),
          "dark",
        );
        await inspect("opening");
        await page
          .getByRole("button", { name: "How to play", exact: true })
          .click();
        await page.getByRole("dialog").waitFor();
        await page.keyboard.press("Escape");

        const top = (await page.locator(".crowns-grid").boundingBox()).y;
        await press('[data-cell="0"]');
        await press('[data-cell="1"]');
        assert.equal(await page.locator(".is-conflict").count(), 2);
        assert.match(
          await page.locator('[data-cell="0"]').getAttribute("aria-label"),
          /same row/,
        );
        assert.equal((await page.locator(".crowns-grid").boundingBox()).y, top);
        await inspect("conflict");
        await press('[data-cell="1"]');
        assert.equal(await page.locator(".is-conflict").count(), 0);
        assert.equal(await page.locator(".crowns-ruled-out").count(), 1);
        await inspect("ruled-out");
        await page.getByRole("button", { name: "Undo", exact: true }).click();
        assert.equal(await page.locator(".is-conflict").count(), 2);
        await page.reload();
        await ready();
        assert.equal(await page.locator(".is-conflict").count(), 2);
        await page
          .getByRole("button", { name: "Restart", exact: true })
          .click();
        for (const i of puzzle.solution) await press(`[data-cell="${i}"]`);
        await page
          .locator("#puzzle-title")
          .filter({ hasText: "Solved" })
          .waitFor();

        await inspect("finished");
        assert.deepEqual(errors, []);
        await context.close();
      }
} finally {
  await browser.close();
  await fs.writeFile(
    `${output}/receipt.json`,
    JSON.stringify(
      { command: `node tests/${game}-feel.mjs`, reports },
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
  `${game}: mobile/desktop, both system preferences, normal/reduced motion, gameplay and UI policy passed.`,
);
