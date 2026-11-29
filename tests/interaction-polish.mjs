import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import { prepareVisual, visualSet } from "../dist/games/visual-puzzles.js";
import { base } from "./browser-helpers.mjs";
const policy = JSON.parse(
  await fs.readFile(new URL("../ui-policy.json", import.meta.url)),
);
const browser = await chromium.launch(),
  reports = [],
  lint = process.argv.includes("--ui");
await fs.mkdir("test-results/interaction-polish", { recursive: true });
try {
  for (const viewport of policy.viewports) {
    const page = await browser.newPage({ viewport, colorScheme: "dark" }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.clock.setFixedTime(new Date("2026-11-20T16:00:00Z"));
    const inspect = async (name) => {
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await page.screenshot({
        path: `test-results/interaction-polish/${viewport.width}-${name}.png`,
      });
      if (lint)
        reports.push({ viewport, name, ...(await checkPage(page, policy)) });
    };
    await page.goto(`${base}/orderrot/`);
    await page.locator(".visual-order").waitFor();
    const data = prepareVisual(
      "orderrot",
      await (await page.request.get(`${base}/games/data/orderrot.json`)).json(),
    );
    const q = visualSet("orderrot", data, "2026-11-20")[0],
      reverse = [...q.tiles].sort((a, b) => b.value - a.value);
    for (const [position, tile] of reverse.entries())
      while (
        (await page
          .locator(".visual-order li")
          .nth(position)
          .locator("span")
          .innerText()) !== tile.name
      )
        await page
          .getByRole("button", { name: `Move ${tile.name} up`, exact: true })
          .click();
    const submitted = await page
      .locator(".visual-order li > span")
      .allTextContents();
    await page
      .getByRole("button", { name: "Check order", exact: true })
      .click();
    const correct = page.getByRole("list", {
      name: "Correct order",
      exact: true,
    });
    await correct.waitFor({ timeout: 3000 });
    // The cards come back in the right order, each saying where it was put.
    const sorted = [...reverse].reverse();
    assert.deepEqual(
      await correct.locator(".order-reveal-name").allTextContents(),
      sorted.map((t) => t.name),
    );
    const ordinal = (n) => `${n}${["th", "st", "nd", "rd"][n] ?? "th"}`;
    assert.deepEqual(
      await correct.locator(".order-reveal-chip").allTextContents(),
      sorted.map((t) => `Was ${ordinal(submitted.indexOf(t.name) + 1)}`),
    );
    assert.match(
      await page.locator("#visual-feedback").innerText(),
      /^0 \/ 100/,
      "Scoring is unchanged",
    );
    assert.equal(
      await page.locator(".round-verdict-detail").innerText(),
      `0 of ${sorted.length} in place`,
    );
    const bars = await correct
      .locator(".order-reveal-fill")
      .evaluateAll((fills) =>
        fills.map((f) => f.getBoundingClientRect().width),
      );
    assert.ok(
      bars.every((width, i) => !i || width > bars[i - 1]),
      `Bars grow with the value: ${bars}`,
    );
    await inspect("order-comparison");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.locator(".visual-order").waitFor();

    // With motion on, the cards reshuffle and settle exactly where they rest.
    const moving = await browser.newPage({ viewport });
    await moving.addInitScript(() =>
      Object.defineProperty(Navigator.prototype, "webdriver", {
        get: () => false,
      }),
    );
    await moving.goto(`${base}/orderrot/`);
    await moving
      .getByRole("button", { name: "Check order", exact: true })
      .click();
    await moving.locator(".order-reveal").waitFor();
    assert.ok(await moving.evaluate(() => document.getAnimations().length > 0));
    await moving.waitForFunction(() => document.getAnimations().length === 0);
    const rest = () =>
      moving
        .locator(".order-reveal-card, .round-verdict")
        .evaluateAll((nodes) =>
          nodes.map((n) => {
            const { x, y, width, height } = n.getBoundingClientRect();
            return [x, y, width, height].map(Math.round);
          }),
        );
    const settled = await rest();
    await moving.evaluate(
      () => (document.documentElement.dataset.quietMotion = ""),
    );
    assert.deepEqual(settled, await rest());
    await moving.close();

    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      `${viewport.width}px: reshuffled cards, placement chips, value bars, unchanged scoring, settled motion and consistent Next`,
    );
  }
} finally {
  await browser.close();
  await fs.writeFile(
    "test-results/interaction-polish/ui.json",
    JSON.stringify(reports, null, 2),
  );
}
if (reports.some((r) => r.findings.length)) process.exitCode = 1;
