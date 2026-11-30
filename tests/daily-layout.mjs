import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { base } from "./browser-helpers.mjs";
const engine = process.argv.includes("--webkit") ? webkit : chromium;
const b = await engine.launch();
const receipts = [];
const out = "test-results/daily-layout";
await fs.mkdir(out, { recursive: true });
try {
  for (const viewport of [
    { width: 390, height: 568 },
    { width: 1440, height: 1000 },
  ]) {
    const p = await b.newPage({
      viewport,
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    await p.clock.setFixedTime(new Date("2026-11-26T17:00:00Z"));
    await p.goto(`${base}/daily/`);
    for (let n = 0; n < 14; n++) {
      const iframe = p.locator("iframe[title]:not([hidden])");
      await iframe.waitFor();
      const title = await iframe.getAttribute("title");
      const f = p.frameLocator(`iframe[title="${title}"]`);
      await f
        .getByRole("button", { name: "How to play", exact: true })
        .waitFor();
      await p.waitForFunction(() => {
        const f = document.querySelector("iframe[title]");
        return (
          f?.contentDocument?.documentElement.scrollHeight <= f.clientHeight + 2
        );
      });
      const overflow = await f.locator("body").evaluate(() =>
        [...document.querySelectorAll("#quiz button,#app button")]
          .filter((n) => n.checkVisibility())
          .filter((n) => n.getBoundingClientRect().bottom > innerHeight + 1)
          .map((n) => n.textContent),
      );
      assert.deepEqual(
        overflow,
        [],
        `${title}: controls inside the complete frame`,
      );
      assert.equal(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
      if (["flagrot", "Vocabulary", "pricerot", "skyrot"].includes(title)) {
        await f
          .locator("body")
          .evaluate(() =>
            Promise.all(
              [...document.images].map((i) => i.decode().catch(() => null)),
            ),
          );
        await p.screenshot({
          path: `${out}/${engine.name()}-${viewport.width}-${title}.png`,
          fullPage: true,
        });
      }
      const previous = await iframe.elementHandle();
      await p.locator("#feed-skip").click();
      await p.waitForFunction((node) => !node.isConnected, previous);
      receipts.push({ viewport, title });
    }
    await p.locator("#feed-recap").waitFor();
    assert.match(await p.locator("#feed-summary").innerText(), /14 skipped/);
    // A fully skipped day shows its count without celebrating it.
    assert.equal(await p.locator("#feed-score").innerText(), "0 of 14");
    assert.equal(await p.locator("#feed-score.result-score").count(), 0);
    assert.deepEqual(
      [
        ...new Set(
          await p
            .locator("#feed-results li")
            .evaluateAll((rows) => rows.map((row) => row.dataset.state)),
        ),
      ],
      ["skipped"],
    );
    await p.close();
  }
  // With motion on, a skipped game sinks away once the next one is ready,
  // and only the next game is left on screen.
  const moving = await b.newPage({ viewport: { width: 390, height: 844 } });
  await moving.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, "webdriver", {
      get: () => false,
    }),
  );
  await moving.goto(`${base}/daily/`);
  await moving.locator("#feed-game iframe[title]:not(.feed-loading)").waitFor();
  const first = await moving
    .locator("#feed-game iframe[title]:not(.feed-loading)")
    .getAttribute("title");
  await moving.locator("#feed-skip").click();
  const leaving = moving.locator("#feed-game iframe.feed-leaving");
  await leaving.waitFor({ state: "attached" });
  assert.equal(await leaving.evaluate((node) => node.inert), true);
  await leaving.waitFor({ state: "detached" });
  const shown = moving.locator(
    "#feed-game iframe:not([hidden]):not(.feed-loading)",
  );
  assert.equal(await shown.count(), 1);
  assert.notEqual(await shown.getAttribute("title"), first);
  await moving.close();
} finally {
  await b.close();
}
await fs.writeFile(
  `${out}/${engine.name()}.json`,
  JSON.stringify(receipts, null, 2),
);
console.log(
  "All 14 Daily games render their complete content and controls; skip and recap remain usable.",
);
