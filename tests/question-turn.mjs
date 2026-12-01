import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { ciWidths } from "./ci-parts.mjs";
import { base, collectErrors } from "./browser-helpers.mjs";
const out = "test-results/question-turn";
await fs.mkdir(out, { recursive: true });
// Chrome has no Linux ARM distribution. The x64 API job retains the Chrome
// motion cases; ARM also exercises them with the pinned Chromium engine.
const browser = await chromium.launch(
  process.platform === "linux" && process.arch === "arm64"
    ? {}
    : { channel: "chrome" },
);
const receipts = [];
const widths = ciWidths([390, 1440]);
try {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 1000 },
  ].filter(({ width }) => widths.includes(width)))
    for (const reducedMotion of ["no-preference", "reduce"]) {
      const context = await browser.newContext({
        viewport,
        reducedMotion,
        colorScheme: "dark",
      });
      // This is a motion test: exercise the same rendered transitions as a person.
      await context.addInitScript(() =>
        Object.defineProperty(navigator, "webdriver", { get: () => false }),
      );
      for (const game of ["flags", "skylinerot", "chessrot"]) {
        const page = await context.newPage();
        page.setDefaultTimeout(10000);
        const errors = collectErrors(page);
        await page.clock.setFixedTime(new Date("2026-11-30T17:00:00Z"));
        await page.goto(`${base}/${game}/`);
        if (game === "flags") await page.locator(".choice").first().click();
        else
          await page
            .getByRole("button", { name: "Show answer", exact: true })
            .click();
        const next = page.getByRole("button", { name: "Next", exact: true });
        await next.waitFor();
        await page.screenshot({
          path: `${out}/${viewport.width}-${reducedMotion}-${game}-before.png`,
        });
        // Two activations before the transition redraws must consume one answer.
        await next.evaluate((n) => {
          n.click();
          n.click();
        });
        // Daily Flags takes its storage lock before starting the transition.
        // Wait for the new question so an absent marker cannot pass too early.
        if (game === "flags")
          await page.locator(".daily-progress .current").waitFor();
        await page.waitForFunction(
          () => !document.documentElement.hasAttribute("data-turning"),
        );
        if (game === "flags")
          assert.equal(
            await page.locator(".daily-progress .current").count(),
            1,
          );
        const progress =
          game === "flags"
            ? await page
                .locator(".daily-progress .current")
                .getAttribute("aria-label")
            : await page.locator(".game-progress").textContent();
        if (game === "flags") assert.equal(progress, "Question 2: current");
        else assert.match(progress, /2 of (4|5)/, `${game}: ${progress}`);
        await page.screenshot({
          path: `${out}/${viewport.width}-${reducedMotion}-${game}-after.png`,
        });
        assert.deepEqual(errors, []);
        receipts.push({ viewport, reducedMotion, game, progress, errors });
        await page.close();
      }
      await context.close();
    }
} finally {
  await browser.close();
  await fs.writeFile(
    `${out}/receipts${widths.length === 1 ? `-${widths[0]}` : ""}.json`,
    JSON.stringify(receipts, null, 2),
  );
}
console.log(
  "Question turns: rapid activation advances one question, with normal/reduced motion on mobile/desktop.",
);
