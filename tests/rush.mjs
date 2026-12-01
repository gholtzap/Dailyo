import { rushGames } from "../dist/daily/rush-games.js";
import { setPrice } from "./input-helpers.mjs";
import { rushSeed, initialMixedRun, seedMixedRun } from "./rush-helpers.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import { rushDate, shuffle, quizPool } from "../dist/daily/puzzles.js";
import {
  makeSet,
  preparePuzzles,
  roundCount,
} from "../dist/games/rot-puzzles.js";
import { visualSet, prepareVisual } from "../dist/games/visual-puzzles.js";
import { base } from "./browser-helpers.mjs";
import { ciWidths } from "./ci-parts.mjs";

const policy = JSON.parse(
  await fs.readFile(new URL("../ui-policy.json", import.meta.url)),
);
const day = "2026-11-16",
  start = new Date(`${day}T16:00:00Z`);
assert.equal(rushDate("2024-02-29", day), "2024-02-29");
for (const invalid of [null, "2026-02-29", "2026-11-17", "2026-11-1"])
  assert.equal(rushDate(invalid, day), day);
const lint = process.argv.includes("--ui"),
  reports = [],
  shares = [];
const browser = await chromium.launch();
try {
  const widths = ciWidths(policy.viewports.map((v) => v.width));
  for (const viewport of policy.viewports.filter((v) =>
    widths.includes(v.width),
  )) {
    const { width } = viewport;
    const page = await browser.newPage({
      viewport,
      colorScheme: "dark",
      hasTouch: width === 390,
      isMobile: width === 390,
      permissions: ["clipboard-read", "clipboard-write"],
    });
    await initialMixedRun(page, day);
    const errors = [],
      writes = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      if (request.method() === "POST") writes.push(request.url());
    });
    await page.clock.install({ time: new Date(start - 10000) });
    await page.clock.pauseAt(start);
    let failFlag = true;
    await page.route("**/games/data/flags.json", (route) => {
      if (!failFlag) return route.continue();
      failFlag = false;
      return route.fulfill({ status: 503 });
    });
    const inspect = async (name, child = false) => {
      if (!lint) return;
      await page.clock.resume();
      reports.push({
        name: `${width}-${name}`,
        ...(await checkPage(page, policy)),
      });
      if (child) {
        const frame = await (
          await page
            .locator("iframe:not(.feed-loading):not([hidden])")
            .elementHandle()
        ).contentFrame();
        reports.push({
          name: `${width}-${name}-game`,
          ...(await checkPage(frame, policy)),
        });
      }
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
    };
    const status = page.locator("#rush-status");
    const timer = page.locator("#rush-clock");
    const track = page.locator(".rush-track");
    const game = (name) => page.frameLocator(`iframe[title="${name}"]`);
    const loadJson = async (path) =>
      (await page.request.get(new URL(path, base).href)).json();

    await page.goto(`${base}/rush/`);
    await page.getByRole("link", { name: "Rush", exact: true }).waitFor();
    await status.filter({ hasText: "Flags didn’t load." }).waitFor();
    await inspect("error");
    await page.getByText("Games", { exact: true }).press("Enter");
    await page
      .getByRole("navigation", { name: "Games" })
      .getByRole("link", { name: /^Words$/ })
      .waitFor();
    await inspect("directory");
    for (const removed of ["ladderrot", "cluerot"])
      assert.equal(
        await page.locator(`a[href='/rush/${removed}/']`).count(),
        0,
      );
    await page.getByText("Games", { exact: true }).press("Enter");
    await page
      .getByRole("button", { name: "Retry", exact: true })
      .press("Enter");
    const flags = await loadJson("/games/data/flags.json");
    const flagDeck = shuffle(flags, await rushSeed(page, "flags"));
    const flag = game("flagrot");
    await status.filter({ hasText: "Round 1" }).waitFor();
    assert.equal(await timer.isVisible(), false);
    assert.equal(
      await page
        .getByRole("button", { name: "Skip game", exact: true })
        .getAttribute("class"),
      "secondary rush-skip",
    );
    await page.clock.fastForward(30000);
    assert.equal(await timer.textContent(), "");
    assert.equal(await track.isVisible(), false);
    assert.equal(
      await flag
        .locator("#question-title")
        .evaluate((node) => node === document.activeElement),
      true,
    );
    await inspect("flagrot", true);
    const preloadedFlag = page.locator(
      `iframe[src^="/flags/?rush=1&date=${day}&run="]`,
    );
    assert.equal(await preloadedFlag.evaluate((node) => node.inert), true);
    await preloadedFlag.evaluate((node) => {
      node.dataset.preloadCheck = "";
    });
    await flag
      .getByRole("button", { name: flagDeck[0].name, exact: true })
      .press("Enter");
    await status.filter({ hasText: "Correct" }).waitFor();
    await page.clock.fastForward(600);
    await timer.filter({ hasText: "8" }).waitFor();
    assert.equal(
      await page.locator("iframe[title=flagrot][data-preload-check]").count(),
      1,
    );
    await page.emulateMedia({ reducedMotion: "reduce" });
    await track.waitFor({ state: "visible" });
    const meter = () =>
      track.evaluate((node) => {
        const fill = node.firstElementChild;
        const { backgroundColor } = getComputedStyle(fill);
        const [red, green] = backgroundColor.match(/\d+/g).map(Number);
        return { width: fill.getBoundingClientRect().width, red, green };
      });
    // Pause preserves the deadline, rejects late answers, and resumes explicitly.
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await status.filter({ hasText: "Paused" }).waitFor();
    await page.clock.fastForward(20000);
    assert.equal(await timer.textContent(), "8");
    await flag
      .locator("body")
      .evaluate(() =>
        parent.postMessage(
          { type: "rush-game", phase: "answered", correct: true },
          location.origin,
        ),
      );
    assert.match(await status.textContent(), /Paused/);
    assert.equal(
      await page
        .getByRole("button", { name: "Skip game", exact: true })
        .isDisabled(),
      true,
    );
    await page.getByRole("button", { name: "Resume", exact: true }).click();
    await status.filter({ hasText: "Flags · Round 2" }).waitFor();
    // A controlled visibility event exercises backgrounding in headless Chromium.
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await status.filter({ hasText: "Paused" }).waitFor();
    await page.clock.fastForward(20000);
    assert.equal(await timer.textContent(), "8");
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert.match(
      await status.textContent(),
      /Paused/,
      "Returning must not start the clock until Resume",
    );
    await page.getByRole("button", { name: "Resume", exact: true }).click();
    const full = await meter();
    assert.ok(full.width > 30 && full.green > full.red);
    await page.clock.fastForward(4000);
    const half = await meter();
    assert.equal(await timer.textContent(), "4");
    assert.ok(half.width / full.width > 0.45 && half.width / full.width < 0.55);
    await page.clock.fastForward(3500);
    const low = await meter();
    assert.equal(await timer.textContent(), "1");
    assert.ok(low.width / full.width < 0.1 && low.red > low.green);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    for (const [round, seconds] of [
      [1, 6],
      [2, 4],
      [3, 4],
      [4, 4],
    ]) {
      await flag
        .getByRole("button", { name: flagDeck[round].name, exact: true })
        .click();
      await status.filter({ hasText: "Correct" }).waitFor();
      await page.clock.fastForward(600);
      await timer.filter({ hasText: String(seconds) }).waitFor();
      // A stopped result clock may already show the next round's time limit.
      await status.filter({ hasText: `Flags · Round ${round + 2}` }).waitFor();
      assert.equal(await status.textContent(), `Flags · Round ${round + 2}`);
    }
    await flag
      .getByRole("group", { name: "Choose a place" })
      .getByRole("button")
      .filter({
        hasNotText: flagDeck[5].name,
      })
      .first()
      .click();
    await status.filter({ hasText: "Missed" }).waitFor();
    await flag
      .locator(".choice.correct")
      .filter({ hasText: flagDeck[5].name })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Next game", exact: true })
        .getAttribute("class"),
      "primary rush-continue",
    );
    await inspect("miss", true);
    await page.clock.fastForward(2400);

    const language = game("langrot");
    await timer.filter({ hasText: "8" }).waitFor();
    const languages = await loadJson("/games/data/languages.json");
    const firstLanguage = shuffle(
      languages,
      await rushSeed(page, "languages"),
    )[0];
    await language
      .getByRole("button", { name: firstLanguage.name, exact: true })
      .click();
    await status.filter({ hasText: "Correct" }).waitFor();
    await page.clock.fastForward(600);
    await timer.filter({ hasText: "6" }).waitFor();
    await inspect("langrot", true);
    await page.clock.fastForward(6100);
    await status.filter({ hasText: "Time’s up" }).waitFor();
    await language.locator(".choice.correct").waitFor();
    await page.clock.fastForward(2400);

    const next = page.locator("#rush-next");
    const rot = async (kind, round = 0) => {
      const data = preparePuzzles(
        kind,
        await loadJson(`/games/data/${kind}.json`),
      );
      const index = round % roundCount;
      return {
        data,
        question: makeSet(
          kind,
          data,
          await rushSeed(page, kind),
          round - index,
        )[index],
      };
    };
    const placeYear = async (child, round = 0) => {
      const {
        question: { event, timeline },
      } = await rot("yearrot", round);
      await child
        .locator(".rot-slot")
        .nth(timeline.filter(([year]) => year < event[0]).length)
        .click();
    };
    const slots = [
      [
        "Vocabulary",
        12,
        9,
        async (child) => {
          const words = await loadJson("/games/data/vocabulary.json");
          await child
            .getByRole("button", {
              name: shuffle(
                quizPool(
                  words,
                  "vocabulary",
                  await rushSeed(page, "vocabulary"),
                ),
                await rushSeed(page, "vocabulary"),
              )[0].name,
              exact: true,
            })
            .click();
        },
      ],
      ["yearrot", 14, 10, placeYear],
    ];
    for (const [name, openingSeconds, seconds, solve] of slots) {
      if (name !== "Vocabulary") await next.click();
      await timer.filter({ hasText: String(openingSeconds) }).waitFor();
      await inspect(name, true);
      await solve(game(name));
      await status.filter({ hasText: "Correct" }).waitFor();
      await page.clock.fastForward(600);
      await timer.filter({ hasText: String(seconds) }).waitFor();
      if (name === "yearrot") {
        for (let round = 1; round <= roundCount; round++) {
          await placeYear(game(name), round);
          await status.filter({ hasText: "Correct" }).waitFor();
          await page.clock.fastForward(600);
          await status
            .filter({ hasText: `Timeline · Round ${round + 2}` })
            .waitFor();
        }
      }
    }
    for (let i = 0; i < rushGames.length - 3; i++) {
      await status.filter({ hasText: / · Round \d+$/ }).waitFor();
      await next.click();
    }
    await page.getByRole("heading", { name: "Rush recap" }).waitFor();
    assert.equal(await page.locator("#rush-score").textContent(), "13 correct");
    assert.equal(
      await page.locator("#rush-personal-best").textContent(),
      "New best · 13 correct",
    );
    assert.deepEqual(await page.evaluate(() => Object.entries(localStorage)), [
      ["dailyo:rush:best:all", "13"],
    ]);
    assert.deepEqual(writes, []);
    await page.getByRole("button", { name: "Copy results" }).press("Enter");
    await page
      .locator("#rush-copy-status")
      .filter({ hasText: "Copied" })
      .waitFor();
    const share = await page.evaluate(() => navigator.clipboard.readText());
    const recapRows = await page
      .locator("#feed-results li span")
      .allTextContents();
    assert.equal(recapRows.length, rushGames.length);
    assert.ok(recapRows.every((row) => !/ladderrot|cluerot/.test(row)));
    assert.equal(
      share,
      [
        "dailyo · Rush · Nov 16",
        "13 correct",
        "",
        "🟩🟩🟩🟩🟩🟩 Timeline · 6",
        "🟥🟥🟥🟥🟥 Flags · 5",
        "🟧 Languages · 1",
        "🟨 Words · 1",
        "From above · 0",
        "Prices · 0",
        "Skylines · 0",
        "Close-up · 0",
        "Capitals · 0",
        "Shapes · 0",
        "Anagram · 0",
        "Number target · 0",
        "",
        `https://trainrot.vercel.app/rush/?date=${day}`,
      ].join("\n"),
    );
    shares.push({ width, state: "played mixed run", text: share });
    await inspect("recap");
    await page.getByRole("button", { name: "Play again" }).click();
    await status.filter({ hasText: "Round 1" }).waitFor();
    assert.equal(await timer.isVisible(), false);
    for (let i = 0; i < rushGames.length; i++) {
      // The next button is enabled while the following game loads. Wait for
      // that game's playing state before consuming another skip.
      await status.filter({ hasText: / · Round \d+$/ }).waitFor();
      await page
        .getByRole("button", { name: "Skip game", exact: true })
        .click();
    }
    await page.getByRole("heading", { name: "Rush recap" }).waitFor();
    assert.equal(await page.locator("#rush-score").textContent(), "0 correct");
    assert.equal(await page.locator("#rush-copy-status").textContent(), "");
    assert.equal(
      await page.locator("#rush-personal-best").textContent(),
      "Personal best · 13 correct",
    );
    await page.getByRole("button", { name: "Copy results" }).click();
    await page
      .locator("#rush-copy-status")
      .filter({ hasText: "Copied" })
      .waitFor();
    const zeroShare = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(
      zeroShare,
      [
        "dailyo · Rush · Nov 16",
        "0 correct",
        "",
        "Flags · 0",
        "Languages · 0",
        "Words · 0",
        "Timeline · 0",
        "From above · 0",
        "Prices · 0",
        "Skylines · 0",
        "Close-up · 0",
        "Capitals · 0",
        "Shapes · 0",
        "Anagram · 0",
        "Number target · 0",
        "",
        `https://trainrot.vercel.app/rush/?date=${day}`,
      ].join("\n"),
    );
    shares.push({ width, state: "zero-score shuffled run", text: zeroShare });
    await page.locator(".rush-breakdown > summary").click();
    await page.getByRole("link", { name: "Play more Languages" }).click();
    await page
      .getByRole("button", { name: "Practice", exact: true, pressed: true })
      .waitFor();
    await page.goto(`${base}/rush/`);
    await page.getByRole("heading", { name: "Rush recap" }).waitFor();
    await page.getByRole("button", { name: "Play again" }).click();
    await status.filter({ hasText: "Round 1" }).waitFor();
    assert.equal(await timer.isVisible(), false);
    await page.getByRole("link", { name: "Daily mix", exact: true }).click();
    await page.waitForURL("**/daily/");
    await page.getByRole("link", { name: "Daily mix", exact: true }).waitFor();
    const sharedChallenge = new URL(share.split("\n").at(-1));
    await seedMixedRun(page, day);
    await page.clock.setFixedTime(new Date("2026-11-17T16:00:00Z"));
    await page.goto(
      new URL(sharedChallenge.pathname + sharedChallenge.search, base).href,
    );
    const sharedDeck = shuffle(flags, await rushSeed(page, "flags"));
    await game("flagrot")
      .getByRole("button", { name: sharedDeck[0].name, exact: true })
      .click();
    await status.filter({ hasText: "Correct" }).waitFor();
    await page.clock.fastForward(600);
    await game("flagrot")
      .getByRole("button", { name: sharedDeck[1].name, exact: true })
      .click();
    await status.filter({ hasText: "Correct" }).waitFor();
    await page.goto(new URL(`/rush/pricerot/?date=${day}`, base).href);
    await status.filter({ hasText: "Round 1" }).waitFor();
    assert.equal(await page.locator("#rush-clock").isVisible(), false);
    const scale = game("pricerot");
    const data = prepareVisual(
      "pricerot",
      await loadJson("/games/data/pricerot.json"),
    );
    const puzzle = visualSet(
      "pricerot",
      data,
      await rushSeed(page, "pricerot"),
      true,
      0,
    )[0];
    await setPrice(scale, puzzle.item.cents / 100);
    await scale.getByRole("button", { name: "Lock in" }).click();
    await status.filter({ hasText: "Correct" }).waitFor();
    // Prices holds its result a second longer than other games.
    await page.clock.fastForward(1000);
    assert.equal(
      await status.textContent(),
      "Correct",
      "A correct price stays on screen past the usual 0.56 s",
    );
    await page.clock.fastForward(600);
    await status.filter({ hasText: "Round 2" }).waitFor();
    await timer.filter({ hasText: "18" }).waitFor();
    await page.clock.fastForward(18100);
    await scale.locator(".visual-reveal").waitFor();
    await page.clock.fastForward(3400);
    await page.locator(".rush-breakdown > summary").click();
    await page.locator("#feed-results li").waitFor();
    assert.equal(await page.locator("#feed-results li").count(), 1);
    assert.equal(
      await page.locator("#rush-personal-best").textContent(),
      "New best · 1 correct",
    );
    assert.equal(
      await page.evaluate(() => localStorage.getItem("dailyo:rush:best:all")),
      "13",
    );
    assert.equal(
      await page.evaluate(() =>
        localStorage.getItem("dailyo:rush:best:pricerot"),
      ),
      "1",
    );
    await page.evaluate(() =>
      Object.defineProperty(navigator, "clipboard", { value: undefined }),
    );
    await page.getByRole("button", { name: "Copy results" }).click();
    const manual = page.getByRole("textbox", { name: "Rush results to copy" });
    assert.equal(
      await manual.inputValue(),
      `dailyo · Rush · Nov 16\n1 correct\n\n🟪 Prices · 1\n\nhttps://trainrot.vercel.app/rush/pricerot/?date=${day}`,
    );
    assert.ok(
      await manual.evaluate(
        (node) =>
          node === document.activeElement &&
          node.selectionEnd === node.value.length &&
          node.selectionStart === 0,
      ),
    );
    await inspect("copy fallback");
    shares.push({
      width,
      state: "single-game fallback",
      text: await manual.inputValue(),
    });

    // Restore a completed run in reverse lineup order. Ties must use the usual
    // lineup, and every game must keep its colour when it changes position.
    const reversed = [...rushGames].reverse();
    const fixtureScores = {
      flagrot: 4,
      langrot: 3,
      Vocabulary: 6,
      yearrot: 5,
      skyrot: 4,
      pricerot: 3,
      skylinerot: 4,
      zoomrot: 3,
      capitalrot: 1,
      shaperot: 1,
      anagram: 2,
      numbertarget: 2,
    };
    await page.addInitScript(
      (saved) => {
        if (window.parent === window && location.pathname === "/rush/")
          sessionStorage.setItem("dailyo:rush:run:all", JSON.stringify(saved));
      },
      {
        date: day,
        games: reversed.map((game) => game.label).join(","),
        runId: "00000000-0000-4000-8000-000000000002",
        index: reversed.length,
        round: 0,
        remaining: 0,
        scores: reversed.map((game) => fixtureScores[game.label]),
        streak: 0,
      },
    );
    await page.goto(`${base}/rush/?date=${day}`);
    await page.getByRole("heading", { name: "Rush recap" }).waitFor();
    await page.getByRole("button", { name: "Copy results" }).press("Enter");
    await page
      .locator("#rush-copy-status")
      .filter({ hasText: "Copied" })
      .waitFor();
    const fingerprint = await page.evaluate(() =>
      navigator.clipboard.readText(),
    );
    assert.equal(
      fingerprint,
      [
        "dailyo · Rush · Nov 16",
        "38 correct",
        "",
        "🟨🟨🟨🟨🟨🟨 Words · 6",
        "🟩🟩🟩🟩🟩 Timeline · 5",
        "🟥🟥🟥🟥 Flags · 4",
        "🟦🟦🟦🟦 From above · 4",
        "🟫🟫🟫🟫 Skylines · 4",
        "🟧🟧🟧 Languages · 3",
        "🟪🟪🟪 Prices · 3",
        "⬜⬜⬜ Close-up · 3",
        "🟨🟨 Anagram · 2",
        "🟧🟧 Number target · 2",
        "🟥 Capitals · 1",
        "🟩 Shapes · 1",
        "",
        `https://trainrot.vercel.app/rush/?date=${day}`,
      ].join("\n"),
    );
    shares.push({ width, state: "reversed saved run", text: fingerprint });
    await page.evaluate(() =>
      Object.defineProperty(navigator, "clipboard", { value: undefined }),
    );
    await page.getByRole("button", { name: "Copy results" }).click();
    assert.equal(await manual.inputValue(), fingerprint);
    assert.ok(
      await manual.evaluate(
        (node) =>
          node === document.activeElement &&
          node.selectionStart === 0 &&
          node.selectionEnd === node.value.length,
      ),
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await inspect("mixed copy fallback");
    await fs.mkdir("test-results", { recursive: true });
    await page.screenshot({
      path: `test-results/${width}-rush-share-fallback.png`,
    });
    // Legacy Rush links open their named standalone game.
    for (const removed of ["ladderrot", "cluerot"]) {
      await page.goto(`${base}/rush/${removed}/`);
      await page.waitForURL(`${base}/${removed}/`);
      assert.equal(await page.locator(`iframe[title='${removed}']`).count(), 0);
      await page.goto(`${base}/${removed}/`);
      await page.locator("#extra-title").waitFor();
      assert.equal(
        await page.locator(`body[data-game='${removed}']`).count(),
        1,
      );
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      `${width}px Rush: all ten mixed games, one untimed opener, preloaded swaps, timed rounds, misses, timeouts and single-game links passed`,
    );
  }
  await fs.writeFile(
    `test-results/rush-shares-${widths.join("-")}.json`,
    JSON.stringify(shares, null, 2),
  );
  if (lint) {
    await fs.mkdir("test-results", { recursive: true });
    await fs.writeFile(
      "test-results/rush-ui.json",
      JSON.stringify(reports, null, 2),
    );
    for (const { name, findings } of reports)
      console.log(`${name}: ${findings.length} findings`);
    if (reports.some((report) => report.findings.length)) process.exitCode = 1;
  }
} finally {
  await browser.close();
}
