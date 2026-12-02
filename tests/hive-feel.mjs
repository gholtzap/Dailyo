import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { checkPage } from "lintapple";
import { makeBoard } from "../dist/games/board-factory.js";
import { base, collectErrors } from "./browser-helpers.mjs";
const game = "hive",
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
        const ready = () => page.locator(".hive-cell").first().waitFor();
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

        const four = puzzle.answers.find((w) => w.length === 4),
          seven = puzzle.answers.find((w) => new Set(w).size === 7);
        const input = async (word) => {
          for (const letter of word) await press(`[data-key="${letter}"]`);
          await press('[data-key="Enter"]');
        };
        const top = (await page.locator(".hive-board").boundingBox()).y;
        await input(four);
        assert.equal(
          await page.locator(".hive-latest").innerText(),
          four[0] + four.slice(1).toLowerCase(),
        );
        assert.equal(
          (await page.locator(".hive-board").boundingBox()).y,
          top,
          "accepting words keeps the hive still",
        );
        await input(seven);
        assert.match(
          await page.locator(".hive-feedback").innerText(),
          /All seven letters/,
        );
        assert.ok(
          Number(
            await page.locator(".hive-meter").getAttribute("aria-valuenow"),
          ) > 1,
        );
        await inspect("accepted-seven-letters");
        await press(".hive-found summary");
        assert.equal(await page.locator(".hive-words li").count(), 2);
        await press(`[data-key="${puzzle.center}"]`);
        const letters = () =>
          page
            .locator(".hive-cell")
            .evaluateAll((ns) => ns.map((n) => n.textContent));
        const before = await letters();
        await press('[data-key="Shuffle"]');
        const after = await letters();
        assert.equal(after[0], before[0]);
        assert.notDeepEqual(after, before);
        assert.equal(
          await page.locator(".hive-entry").innerText(),
          puzzle.center,
        );
        assert.ok(await page.locator(".hive-found").evaluate((n) => n.open));
        await page.keyboard.press("Backspace");
        await inspect("shuffled-open-list");
        await page.reload();
        await ready();
        assert.equal(await page.locator(".hive-words li").count(), 2);
        await press('[data-key="Enter"]');
        await press(".hive-entry");
        await page.keyboard.type(puzzle.center.toLowerCase().repeat(2));
        await page.keyboard.press("Enter");
        assert.equal(
          await page.locator(".hive-feedback").innerText(),
          "Too short",
        );
        await inspect("rejected");
        await page.locator(".puzzle-assistance summary").click();
        await page
          .getByRole("button", { name: "Show missed words", exact: true })
          .click();
        await page.locator('.hive-words[data-outcome="missed"]').waitFor();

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
