import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { checkPage } from "lintapple";
import { makeBoard } from "../dist/games/board-factory.js";
import { base, collectErrors } from "./browser-helpers.mjs";
const game = "sudoku",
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
        const ready = () => page.locator(".sudoku-grid").first().waitFor();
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

        const first = puzzle.initial.findIndex((v) => !v);
        await press(`[data-cell="${first}"]`);
        assert.ok((await page.locator(".sudoku-cell.is-peer").count()) > 0);
        await press(`[data-digit="${puzzle.solution[first]}"]`);
        assert.ok((await page.locator(".sudoku-cell.is-matching").count()) > 0);
        assert.equal(
          await page.locator(`[data-cell="${first}"]`).inputValue(),
          puzzle.solution[first],
        );
        await inspect("selected-number");
        await page.reload();
        await ready();
        assert.equal(
          await page.locator(`[data-cell="${first}"]`).inputValue(),
          puzzle.solution[first],
        );
        await page
          .getByRole("button", { name: "Restart", exact: true })
          .click();
        let count = puzzle.initial.filter((v) => v === "1").length;
        for (let i = 0; i < 36 && count < 6; i++)
          if (!puzzle.initial[i]) {
            await press(`[data-cell="${i}"]`);
            await press('[data-digit="1"]');
            count++;
          }
        assert.ok(
          await page
            .locator('[data-digit="1"]')
            .evaluate((n) => n.classList.contains("is-used-up")),
        );
        assert.equal(await page.locator('[data-digit="1"]').isEnabled(), true);
        await inspect("digit-used-up");
        await press('[data-digit="erase"]');
        assert.equal(
          await page.locator('[data-digit="1"] .sudoku-key-count').innerText(),
          "1 left",
        );
        await page
          .getByRole("button", { name: "Restart", exact: true })
          .click();
        for (let i = 0; i < 36; i++)
          if (!puzzle.initial[i]) {
            await press(`[data-cell="${i}"]`);
            await page.keyboard.press(puzzle.solution[i]);
          }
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
