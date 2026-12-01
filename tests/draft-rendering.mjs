import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { base, collectErrors } from "./browser-helpers.mjs";

const output = "test-results/draft-rendering";
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch();
const receipts = [];
try {
  for (const width of [390, 1440])
    for (const colorScheme of ["light", "dark"]) {
      const context = await browser.newContext({
        viewport: { width, height: 1000 },
        colorScheme,
        hasTouch: width === 390,
      });
      const page = await context.newPage();
      const errors = collectErrors(page);
      await page.clock.setFixedTime(new Date("2026-12-01T17:00:00Z"));
      for (const game of ["wordguess", "hive"]) {
        await page.goto(`${base}/${game}/`);
        const control =
          game === "wordguess" ? ".wordguess-keys" : ".hive-board";
        await page
          .locator(control)
          .waitFor()
          .catch(async (error) => {
            await page.screenshot({
              path: `${output}/failure.png`,
              fullPage: true,
            });
            await fs.writeFile(
              `${output}/failure.json`,
              JSON.stringify(
                {
                  width,
                  colorScheme,
                  game,
                  errors,
                  text: await page.locator("body").innerText(),
                },
                null,
                2,
              ),
            );
            throw error;
          });
        await page.evaluate((selector) => {
          window.originalControls = document.querySelector(selector);
        }, control);
        await page.locator(".puzzle-assistance summary").click();
        const letter =
          game === "wordguess"
            ? "A"
            : await page
                .locator('.hive-slot[data-slot="0"] .hive-cell')
                .innerText();
        await page.keyboard.type(letter.toLowerCase());
        assert.ok(
          await page.evaluate(
            (selector) =>
              window.originalControls === document.querySelector(selector),
            control,
          ),
          `${game}: typing retains controls`,
        );
        assert.ok(
          await page
            .locator(".puzzle-assistance")
            .evaluate((node) => node.open),
          `${game}: typing preserves open assistance`,
        );
        if (game === "wordguess") {
          await page.reload();
          await page.locator(".wordguess-key").first().waitFor();
          assert.equal(
            await page.locator('.wordguess-row[data-row="0"]').innerText(),
            letter,
          );
        } else
          assert.equal(await page.locator(".hive-entry").innerText(), letter);
        await page.screenshot({
          path: `${output}/${width}-${colorScheme}-${game}.png`,
          fullPage: true,
        });
        receipts.push({
          width,
          colorScheme,
          game,
          controlsRetained: true,
          draft: letter,
        });
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
} finally {
  await browser.close();
  await fs.writeFile(
    `${output}/receipt.json`,
    JSON.stringify(receipts, null, 2),
  );
}
console.log(
  "Draft typing retains controls, assistance and saved Word guess letters at both sizes and color preferences.",
);
