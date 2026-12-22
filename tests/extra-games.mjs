import { assertEditorialUI } from "./editorial-helpers.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import {
  extraGames,
  extraPuzzle,
  extraScoreLabel,
  prepareExtra,
  replayExtra,
} from "../dist/games/extra-puzzles.js";
import { base, collectErrors } from "./browser-helpers.mjs";
import { ciWidths } from "./ci-parts.mjs";

const read = async (name) =>
  JSON.parse(await fs.readFile(new URL(name, import.meta.url), "utf8"));
const ui = process.argv.includes("--ui");
const policy = await read("../ui-policy.json");
const widths = ciWidths(policy.viewports.map((v) => v.width));
const viewports = policy.viewports.filter((v) => widths.includes(v.width));
const day = "2026-11-28";
const browser = await chromium.launch();
const reports = [];
const date = new Date(`${day}T16:00:00Z`);

// Right after the last move the result plays out, then rests where the
// static result has it; reloading shows it without replaying.
async function checkRevealMotion(game, puzzle, viewport) {
  const page = await browser.newPage({ viewport });
  const errors = collectErrors(page);
  await page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, "webdriver", {
      get: () => false,
    }),
  );
  await page.route("**/api/daily-score", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.clock.install({ time: date });
  await page.goto(`${base}/${game}/`);
  if (game === "ladderrot") {
    const input = page.getByLabel("Next word");
    for (const word of puzzle.solution.slice(1)) {
      await input.fill(word);
      await input.press("Enter");
    }
  } else {
    await page.getByLabel("Your guess").fill(puzzle.answer);
    await page.getByLabel("Your guess").press("Enter");
  }
  await page.locator(".round-verdict").waitFor();
  assert.ok(await page.evaluate(() => document.getAnimations().length > 0));
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const rest = () =>
    page
      .locator(
        ".ladder-rung, .ladder-tile, .clue-pip, .clue-answer, .round-verdict",
      )
      .evaluateAll((nodes) =>
        nodes.map((n) => {
          const { x, y, width, height } = n.getBoundingClientRect();
          return [x, y, width, height].map(Math.round);
        }),
      );
  const settled = await rest();
  await page.reload();
  await page.locator(".round-verdict").waitFor();
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
  assert.deepEqual(await rest(), settled);
  assert.deepEqual(errors, []);
  await page.close();
}

try {
  for (const game of extraGames) {
    const data = prepareExtra(
      game,
      await read(`../dist/games/data/${game}.json`),
      game === "ladderrot"
        ? await read("../dist/games/data/ladder-words.json")
        : undefined,
    );
    const puzzle = extraPuzzle(game, data, day);
    if (game === "cluerot")
      assert.deepEqual(
        extraPuzzle(game, data, "2026-11-27"),
        await read("./fixtures/issued-clue-puzzle.json"),
      );
    assert.equal(replayExtra(game, puzzle, [false]), undefined);

    for (const viewport of viewports)
      await checkRevealMotion(game, puzzle, viewport);
    for (const viewport of viewports) {
      const context = await browser.newContext({
        viewport,
        isMobile: viewport.width < 700,
        hasTouch: viewport.width < 700,
        colorScheme: "dark",
        permissions: ["clipboard-read", "clipboard-write"],
      });
      // Ranking writes are exercised against Postgres in extra-ranking.mjs.
      await context.route("**/api/daily-score", (route) =>
        route.fulfill({ status: 404 }),
      );
      const page = await context.newPage();
      const errors = collectErrors(page);
      await page.clock.install({ time: date });
      await page.goto(new URL("/trainrot/", base).href);
      await page
        .locator(".feed-directory summary, .site-more summary")
        .press("Enter");
      await page
        .getByRole("navigation", { name: "Games" })
        .locator(`a[href="/${game}/"]`)
        .press("Enter");
      const heading = page.locator("#extra-title");
      await heading.waitFor();
      const inspect = async (state) => {
        await assertEditorialUI(page);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        if (ui)
          reports.push({
            game,
            width: viewport.width,
            state,
            ...(await checkPage(page, policy)),
          });
      };
      await inspect("playing");
      let answer;
      if (game === "ladderrot") {
        const input = page.getByLabel("Next word");
        await input.fill("zzzz");
        await input.press("Enter");
        assert.match(
          await page.locator(".rot-feedback").first().innerText(),
          /exactly one letter/,
        );
        for (const word of puzzle.solution.slice(1)) {
          await input.fill(word);
          await input.press("Enter");
          if (word === puzzle.solution[1]) {
            await page.reload();
            await input.waitFor();
            assert.equal(
              await page
                .getByRole("list", { name: "Your word ladder" })
                .locator("li")
                .count(),
              2,
            );
          }
        }
        answer = puzzle.solution.length - 1;
        // The ladder you climbed is green, one rung per word, and each rung
        // marks the one letter that changed.
        const climb = page.getByRole("list", { name: "Your word ladder" });
        assert.equal(await climb.getAttribute("data-route"), "solved");
        assert.deepEqual(
          await climb
            .locator("li")
            .evaluateAll((rungs) =>
              rungs.map((rung) => [
                rung.getAttribute("aria-label"),
                rung.querySelectorAll(".is-changed").length,
              ]),
            ),
          puzzle.solution.map((word, i) => [word.toUpperCase(), i ? 1 : 0]),
        );
        assert.equal(
          await page.locator(".round-verdict-row").getAttribute("data-tone"),
          "hit",
        );
      } else {
        const input = page.getByLabel("Your guess");
        await input.fill("   ");
        await input.press("Enter");
        assert.equal(await heading.innerText(), "Clue 1 of 5");
        assert.equal(
          await page.locator(".rot-feedback").first().innerText(),
          "Enter a guess.",
        );
        await page.getByRole("button", { name: "Next clue" }).click();
        await page.reload();
        await input.waitFor();
        assert.equal(await heading.innerText(), "Clue 2 of 5");
        await input.fill(puzzle.answer);
        await input.press("Enter");
        answer = 2;
        // The answer comes up on a card, with a pip for each clue read.
        assert.equal(
          await page.locator(".clue-answer").innerText(),
          puzzle.answer,
        );
        assert.equal(
          await page
            .getByRole("img", { name: "Solved on clue 2 of 5" })
            .count(),
          1,
        );
        assert.equal(await page.locator(".clue-pip.is-read").count(), 2);
        assert.equal(
          await page.locator(".round-verdict-row").getAttribute("data-tone"),
          "hit",
        );
      }
      const expected = extraScoreLabel(game, answer);
      assert.equal(await heading.innerText(), expected);
      await page.reload();
      await heading.waitFor();
      assert.equal(await heading.innerText(), expected);
      await inspect("result");
      await page.getByRole("button", { name: "Copy results" }).click();
      const share = await page.evaluate(() => navigator.clipboard.readText());
      assert.ok(share.includes(expected));
      assert.ok(share.includes(`https://trainrot.vercel.app/${game}/`));
      await page.getByRole("button", { name: "Play practice" }).click();
      assert.equal(
        await page.locator("#practice").getAttribute("aria-pressed"),
        "true",
      );
      assert.equal(await page.locator(".daily-rank").count(), 0);
      await inspect("practice");
      await page.locator("#daily").click();
      assert.equal(await heading.innerText(), expected);
      await page.clock.setFixedTime(new Date("2026-11-18T16:00:00Z"));
      await page.evaluate(() =>
        document.dispatchEvent(new Event("visibilitychange")),
      );
      assert.equal(
        await page.getByRole("button", { name: "Copy results" }).count(),
        0,
      );
      assert.deepEqual(errors, []);
      console.log(
        `${game} ${viewport.width}px: play, restore, share, practice, rollover`,
      );
      await context.close();
    }
  }
} finally {
  await browser.close();
  if (ui) {
    await fs.mkdir("test-results", { recursive: true });
    await fs.writeFile(
      `test-results/extra-ui${process.argv.some((arg) => arg.startsWith("--ci-")) ? "-" + widths.join("-") : ""}.json`,
      JSON.stringify(reports, null, 2),
    );
    for (const { game, width, state, findings } of reports)
      console.log(`${game} ${width}px ${state}: ${findings.length} findings`);
    if (reports.some((report) => report.findings.length)) process.exitCode = 1;
  }
}
