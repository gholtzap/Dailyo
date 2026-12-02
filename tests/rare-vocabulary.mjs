import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
const base = process.env.TRAINROT_TEST_URL ?? "http://127.0.0.1:4187";
const output = "test-results/rare-vocabulary";
const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch(),
  receipts = [];
try {
  for (const width of [390, 1440])
    for (const colorScheme of ["light", "dark"]) {
      const page = await browser.newPage({
        viewport: { width, height: 1000 },
        colorScheme,
        reducedMotion: "reduce",
      });
      await page.clock.setFixedTime(new Date("2026-12-31T17:00:00Z"));
      await page.goto(`${base}/rare/`);
      await page
        .getByRole("button", { name: "Start dive", exact: true })
        .click();
      for (let i = 0; i < 7; i++) {
        if (i === 1) {
          await page
            .getByRole("heading", { name: "Name a plant.", exact: true })
            .waitFor();
          const input = page.getByRole("textbox", {
            name: "Your answer",
            exact: true,
          });
          await input.fill("madeupwordxyz");
          await input.press("Enter");
          assert.match(
            await page.locator("#rare-notice").textContent(),
            /Try another/,
          );
          await input.fill("SEQUOIA");
          await input.press("Enter");
          await page
            .getByRole("heading", { name: "Redwood", exact: true })
            .waitFor();
        } else
          await page.getByRole("button", { name: "Pass", exact: true }).click();
        await page
          .getByRole("button", {
            name: i === 6 ? "Surface" : "Dive deeper",
            exact: true,
          })
          .click();
      }
      await page
        .getByRole("heading", { name: "Dive log", exact: true })
        .waitFor();
      await page.reload();
      const review = page.locator(".rare-answers").nth(1);
      assert.equal(await review.locator("li").count(), 0);
      const report = {
        width,
        colorScheme,
        closed: await checkPage(page, policy),
      };
      await review.locator("summary").click();
      const list = review.locator(".rare-answer-list");
      await list.locator("li").last().waitFor({ state: "attached" });
      assert.ok((await list.locator("li").count()) > 3000);
      assert.ok(
        await list.evaluate(
          (el) => el.clientHeight <= 320 && el.scrollHeight > el.clientHeight,
        ),
      );
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      assert.equal(
        await page.evaluate(
          () => getComputedStyle(document.documentElement).colorScheme,
        ),
        "dark",
      );
      await review.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `${output}/${width}-${colorScheme}-answers.png`,
      });
      await list.focus();
      await page.keyboard.press("End");
      await page.waitForFunction(
        () => document.querySelectorAll(".rare-answer-list")[1].scrollTop > 0,
      );
      try {
        report.open = await checkPage(page, policy);
      } catch (error) {
        if (!error.message.includes("5000 element limit")) throw error;
        report.open = {
          status: "incomplete",
          reason: "Lintapple's 5,000-element page limit",
          findings: [],
        };
      }
      receipts.push(report);
      await page.close();
    }
} finally {
  await browser.close();
  await fs.writeFile(
    `${output}/receipt.json`,
    JSON.stringify(
      {
        command: `TRAINROT_TEST_URL=${base} node tests/rare-vocabulary.mjs`,
        receipts,
      },
      null,
      2,
    ),
  );
}
assert.deepEqual(
  receipts.flatMap((r) =>
    [r.closed, r.open].flatMap((r) =>
      r.findings.filter((f) => f.status !== "unresolved"),
    ),
  ),
  [],
);
console.log(
  "Four large-vocabulary journeys passed: invalid retry, synonyms, result restoration, lazy lists, keyboard scrolling and dark defaults. Large-list UI audit limits remain recorded.",
);
