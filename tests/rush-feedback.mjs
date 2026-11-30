import { setPrice } from "./input-helpers.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import { base, collectErrors } from "./browser-helpers.mjs";
const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
const prices = JSON.parse(
  await fs.readFile("dist/games/data/pricerot.json", "utf8"),
)
  .slice(0, 5)
  .map((row) => ({ ...row, cents: 1000 }));
const browser = await chromium.launch(),
  reports = [];
await fs.mkdir("test-results/rush-improvements", { recursive: true });
try {
  for (const width of [390, 1440])
    for (const [game, guess, correct] of [
      ["pricerot", 12, true],
      ["pricerot", 13.1, false],
    ]) {
      const page = await browser.newPage({
        viewport: { width, height: 1000 },
        colorScheme: "dark",
      });
      const errors = collectErrors(page);
      if (game === "pricerot")
        await page.route("**/games/data/pricerot.json", (route) =>
          route.fulfill({ json: prices }),
        );
      const time = new Date("2026-11-21T17:00:00Z");
      await page.clock.install({ time });
      await page.clock.pauseAt(new Date(+time + 1000));
      await page.goto(`${base}/rush/${game}/`);
      await page
        .locator("#rush-status")
        .filter({ hasText: "Round 1" })
        .waitFor();
      const child = () => page.frameLocator(`iframe[title="${game}"]`);
      if (game === "pricerot") {
        await setPrice(child(), guess);
        await child().getByRole("button", { name: "Lock in" }).click();
      }
      await page
        .locator("#rush-status")
        .filter({ hasText: correct ? "Correct" : "Missed" })
        .waitFor();
      await page
        .getByRole("button", { name: "Keep answer", exact: true })
        .click();
      if (game === "pricerot") {
        // 31% high is past the 30% "Just over" band, so it reads as a clear miss.
        assert.equal(
          await child().locator("#visual-feedback").textContent(),
          correct ? "Correct" : "Too high",
        );
        assert.equal(
          await child().locator(".round-verdict-detail").textContent(),
          correct ? "$2.00 over" : "$3.10 over",
        );
        assert.equal(
          await child().locator(".price-actual").textContent(),
          "$10.00",
        );
        assert.equal(
          await child().locator(".price-error").textContent(),
          `${correct ? "20" : "31"}% high`,
        );
        assert.doesNotMatch(
          await child().locator(".visual-reveal").innerText(),
          /\/ 100 points/,
        );
        // The green band is the graded range: the guess pin lands inside it
        // exactly when Rush counts the guess, including at the 20% boundary.
        const zone = await child().locator(".price-ruler-zone").boundingBox();
        const pin = await child().locator(".price-ruler-pin").boundingBox();
        const tag = await child().locator(".price-ruler-tag").boundingBox();
        assert.ok(
          Math.abs(tag.x - (zone.x + zone.width / 2)) < 1,
          "The real price sits at the middle of the band",
        );
        assert.equal(
          pin.x >= zone.x - 1 && pin.x <= zone.x + zone.width + 1,
          correct,
          JSON.stringify({ zone, pin }),
        );
        assert.equal(
          await child().locator(".price-ruler-tag-face").textContent(),
          "$10.00",
        );
      }
      await page.clock.resume();
      reports.push({
        width,
        game,
        guess,
        correct,
        ...(await checkPage(page, policy)),
      });
      await page.screenshot({
        path: `test-results/rush-improvements/feedback-${game}-${correct}-${width}.png`,
      });
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
      if (correct) {
        await page.getByRole("button", { name: "Next", exact: true }).click();
        await page
          .locator("#rush-status")
          .filter({ hasText: "Round 2" })
          .waitFor();
        if (game === "pricerot") await setPrice(child(), 10);
        await page.clock.runFor(game === "pricerot" ? 17999 : 19999);
        // Model a correct answer message crossing the host deadline before its next ticker.
        await page.evaluate(() => {
          const now = performance.now.bind(performance);
          Object.defineProperty(performance, "now", {
            value: () => now() + 1000,
          });
        });
        await child()
          .getByRole("button", {
            name: game === "pricerot" ? "Lock in" : "Check angle",
            exact: true,
          })
          .click();
        await page
          .locator("#rush-status")
          .filter({ hasText: "Time’s up" })
          .waitFor();
        await child()
          .locator("#visual-feedback")
          .filter({ hasText: "Time’s up" })
          .waitFor();
        await page
          .getByRole("button", { name: "See recap", exact: true })
          .click();
        assert.match(
          await page.locator("#rush-score").innerText(),
          /^1 correct/,
          "A correct but late answer never earns credit",
        );
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
  // With motion on, a correct answer holds for its pop, then the answered
  // round swipes away while the next one is dealt in; one round remains.
  {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      colorScheme: "dark",
    });
    const errors = collectErrors(page);
    await page.addInitScript(() =>
      Object.defineProperty(Navigator.prototype, "webdriver", {
        get: () => false,
      }),
    );
    await page.route("**/games/data/pricerot.json", (route) =>
      route.fulfill({ json: prices }),
    );
    await page.goto(`${base}/rush/pricerot/`);
    const child = page.frameLocator('iframe[title="pricerot"]');
    await setPrice(child, 10);
    await child.getByRole("button", { name: "Lock in" }).click();
    const leaving = page.locator("#feed-game iframe.feed-leaving");
    await leaving.waitFor({ state: "attached" });
    assert.equal(await leaving.getAttribute("title"), null);
    assert.equal(await leaving.evaluate((node) => node.inert), true);
    await leaving.waitFor({ state: "detached" });
    await page.locator("#rush-status").filter({ hasText: "Round 2" }).waitFor();
    assert.equal(await page.locator("#feed-game iframe[title]").count(), 1);
    assert.equal(
      await page
        .locator("#feed-game iframe:not([hidden]):not(.feed-loading)")
        .count(),
      1,
    );
    assert.equal(
      await page.locator("#feed-game iframe[hidden]").count(),
      1,
      "The answered round is kept hidden for review",
    );
    assert.deepEqual(errors, []);
    await page.close();
  }
  // With motion on, the tag slides from the guess to the real price and every
  // effect ends on the same settled reveal that reduced motion shows at once.
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    colorScheme: "dark",
  });
  const errors = collectErrors(page);
  await page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, "webdriver", {
      get: () => false,
    }),
  );
  await page.route("**/games/data/pricerot.json", (route) =>
    route.fulfill({ json: prices }),
  );
  await page.goto(`${base}/rush/pricerot/`);
  const child = page.frameLocator('iframe[title="pricerot"]');
  await setPrice(child, 13.1);
  await child.getByRole("button", { name: "Lock in" }).click();
  const frame = await (
    await page.locator('iframe[title="pricerot"]').elementHandle()
  ).contentFrame();
  assert.equal(
    await frame.evaluate(() =>
      document.documentElement.hasAttribute("data-quiet-motion"),
    ),
    false,
  );
  const settled = () =>
    frame.evaluate(() => {
      const box = (selector) => {
        const { x, y, width, height } = document
          .querySelector(selector)
          .getBoundingClientRect();
        return [x, y, width, height].map(Math.round);
      };
      return {
        tag: box(".price-ruler-tag"),
        pin: box(".price-ruler-pin-face"),
        verdict: box(".round-verdict"),
      };
    });
  const moving = await frame.evaluate(() => document.getAnimations().length);
  assert.ok(moving > 0, "A fresh guess plays the reveal");
  await frame.waitForFunction(() => document.getAnimations().length === 0);
  assert.equal(
    await child.locator(".price-ruler-tag-face").textContent(),
    "$10.00",
  );
  const after = await settled();
  await page.evaluate(() => {
    const frame = document.querySelector('iframe[title="pricerot"]');
    frame.contentDocument.documentElement.dataset.quietMotion = "";
  });
  assert.deepEqual(after, await settled());
  assert.deepEqual(errors, []);
  await page.close();
} finally {
  await browser.close();
  await fs.writeFile(
    "test-results/rush-improvements/feedback.json",
    JSON.stringify(reports, null, 2),
  );
}
assert.deepEqual(
  reports.flatMap((r) => r.findings),
  [],
);
console.log(
  "Rush feedback: price boundary, 31% miss, price line, reveal motion, timeout and UI policy at 390px and 1440px",
);
