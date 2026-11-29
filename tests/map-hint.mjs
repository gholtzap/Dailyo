import assert from "node:assert/strict";
import fs from "node:fs";
import { createRouter } from "../dist/router.js";
import { chromium } from "playwright";
import { base } from "./browser-helpers.mjs";
const read = (name) =>
  JSON.parse(
    fs.readFileSync(new URL(`../dist/data/${name}.json`, import.meta.url)),
  );
const challenge = read("challenges")[0];
const best = createRouter(read("network")).best(challenge.from, challenge.to);
const browser = await chromium.launch();
try {
  if (!read("network").metadata.mapName) {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      await page.route("**/data/challenges.json", (r) =>
        r.fulfill({ json: [challenge] }),
      );
      await page.goto(new URL("/trainrot/", base).href);
      await page.locator("#reveal").waitFor();
      assert.equal(await page.locator(".map-hint").count(), 0);
      assert.match(
        await page.locator("#city-map").getAttribute("aria-label"),
        /Subway lines are hidden/,
      );
      for (const { route } of best.legs)
        await page.locator(`[data-route="${route}"]`).click();
      await page.locator("#reveal").click();
      await page.locator("#copy-results").waitFor();
      assert.equal(
        await page.locator(".result-score").textContent(),
        "100 points",
      );
      assert.ok(await page.locator(".route-path").count());
      await page.close();
      console.log(
        `${width}px: NYC hides map hints and reveals routes only after solving`,
      );
    }
  } else {
    for (const width of [390, 1440])
      for (const reveal of [false, true]) {
        const page = await browser.newPage({
          viewport: { width, height: 844 },
          reducedMotion: "reduce",
        });
        await page.route("**/data/challenges.json", (r) =>
          r.fulfill({ json: [challenge] }),
        );
        await page.goto(new URL("/trainrot/", base).href);
        await page.locator(".map-hint summary").waitFor();
        await page.locator(".map-hint summary").click();
        assert.match(
          await page.locator(".map-hint").innerText(),
          /makes this journey unscored/,
        );
        if (reveal) {
          await page.locator("#hint").click();
          assert.match(
            await page.locator("#city-map").getAttribute("aria-label"),
            /Subway lines are shown/,
          );
          assert.equal(await page.locator(".map-hint").count(), 0);
        } else {
          await page.locator(".map-hint summary").click();
          assert.equal(
            await page.locator(".map-hint").getAttribute("open"),
            null,
          );
          assert.match(
            await page.locator("#city-map").getAttribute("aria-label"),
            /Subway lines are hidden/,
          );
        }
        for (const { route } of best.legs)
          await page.locator(`[data-route="${route}"]`).click();
        await page.locator("#reveal").click();
        await page.locator("#copy-results").waitFor();
        assert.equal(
          await page.locator(".result-score").textContent(),
          reveal ? "Completed with map" : "100 points",
        );
        await page.reload();
        await page.locator("#copy-results").waitFor();
        assert.equal(
          await page.locator(".result-score").textContent(),
          reveal ? "Completed with map" : "100 points",
        );
        await page.close();
        console.log(
          `${width}px: ${reveal ? "revealed map is unscored" : "dismissed hint keeps score"} after reload`,
        );
      }
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      await page.goto(new URL("/trainrot/?practice=1", base).href);
      const map = page.locator("#city-map");
      const layer = map.locator(':scope > g[aria-hidden="true"]').first();
      const revealHint = async () => {
        await page.locator(".map-hint summary").click();
        await page.locator("#hint").click();
        await layer.waitFor({ state: "visible" });
      };
      await revealHint();
      const path = await layer.locator("path").first().elementHandle();
      await page.locator("#skip").click();
      assert.equal(await layer.isVisible(), false);
      assert.match(
        await map.getAttribute("aria-label"),
        /Subway lines are hidden/,
      );
      await revealHint();
      assert.equal(
        await layer
          .locator("path")
          .first()
          .evaluate((current, first) => current === first, path),
        true,
      );
      await page.close();
      console.log(
        `${width}px: hint paths stay hidden between practice journeys and are reused`,
      );
    }
  }
} finally {
  await browser.close();
}
