import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { checkPage } from "lintapple";
import { base, collectErrors, tokenRgb } from "./browser-helpers.mjs";

const output = `test-results/wordguess-motion${process.env.WORDGUESS_WEBKIT ? "-webkit" : ""}`;
await fs.mkdir(output, { recursive: true });
const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
const engine = process.env.WORDGUESS_WEBKIT ? webkit : chromium;
const browser = await engine.launch();
const receipts = [],
  reports = [];
const row = (page, n) => page.locator(`.wordguess-row[data-row="${n}"]`);
const idle = (page) =>
  page.locator('.wordguess[data-phase="typing"]').waitFor();
const marks = (page, n) =>
  row(page, n)
    .locator(".wordguess-tile")
    .evaluateAll((tiles) => tiles.map((t) => t.dataset.mark));
const saved = (page) =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("dailyo:wordguess:v1:daily:2026-11-26")),
  );
try {
  for (const width of [390, 1440])
    for (const colorScheme of ["light", "dark"])
      for (const reducedMotion of ["no-preference", "reduce"]) {
        const context = await browser.newContext({
          viewport: { width, height: 844 },
          colorScheme,
          reducedMotion,
          hasTouch: width === 390,
        });
        const page = await context.newPage();
        await context.addInitScript(() =>
          Object.defineProperty(navigator, "webdriver", { get: () => false }),
        );
        page.setDefaultTimeout(10000);
        const errors = collectErrors(page);
        await page.clock.setFixedTime(new Date("2026-11-26T17:00:00Z"));
        await page.goto(`${base}/wordguess/`);
        await idle(page);
        const inspect = async (state) => {
          reports.push({
            width,
            colorScheme,
            reducedMotion,
            state,
            ...(await checkPage(page, policy)),
          });
          if (reducedMotion === "no-preference")
            await page.screenshot({
              path: `${output}/${width}-${colorScheme}-${state}.png`,
              fullPage: true,
            });
        };
        assert.deepEqual(
          await page
            .locator(".wordguess-key-row")
            .evaluateAll((rows) =>
              rows.map((r) => [...r.children].map((k) => k.dataset.key)),
            ),
          [
            [..."QWERTYUIOP"],
            [..."ASDFGHJKL"],
            ["Enter", ..."ZXCVBNM", "Backspace"],
          ],
        );
        const geometry = await page
          .locator(".wordguess-key-row")
          .evaluateAll((rows) =>
            rows.map((r) =>
              [...r.children].map((k) => {
                const b = k.getBoundingClientRect();
                return { x: b.x, y: b.y, width: b.width, height: b.height };
              }),
            ),
          );
        assert.ok(Math.abs(geometry[0][0].width - geometry[1][0].width) < 1);
        assert.ok(geometry[1][0].x > geometry[0][0].x);
        assert.ok(
          Math.abs(geometry[2][0].width / geometry[2][1].width - 1.5) < 0.02,
        );
        // Phones get taller keys; wider screens grow the board instead.
        const keyHeight = width === 390 ? 58 : 50;
        assert.equal(geometry[0][0].height, keyHeight);
        assert.ok(
          geometry[2][0].y + keyHeight <= 844,
          "all three rows fit the opening phone viewport",
        );
        assert.equal(
          await page
            .locator("body")
            .evaluate((n) => getComputedStyle(n).backgroundColor),
          tokenRgb("paper"),
        );
        await inspect("opening");

        await page.keyboard.type("eerie", { delay: 40 });
        // Submit twice in the same event turn; only one guess is committed.
        await page.locator('[data-key="Enter"]').evaluate((n) => {
          n.click();
          n.click();
        });
        if (reducedMotion === "no-preference") {
          await page.locator('.wordguess[data-phase="revealing"]').waitFor();
          await page.waitForFunction(
            () =>
              document.querySelector(".wordguess-tile")?.dataset.mark ===
              "miss",
          );
          assert.equal(
            (await marks(page, 0))[4],
            "typed",
            "later tiles wait their turn",
          );
          assert.equal(
            await page.locator('[data-key="E"]').getAttribute("data-mark"),
            null,
            "keyboard waits for the whole row",
          );
          assert.deepEqual(
            (await saved(page)).state.values,
            ["EERIE"],
            "guess saved before reveal ends",
          );
          await page.keyboard.type("reach");
          await page.keyboard.press("Enter");
          await page.screenshot({
            path: `${output}/${width}-${colorScheme}-mid-flip.png`,
          });
        }
        await idle(page);
        assert.deepEqual(await marks(page, 0), [
          "miss",
          "hit",
          "near",
          "miss",
          "miss",
        ]);
        assert.deepEqual((await saved(page)).state.values, ["EERIE"]);
        assert.equal(
          await page.locator('[data-key="E"]').getAttribute("data-mark"),
          "hit",
        );
        assert.equal(
          await page.locator('[data-key="R"]').getAttribute("data-mark"),
          "near",
        );
        assert.equal(
          await page
            .locator('[data-key="I"]')
            .evaluate((n) => getComputedStyle(n).backgroundColor),
          tokenRgb("letter-absent-surface"),
        );
        assert.equal(
          await page.locator('[data-key="I"]').isEnabled(),
          true,
          "grey keys can still be reused",
        );
        assert.equal((await row(page, 1).innerText()).trim(), "");
        await inspect("results-on-keyboard");

        // Reload settled results without replaying their reveals.
        await page.reload();
        await idle(page);
        assert.deepEqual(await marks(page, 0), [
          "miss",
          "hit",
          "near",
          "miss",
          "miss",
        ]);
        assert.equal(
          await row(page, 0).evaluate(
            (n) => n.getAnimations({ subtree: true }).length,
          ),
          0,
        );
        await page.keyboard.type("reach");
        await page.keyboard.press("Enter");
        if (reducedMotion === "no-preference") {
          await page.locator('.wordguess[data-phase="revealing"]').waitFor();
          assert.equal(
            await page.locator("#puzzle-title").innerText(),
            "Guess the word",
          );
          // Winning marks persist across cancellation of the presentation.
          assert.equal((await saved(page)).state.phase, "solved");
          await page.waitForFunction(() => {
            const tiles = [
              ...document.querySelectorAll(
                '.wordguess-row[data-row="1"] .wordguess-tile',
              ),
            ];
            return (
              tiles.length === 5 &&
              tiles.every((t) => t.dataset.mark === "hit") &&
              tiles.some((t) =>
                t
                  .getAnimations()
                  .some((a) =>
                    a.effect
                      .getKeyframes()
                      .some((f) => String(f.transform).includes("translateY")),
                  ),
              )
            );
          });
          assert.equal(
            await page.locator('[data-key="R"]').getAttribute("data-mark"),
            "hit",
            "keyboard updates before the winning bounce",
          );
        }
        await page
          .locator("#puzzle-title")
          .filter({ hasText: /^Solved$/ })
          .waitFor();
        assert.deepEqual(await marks(page, 1), Array(5).fill("hit"));
        assert.equal(
          await page
            .locator("#puzzle-title")
            .evaluate((n) => n === document.activeElement),
          true,
        );
        await inspect("solved");
        assert.deepEqual(errors, []);
        receipts.push({
          width,
          colorScheme,
          reducedMotion,
          keyboardRows: [10, 9, 9],
          geometry,
          checks: [
            "sequential reveal",
            "keyboard after reveal",
            "duplicate submit",
            "input during reveal",
            "repeat letter priority",
            "grey keys reusable",
            "reload",
            "solved after celebration",
          ],
        });
        await context.close();
      }

  // A mode switch interrupts a reveal; its late completion cannot paint Practice.
  const page = await browser.newPage();
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "webdriver", { get: () => false }),
  );
  await page.clock.setFixedTime(new Date("2026-11-26T17:00:00Z"));
  await page.goto(`${base}/wordguess/`);
  await idle(page);
  await page.keyboard.type("reach");
  await page.keyboard.press("Enter");
  await page.locator('.wordguess[data-phase="revealing"]').waitFor();
  await page.locator("#practice").click();
  await idle(page);
  await page.keyboard.type("cat");
  await page.locator("#daily").click();
  await page
    .locator("#puzzle-title")
    .filter({ hasText: /^Solved$/ })
    .waitFor();
  await page.locator("#practice").click();
  assert.equal((await row(page, 0).innerText()).replace(/\s/g, ""), "CAT");
  await page.close();

  // Edits and mode switches invalidate a pending list check, including failure.
  const delayed = await browser.newPage();
  await delayed.clock.setFixedTime(new Date("2026-11-26T17:00:00Z"));
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await delayed.route("**/games/data/wordguess-guesses.json", async (route) => {
    await gate;
    await route.abort();
  });
  await delayed.goto(`${base}/wordguess/`, { waitUntil: "domcontentloaded" });
  await idle(delayed);
  await delayed.keyboard.type("crane");
  await delayed.keyboard.press("Enter");
  await delayed.locator('.wordguess[data-phase="checking"]').waitFor();
  await delayed.keyboard.press("Backspace");
  await idle(delayed);
  assert.equal((await row(delayed, 0).innerText()).replace(/\s/g, ""), "CRAN");
  await delayed.keyboard.type("e");
  await delayed.keyboard.press("Enter");
  await delayed.locator('.wordguess[data-phase="checking"]').waitFor();
  await delayed.locator("#practice").click();
  await delayed.keyboard.type("cat");
  release();
  await delayed.waitForLoadState("networkidle");
  assert.equal((await row(delayed, 0).innerText()).replace(/\s/g, ""), "CAT");
  assert.equal(await delayed.locator(".puzzle-feedback").innerText(), "");
  await delayed.close();

  // The ten-key row fits a small phone; touch input retains every key.
  const small = await browser.newPage({
    viewport: { width: 320, height: 844 },
    hasTouch: true,
  });
  await small.goto(`${base}/wordguess/`);
  await idle(small);
  const bounds = await small
    .locator(".wordguess-key")
    .evaluateAll((keys) => keys.map((k) => k.getBoundingClientRect().toJSON()));
  assert.ok(bounds.every((b) => b.width >= 24 && b.x >= 0 && b.right <= 320));
  for (const letter of "QWERT")
    await small.locator(`[data-key="${letter}"]`).tap();
  assert.equal((await row(small, 0).innerText()).replace(/\s/g, ""), "QWERT");
  await small.screenshot({ path: `${output}/320-touch.png`, fullPage: true });
  await small.close();

  // The embedded Daily game keeps its dark palette and completes after the reveal.
  const daily = await browser.newPage({
    viewport: { width: 390, height: 844 },
    colorScheme: "light",
  });
  await daily.addInitScript(() =>
    Object.defineProperty(navigator, "webdriver", { get: () => false }),
  );
  await daily.clock.setFixedTime(new Date("2026-11-26T17:00:00Z"));
  await daily.goto(`${base}/daily/`);
  const embedded = daily.frameLocator('iframe[title="wordguess"]');
  await embedded.locator(".wordguess-key").first().waitFor();
  const q = await embedded.locator('[data-key="Q"]').boundingBox();
  assert.ok(q.x >= 0 && q.x + q.width <= 390);
  for (const letter of "REACH")
    await embedded.locator(`[data-key="${letter}"]`).click();
  await embedded.locator('[data-key="Enter"]').click();
  await embedded.locator('.wordguess[data-phase="revealing"]').waitFor();
  await embedded
    .locator("#puzzle-title")
    .filter({ hasText: /^Solved$/ })
    .waitFor();
  await daily.screenshot({
    path: `${output}/daily-solved.png`,
    fullPage: true,
  });
  await daily.close();
} finally {
  await browser.close();
  await fs.writeFile(
    `${output}/receipt${process.env.WORDGUESS_WEBKIT ? "-webkit" : ""}.json`,
    JSON.stringify(
      { base, command: "node tests/wordguess-motion.mjs", receipts, reports },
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
  `${receipts.length} Word guess motion/keyboard journeys and UI policy passed.`,
);
