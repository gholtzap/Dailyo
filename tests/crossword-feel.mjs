import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { checkPage } from "lintapple";
import { makeBoard } from "../dist/games/board-factory.js";
import { base, collectErrors } from "./browser-helpers.mjs";
const game = "crossword",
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
        const ready = () => page.locator(".crossword-grid").first().waitFor();
        const press = (selector) =>
          page.locator(selector)[width === 390 ? "tap" : "click"]();
        const inspect = async (state) => {
          await page.waitForFunction(() =>
            document.getAnimations().every((a) => a.playState !== "running"),
          );
          // Native text inputs can silently clip glyphs even when their outer
          // control bounds pass layout checks. Reserve room for every letter.
          const clipped = await page
            .locator(".crossword-grid input")
            .evaluateAll(async (cells) => {
              await document.fonts.ready;
              const canvas = document.createElement("canvas");
              const painter = canvas.getContext("2d");
              return cells.flatMap((cell) => {
                const style = getComputedStyle(cell);
                painter.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
                const glyphs = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((letter) =>
                  painter.measureText(letter),
                );
                const widest = Math.max(
                  ...glyphs.map((glyph) =>
                    Math.max(
                      glyph.width,
                      glyph.actualBoundingBoxLeft +
                        glyph.actualBoundingBoxRight,
                    ),
                  ),
                );
                const tallest = Math.max(
                  ...glyphs.map(
                    (glyph) =>
                      glyph.actualBoundingBoxAscent +
                      glyph.actualBoundingBoxDescent,
                  ),
                );
                const bounds = cell.getBoundingClientRect();
                const width =
                  bounds.width -
                  parseFloat(style.borderLeftWidth) -
                  parseFloat(style.borderRightWidth) -
                  parseFloat(style.paddingLeft) -
                  parseFloat(style.paddingRight);
                const height =
                  bounds.height -
                  parseFloat(style.borderTopWidth) -
                  parseFloat(style.borderBottomWidth) -
                  parseFloat(style.paddingTop) -
                  parseFloat(style.paddingBottom);
                return width < widest + 2 || height < tallest
                  ? [
                      {
                        cell: cell.dataset.cell,
                        width,
                        height,
                        widest,
                        tallest,
                      },
                    ]
                  : [];
              });
            });
          assert.deepEqual(
            clipped,
            [],
            "Every crossword letter must fit inside the input's content box",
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

        const first = puzzle.clues[0];
        assert.equal(
          await page.locator('[data-cell="0"]').getAttribute("inputmode"),
          "none",
        );
        const enter = await page.locator('[data-key="Enter"]').boundingBox();
        assert.ok(enter.y + enter.height <= viewport.height);
        for (const i of first.cells)
          await press(`[data-key="${puzzle.solution[i]}"]`);
        assert.ok(
          await page
            .locator('[data-clue="0"]')
            .evaluate((n) => n.classList.contains("is-filled")),
        );
        assert.equal(
          await page.locator('[data-clue="0"]').getAttribute("aria-pressed"),
          "false",
        );
        await inspect("filled-clue");
        if (width === 390)
          await page
            .getByRole("button", { name: "All clues", exact: true })
            .click();
        await inspect("all-clues");
        await page.locator('[data-clue="0"]').click();
        await press('[data-key="Backspace"]');
        assert.equal(await page.locator('[data-cell="0"]').inputValue(), "");
        await press(`[data-key="${puzzle.solution[0]}"]`);
        await page.reload();
        await ready();
        assert.equal(
          await page.locator('[data-cell="0"]').inputValue(),
          puzzle.solution[0],
        );
        for (let i = 0; i < 25; i++)
          if (puzzle.solution[i] !== "#") {
            await page.locator(`[data-cell="${i}"]`).focus();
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
