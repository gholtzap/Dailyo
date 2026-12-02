import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { base, useLineup } from "./browser-helpers.mjs";
const engine = process.argv.includes("--webkit") ? webkit : chromium;
const browser = await engine.launch();
await fs.mkdir("test-results/subway-layout", { recursive: true });
async function cameraFits(page) {
  await page.waitForFunction(
    () => {
      const svg = document
        .querySelector('iframe[title="trainrot"]')
        ?.contentDocument.querySelector("#city-map");
      if (!svg) return false;
      const [, , width, height] = svg
        .getAttribute("viewBox")
        .split(" ")
        .map(Number);
      const rect = svg.getBoundingClientRect();
      return Math.abs(width / height - rect.width / rect.height) < 0.01;
    },
    undefined,
    { timeout: 3000 },
  );
}
try {
  for (const viewport of [
    { width: 390, height: 568 },
    { width: 1280, height: 800 },
    { width: 1366, height: 768 },
    { width: 1440, height: 900 },
    { width: 1440, height: 568 },
  ]) {
    const { width, height } = viewport;
    const page = await browser.newPage({
      viewport,
      reducedMotion: "reduce",
    });
    await page.clock.setFixedTime(new Date("2026-11-26T17:00:00Z"));
    await page.goto(`${base}/rush/trainrot/`);
    const frame = page.frameLocator('iframe[title="trainrot"]');
    await frame.locator("[data-route]").first().waitFor();
    await page.waitForFunction(() => {
      const f = document.querySelector('iframe[title="trainrot"]');
      return (
        f?.contentDocument?.documentElement.scrollHeight <= f.clientHeight + 2
      );
    });
    assert.ok(
      await page.evaluate(() => {
        const f = document.querySelector('iframe[title="trainrot"]');
        return (
          f.contentDocument.documentElement.scrollHeight <= f.clientHeight + 2
        );
      }),
      "Complete map and planner belong to the outer page",
    );
    const board = await page.locator(".feed-body").boundingBox();
    const header = await page.locator(".feed-actions").boundingBox();
    assert.ok(board.width <= header.width, "Map stays within the host board");
    const map = frame.locator("#city-map");
    await cameraFits(page);
    if (width >= 1280) {
      const mapBox = await map.boundingBox();
      const planner = await frame.locator(".planner").boundingBox();
      assert.ok(board.width >= width - 50, "Subway uses the laptop width");
      assert.ok(mapBox.height >= 480, "Laptop maps use the available height");
      assert.ok(
        Math.abs(mapBox.y - planner.y) < 2,
        "Controls sit beside the map",
      );
      assert.ok(mapBox.x + mapBox.width <= planner.x + 2);
      if (height >= 768) {
        const submit = await frame.locator("#reveal").boundingBox();
        assert.ok(
          submit.y + submit.height <= height,
          "Check route fits on a laptop",
        );
      }
    }
    if (width === 1440 && height === 900) {
      await map.press("+");
      const zoomed = await map.getAttribute("viewBox");
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.waitForFunction(
        () =>
          document.querySelector('iframe[title="trainrot"]')?.clientWidth ===
          1318,
      );
      // Let the resized surface paint before the player's next keyboard action.
      await map.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      assert.equal(
        await map.getAttribute("viewBox"),
        zoomed,
        "Resizing preserves the player's zoom",
      );
      await map.press("Home");
      await cameraFits(page);
      await page.setViewportSize(viewport);
      await cameraFits(page);
    }
    await frame.locator("[data-route]").first().click();
    await frame.locator("#reveal").scrollIntoViewIfNeeded();
    assert.equal(await frame.locator("body").evaluate(() => scrollY), 0);
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({
      path: `test-results/subway-layout/${engine.name()}-${width}-${height}.png`,
      fullPage: true,
    });
    await frame.locator("#reveal").click();
    await page
      .locator("#rush-status")
      .filter({ hasText: /Correct|Missed/ })
      .waitFor();
    await page.close();
  }
  for (const route of ["/trainrot/", "/daily/"]) {
    for (const colorScheme of ["light", "dark"]) {
      const page = await browser.newPage({
        viewport: { width: 1366, height: 768 },
        colorScheme,
        reducedMotion: "reduce",
      });
      await useLineup(page, ["train"]);
      await page.clock.setFixedTime(new Date("2026-12-02T17:00:00Z"));
      await page.goto(`${base}${route}`);
      const game =
        route === "/daily/"
          ? page.frameLocator('iframe[title="trainrot"]')
          : page;
      await game.locator("#reveal").waitFor();
      const map = await game.locator(".map-panel").boundingBox();
      const planner = await game.locator(".planner").boundingBox();
      assert.ok(map.height >= 480);
      assert.ok(Math.abs(map.y - planner.y) < 2);
      await game.locator("[data-route]").first().click();
      await game.locator("#undo-train").click();
      assert.equal(await game.locator("#reveal").isDisabled(), true);
      await page.close();
    }
  }
} finally {
  await browser.close();
}
console.log(
  "Subway map, route editing and submission remain reachable on mobile and desktop.",
);
