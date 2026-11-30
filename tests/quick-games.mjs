import { ciWidths, ciGames } from "./ci-parts.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import { base, collectErrors } from "./browser-helpers.mjs";
import { rushSeed } from "./rush-helpers.mjs";
import { anagramPuzzle, numberPuzzle } from "../dist/games/quick-puzzles.js";

const out = "test-results/quick-games";
await fs.mkdir(out, { recursive: true });
const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
const browser = await chromium.launch();
const reports = [];
try {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 1000 },
  ].filter((v) => ciWidths([390, 1440]).includes(v.width)))
    for (const colorScheme of ["light", "dark"]) {
      for (const game of ciGames(["anagram", "numbertarget"])) {
        const context = await browser.newContext({
          viewport,
          colorScheme,
          hasTouch: viewport.width < 700,
        });
        const page = await context.newPage();
        page.setDefaultTimeout(10000);
        const errors = collectErrors(page);
        const now = new Date("2030-03-11T17:00:00Z");
        await page.clock.install({ time: now });
        await page.goto(`${base}/rush/${game}/`);
        const frame = page.frameLocator(`iframe[title="${game}"]`);
        const status = page.locator("#rush-status");
        await frame.locator(".quick-play").waitFor();
        assert.equal(
          await page.locator('.site-more a[href="/rush/chessrot/"]').count(),
          1,
        );
        const inspect = async (state) => {
          console.log(viewport.width, colorScheme, game, state);
          assert.equal(
            await frame
              .locator("body")
              .evaluate((n) => getComputedStyle(n).colorScheme),
            "dark",
          );
          const r = await checkPage(page, policy);
          reports.push({ viewport, colorScheme, game, state, ...r });
          assert.deepEqual(
            r.findings.filter((f) => f.status !== "unresolved"),
            [],
            JSON.stringify(r.findings),
          );
          assert.ok(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          );
          await page.screenshot({
            path: `${out}/${viewport.width}-${colorScheme}-${game}-${state}.png`,
            fullPage: true,
          });
        };
        await inspect("opening");
        await page
          .getByRole("button", { name: "How to play", exact: true })
          .click();
        await frame.getByRole("dialog").waitFor();
        await inspect("help");
        await page.keyboard.press("Escape");
        await frame.getByRole("dialog").waitFor({ state: "hidden" });
        await page.locator("#rush-help:focus").waitFor();
        const resume = page.getByRole("button", {
          name: "Resume",
          exact: true,
        });
        if (await resume.isVisible()) await resume.click();
        const seed = await rushSeed(page, game);
        if (game === "anagram") {
          const p = anagramPuzzle(seed, 0),
            word = p.answers[0];
          await frame.locator("#quick-title").focus();
          await page.keyboard.type(word.slice(0, 2));
          assert.equal(
            await frame.locator(".quick-slot:not(:empty)").count(),
            2,
            "Both typed letters are present before saving",
          );
          await inspect("draft");
          await page.reload();
          await frame.locator(".quick-play").waitFor();
          assert.equal(
            await frame
              .locator(".quick-answer .quick-slot:not(:empty)")
              .count(),
            2,
          );
          await frame
            .getByRole("button", { name: "Clear", exact: true })
            .click();
          if (viewport.width >= 700) {
            await frame.locator("#quick-title").focus();
            await page.keyboard.type(word);
            await page.keyboard.press("Enter");
          } else {
            const letters = await frame
              .locator(".quick-rack [data-tile]")
              .allTextContents();
            const remaining = letters.map((_, i) => i);
            for (const char of word) {
              const at = remaining.findIndex((i) => letters[i] === char);
              const [i] = remaining.splice(at, 1);
              await frame.locator(`[data-tile="${i}"]`).click();
            }
            await frame
              .getByRole("button", { name: "Enter", exact: true })
              .click();
          }
        } else {
          const p = numberPuzzle(seed, 0);
          const [a, op, b] = p.solution[0];
          const activate = (locator) =>
            viewport.width < 700 ? locator.click() : locator.press("Enter");
          const choose = (id) => activate(frame.locator(`[data-term="${id}"]`));
          const operate = (operator) =>
            activate(
              frame.getByRole("button", {
                name: {
                  "+": "Add",
                  "-": "Subtract",
                  "*": "Multiply",
                  "/": "Divide",
                }[operator],
                exact: true,
              }),
            );
          await choose(a);
          await operate(op);
          await choose(b);
          await inspect("combined");
          await page.reload();
          await frame.locator(".quick-play").waitFor();
          assert.equal(await frame.locator("[data-term]").count(), 3);
          await frame
            .getByRole("button", { name: "Undo", exact: true })
            .click();
          assert.equal(await frame.locator("[data-term]").count(), 4);
          for (const [x, operator, y] of p.solution) {
            await choose(x);
            await operate(operator);
            await choose(y);
          }
        }
        await status.filter({ hasText: "Correct" }).waitFor();
        await page
          .getByRole("button", { name: "Keep answer", exact: true })
          .click();
        await inspect("correct");
        await page.clock.pauseAt(
          await page.evaluate(() => Date.now() + 60_000),
        );
        await page.getByRole("button", { name: "Next", exact: true }).click();
        await status.filter({ hasText: "Round 2" }).waitFor();
        await frame.locator(".quick-play").waitFor();
        await page.clock.runFor(game === "anagram" ? 16_100 : 25_100);
        await status.filter({ hasText: "Time’s up" }).waitFor();
        await frame
          .locator(".round-verdict")
          .filter({ hasText: "Time’s up" })
          .waitFor();
        await page
          .getByRole("button", { name: "Keep answer", exact: true })
          .click();
        await page.clock.resume();
        await inspect("timeout");
        assert.deepEqual(errors, []);
        await context.close();
      }
    }
} finally {
  await browser.close();
  await fs.writeFile(
    `${out}/receipts${process.argv.slice(2).join("")}.json`,
    JSON.stringify({ base, reports }, null, 2),
  );
}
console.log(
  "Quick Rush games: keyboard/touch, arithmetic, saved drafts, undo, correct results, timeouts, Help, mobile/desktop and both system preferences passed.",
);
