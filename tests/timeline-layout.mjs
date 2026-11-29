import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { makeSet, preparePuzzles } from "../dist/games/rot-puzzles.js";
import { base } from "./browser-helpers.mjs";
const output = "test-results/timeline-layout";
await fs.mkdir(output, { recursive: true });
const data = preparePuzzles(
  "yearrot",
  JSON.parse(await fs.readFile("dist/games/data/yearrot.json", "utf8")),
);
const engine = process.argv.includes("--webkit") ? webkit : chromium;
const browser = await engine.launch();
const receipts = [];

async function checkLongClueRound() {
  const viewport = { width: 390, height: 620 };
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: 2,
    colorScheme: "dark",
    reducedMotion: "reduce",
    isMobile: true,
    hasTouch: true,
  });
  const date = "2026-11-29";
  const runId = "00000000-0000-4000-8000-000000005e0e";
  const questions = makeSet("yearrot", data, `rush:yearrot:${date}:${runId}`);
  await page.addInitScript(
    (saved) => {
      if (parent === window)
        sessionStorage.setItem(
          "dailyo:rush:run:yearrot",
          JSON.stringify(saved),
        );
    },
    {
      date,
      games: "yearrot",
      runId,
      index: 0,
      round: 0,
      remaining: 0,
      scores: [0],
      streak: 0,
    },
  );
  await page.clock.install({ time: new Date(`${date}T17:00:00Z`) });
  await page.clock.pauseAt(new Date(`${date}T17:00:01Z`));
  await page.goto(`${base}/rush/yearrot/`);
  const child = page.frameLocator("iframe[title=yearrot]");
  await child.locator(".rot-slot").first().waitFor({ state: "attached" });
  await page.clock.runFor(100);
  const first = questions[0];
  await child
    .locator(".rot-slot")
    .nth(first.timeline.filter(([year]) => year < first.event[0]).length)
    .press("Enter");
  await page.getByRole("button", { name: "Next", exact: true }).press("Enter");
  await child.locator(".rot-slot").first().waitFor({ state: "attached" });
  await page.clock.runFor(100);
  await page.waitForTimeout(1600);
  await page.evaluate(() => scrollTo(0, 0));
  assert.ok(questions[1].timeline.some(([, text]) => text.length >= 65));
  const last = await child.locator(".rot-slot").last().boundingBox();
  await page.screenshot({ path: `${output}/${engine.name()}-long-clue.png` });
  assert.ok(
    last.y + last.height <= viewport.height,
    `All four timed answers must fit without scrolling: last answer ends at ${last.y + last.height}`,
  );
  assert.ok(last.height >= 44, "Keep a full-size touch target");
  const positions = await child
    .locator(".rot-timeline > li")
    .evaluateAll((rows) =>
      rows.map((row) => {
        if (row.querySelector("button")) return "slot";
        return Number(row.querySelector("time").textContent);
      }),
    );
  assert.deepEqual(
    positions,
    questions[1].timeline.flatMap(([year]) => ["slot", year]).concat("slot"),
    "Each answer belongs directly before, between, or after its dated clues",
  );
  receipts.push({ viewport, scenario: "long-clue", lastAnswer: last });
  await page.close();
}
try {
  await checkLongClueRound();
  for (const viewport of [
    { width: 390, height: 568 },
    { width: 390, height: 620 },
    { width: 1440, height: 1000 },
  ]) {
    const page = await browser.newPage({
      viewport,
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    await page.clock.install({ time: new Date("2026-11-26T17:00:00Z") });
    await page.clock.pauseAt(new Date("2026-11-26T17:00:01Z"));
    await page.goto(`${base}/rush/yearrot/`);
    for (let round = 0; round < 5; round++) {
      const iframe = page.locator("iframe[title=yearrot]");
      await iframe.waitFor();
      const params = new URL(await iframe.getAttribute("src"), base)
        .searchParams;
      const q = makeSet(
        "yearrot",
        data,
        `rush:yearrot:${params.get("date")}:${params.get("run")}`,
      )[round];
      const child = page.frameLocator("iframe[title=yearrot]");
      await child.locator(".rot-slot").first().waitFor();
      // Let the real layout observer settle while the controlled game clock stays still.
      await page.clock.runFor(100);
      await page.waitForFunction(() => {
        const frame = document.querySelector("iframe[title=yearrot]");
        return (
          frame?.contentDocument?.documentElement.scrollHeight <=
          frame.clientHeight + 2
        );
      });
      const bounds = await child.locator(".rot-slot").evaluateAll((ns) =>
        ns.map((n) => ({
          bottom: n.getBoundingClientRect().bottom,
          height: innerHeight,
        })),
      );
      assert.ok(
        bounds.every((r) => r.bottom <= r.height + 1),
        "Every answer must be inside the fully rendered frame",
      );
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
      if (round === 3)
        await page.screenshot({
          path: `${output}/${engine.name()}-${viewport.width}-${viewport.height}.png`,
          fullPage: true,
        });
      const answer = child
        .locator(".rot-slot")
        .nth(q.timeline.filter(([year]) => year < q.event[0]).length);
      await answer.scrollIntoViewIfNeeded();
      assert.equal(
        await child.locator("body").evaluate(() => scrollY),
        0,
        "Scroll the page, not a clipped puzzle viewport",
      );
      if (round === 2 && viewport.width === 390) {
        const actions = page.locator(".feed-actions");
        const rect = await actions.boundingBox();
        assert.ok(
          rect.y >= 0 && rect.y < viewport.height,
          "Keep the clock visible while reading clues",
        );
      }
      await answer.click();
      await page.getByRole("button", { name: "Next", exact: true }).waitFor();
      if (round < 4) {
        await page.getByRole("button", { name: "Next", exact: true }).click();
        await page.clock.runFor(100);
      }
      receipts.push({ viewport, round: round + 1, answers: bounds.length });
    }
    await page.close();
  }
} finally {
  await browser.close();
}
await fs.writeFile(
  `${output}/${engine.name()}.json`,
  JSON.stringify(receipts, null, 2),
);
console.log(
  "Timeline: all clues and answers remain reachable across five Rush rounds; page scrolling retains the clock.",
);
