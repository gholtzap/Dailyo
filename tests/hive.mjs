// Letter hive: inline rejections, scoring and rank, shuffle and delete,
// on-screen and physical keys, reload, finishing early with the missed words,
// and a word-free share on phones and desktop under both color preferences.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import { makeBoard } from "../dist/games/board-factory.js";
import {
  wordScore,
  usesAllLetters,
  hiveRank,
  rankThresholds,
} from "../dist/games/boards/hive.js";
import { base, collectErrors } from "./browser-helpers.mjs";

const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
const output = "test-results/hive";
await fs.mkdir(output, { recursive: true });
const day = "2026-11-30";
const puzzle = makeBoard("hive", day);
// Issued daily puzzles never change; this pins the rotation for this date.
assert.equal(puzzle.center + [...puzzle.outer].sort().join(""), "ABDGINR");
const four = puzzle.answers.find((w) => w.length === 4);
const long = puzzle.answers.find((w) => w.length > 5 && !usesAllLetters(w));
const seven = puzzle.answers.find(usesAllLetters);
const browser = await chromium.launch();
const receipts = [],
  reports = [];
try {
  for (const [width, colorScheme] of [
    [390, "light"],
    [390, "dark"],
    [1440, "light"],
    [1440, "dark"],
  ]) {
    const viewport = { width, height: width === 390 ? 844 : 1000 };
    const context = await browser.newContext({
      viewport,
      colorScheme,
      hasTouch: width === 390,
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const page = await context.newPage();
    const errors = collectErrors(page);
    page.setDefaultTimeout(10000);
    await page.clock.setFixedTime(new Date(day + "T17:00:00Z"));
    await page.goto(`${base}/hive/`);
    await page.locator(".hive-cell").first().waitFor();
    assert.equal(
      await page.evaluate(
        () => getComputedStyle(document.documentElement).colorScheme,
      ),
      "dark",
    );
    const inspect = async (state) => {
      reports.push({
        width,
        colorScheme,
        state,
        ...(await checkPage(page, policy)),
      });
      await page.screenshot({
        path: `${output}/${width}-${state}.png`,
        fullPage: true,
      });
    };
    const entry = page.locator(".hive-entry");
    const feedback = page.locator(".hive-feedback");
    const points = () => page.locator(".hive-points").innerText();
    const tap = (key) =>
      page.locator(`[data-key="${key}"]`)[width === 390 ? "tap" : "click"]();
    const enter = async (word) => {
      await page.keyboard.type(word.toLowerCase());
      await page.keyboard.press("Enter");
    };

    // Every letter target is at least 44px and inside a 390px phone.
    const cells = await page
      .locator(".hive-cell")
      .evaluateAll((nodes) =>
        nodes.map((n) => n.getBoundingClientRect().toJSON()),
      );
    assert.equal(cells.length, 7);
    for (const box of cells) {
      assert.ok(box.width >= 44 && box.height >= 44, JSON.stringify(box));
      assert.ok(box.left >= 0 && box.right <= width);
    }
    assert.equal(
      await page.locator('.hive-slot[data-slot="0"] .hive-cell').innerText(),
      puzzle.center,
    );
    await inspect("opening");

    // Enter on Help opens Help instead of accepting the drafted word.
    await page.keyboard.type(four.toLowerCase());
    await page.locator("#help").press("Enter");
    await page.getByRole("dialog").waitFor();
    assert.equal(await entry.textContent(), four);
    assert.equal(await page.locator(".hive-words li").count(), 0);
    await inspect("help-with-draft");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement?.id === "help");
    assert.equal(await entry.textContent(), four);
    for (const _ of four) await page.keyboard.press("Backspace");
    // Return to the game before testing its global Enter shortcut.
    await page.locator(".hive-entry").click();

    // Each rejection is short, inline, and keeps the score.
    const outer = puzzle.outer[0];
    for (const [word, notice] of [
      [puzzle.center + outer, "Too short"],
      [outer.repeat(4), "Missing center letter"],
      [puzzle.center.repeat(4), "Not in word list"],
    ]) {
      await enter(word);
      await feedback.filter({ hasText: notice }).waitFor();
      assert.equal(await page.locator(".hive-words li").count(), 0);
    }
    assert.match(await points(), /^0 points/);
    await inspect("rejected");
    // The rejected word stays until the next letter replaces it.
    assert.equal(await entry.textContent(), puzzle.center.repeat(4));
    await page.keyboard.type(four[0].toLowerCase());
    assert.equal(await entry.textContent(), four[0]);
    assert.equal(await feedback.innerText(), "");
    // Letters outside the puzzle are ignored; Delete removes the last letter.
    const absent = [..."QXZJV"].find(
      (c) => c !== puzzle.center && !puzzle.outer.includes(c),
    );
    await page.keyboard.press(absent.toLowerCase());
    assert.equal(await entry.textContent(), four[0]);
    await tap("Backspace");
    assert.equal(await entry.textContent(), "");

    // On-screen letters and Enter score a four-letter word as 1 point.
    for (const letter of four) await tap(letter);
    await tap("Enter");
    await feedback.filter({ hasText: "+1" }).waitFor();
    assert.match(await points(), /^1 point ·/);
    await enter(four);
    await feedback.filter({ hasText: "Already found" }).waitFor();
    // A longer word scores its length; the seven-letter word adds 7.
    await enter(long);
    await feedback.filter({ hasText: `+${long.length}` }).waitFor();
    await enter(seven);
    await feedback
      .filter({ hasText: `All seven letters +${seven.length + 7}` })
      .waitFor();
    const score = 1 + long.length + seven.length + 7;
    assert.equal(
      score,
      [four, long, seven].map(wordScore).reduce((a, b) => a + b),
    );
    assert.match(await points(), new RegExp(`^${score} points`));
    assert.equal(
      await page.locator(".hive-words li.is-all-letters").innerText(),
      seven[0] + seven.slice(1).toLowerCase(),
    );
    assert.equal(await page.locator(".hive-words h3").innerText(), "3 words");
    const rank = await page.locator(".hive-rank").innerText();
    assert.equal(rank, hiveRank(puzzle, score).name);
    assert.equal(
      await page.locator(".hive-step.is-reached").count(),
      rankThresholds(puzzle)
        .slice(1)
        .filter((r) => score >= r.points).length,
      "Reached ranks fill their steps",
    );
    await inspect("scoring");

    // Shuffle moves only the outer letters.
    const order = () =>
      page.locator(".hive-cell").evaluateAll((n) => n.map((x) => x.innerText));
    const before = await order();
    await tap("Shuffle");
    const after = await order();
    assert.equal(after[0], before[0]);
    assert.notDeepEqual(after, before);
    assert.deepEqual([...after].sort(), [...before].sort());

    // Reload keeps the found words and drops the unsent word.
    await page.keyboard.type(puzzle.center.toLowerCase());
    await page.reload();
    await page.locator(".hive-cell").first().waitFor();
    assert.equal(await entry.textContent(), "");
    assert.equal(await page.locator(".hive-words li").count(), 3);
    assert.match(await points(), new RegExp(`^${score} points`));

    // Finishing early shows the rank, points and every missed word.
    await page.locator(".puzzle-assistance summary").click();
    await page
      .getByRole("button", { name: "Show missed words", exact: true })
      .click();
    await page.locator("#puzzle-title").filter({ hasText: rank }).waitFor();
    assert.equal(
      await page.locator(".puzzle-progress").innerText(),
      `${score} of ${puzzle.maxScore} points · 3 of ${puzzle.answers.length} words`,
    );
    const missed = await page
      .locator(".hive-words[data-outcome=missed] li")
      .allInnerTexts();
    assert.equal(missed.length, puzzle.answers.length - 3);
    assert.ok(!missed.includes(four[0] + four.slice(1).toLowerCase()));
    assert.equal(await page.locator(".hive-cell").count(), 0);
    await inspect("finished");
    await page.reload();
    await page.locator("#puzzle-title").filter({ hasText: rank }).waitFor();
    await page
      .getByRole("button", { name: "Copy results", exact: true })
      .click();
    const shared = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(
      shared,
      new RegExp(`^dailyo · Letter hive · ${day}\\n${score} points\\n\\n`),
    );
    // The link follows a blank line; the result above it names no word.
    const summary = shared.split("\n\n")[0].toUpperCase();
    for (const word of puzzle.answers) assert.ok(!summary.includes(word), word);

    // Practice is a separate puzzle with its own progress.
    await page
      .getByRole("button", { name: "Play practice", exact: true })
      .click();
    await page.locator(".hive-cell").first().waitFor();
    assert.equal(await page.locator(".hive-words li").count(), 0);
    await inspect("practice");
    assert.deepEqual(errors, []);
    // Existing v1 finds survive the dictionary upgrade; the reported ordinary
    // words now score, while repeats and unknown words still do not.
    const expandedDay = "2026-12-02";
    const expandedPuzzle = makeBoard("hive", expandedDay);
    const saveKey = `dailyo:hive:v1:daily:${expandedDay}`;
    await page.clock.setFixedTime(new Date(`${expandedDay}T17:00:00Z`));
    await page.evaluate(
      ({ saveKey, expandedDay }) => {
        localStorage.setItem("dailyo:hive:v1:mode", "daily");
        localStorage.setItem(
          saveKey,
          JSON.stringify({
            seed: expandedDay,
            state: {
              phase: "playing",
              values: ["NEED"],
              history: [],
              selected: [],
              found: [],
              moves: 1,
              mistakes: 0,
              notice: "",
              elapsed: 0,
            },
          }),
        );
      },
      { saveKey, expandedDay },
    );
    await page.goto(`${base}/hive/`);
    await page.locator(".hive-cell").first().waitFor();
    assert.equal(await page.locator(".hive-words li").innerText(), "Need");
    let upgradedScore = 1;
    for (const word of [
      "nerd",
      "tent",
      "dent",
      "tint",
      "niece",
      "tinder",
      "internet",
    ]) {
      await enter(word);
      upgradedScore += wordScore(word.toUpperCase());
      assert.match(await feedback.innerText(), /^\+\d+$/);
      assert.match(await points(), new RegExp(`^${upgradedScore} points`));
    }
    await inspect("expanded-dictionary");
    await enter("nerd");
    assert.equal(await feedback.innerText(), "Already found");
    await enter("nnnn");
    assert.equal(await feedback.innerText(), "Not in word list");
    await inspect("expanded-rejection");
    await page.reload();
    await page.locator(".hive-cell").first().waitFor();
    assert.equal(await page.locator(".hive-words li").count(), 8);
    assert.match(await points(), new RegExp(`^${upgradedScore} points`));
    // A genuinely finished v1 puzzle stays finished; its found words remain.
    await page.evaluate(
      ({ saveKey, values }) => {
        const saved = JSON.parse(localStorage.getItem(saveKey));
        saved.state.values = values;
        saved.state.phase = "solved";
        localStorage.setItem(saveKey, JSON.stringify(saved));
      },
      { saveKey, values: expandedPuzzle.legacyAnswers },
    );
    await page.reload();
    await page.locator(".hive-words[data-outcome=found]").waitFor();
    assert.equal(await page.locator(".hive-cell").count(), 0);
    assert.equal(await page.locator("#puzzle-title").innerText(), "Complete");
    assert.equal(
      await page.locator(".hive-words[data-outcome=missed]").count(),
      0,
    );
    assert.equal(
      await page.locator(".hive-words[data-outcome=found] li").count(),
      expandedPuzzle.legacyAnswers.length,
    );
    await inspect("legacy-complete");
    // Daily must accept typing before the player clicks inside its iframe.
    const dailyContext = await browser.newContext({ viewport, colorScheme });
    await dailyContext.addInitScript(() =>
      localStorage.setItem(
        "dailyo:feed:lineup",
        JSON.stringify(["hive", "groups"]),
      ),
    );
    const dailyPage = await dailyContext.newPage();
    await dailyPage.clock.setFixedTime(new Date(day + "T17:00:00Z"));
    await dailyPage.goto(`${base}/daily/`);
    const hive = dailyPage.frameLocator('iframe[title="hive"]');
    await hive.locator(".hive-cell").first().waitFor();
    const dailyErrors = collectErrors(dailyPage);
    await dailyPage.locator("#feed-progress").focus();
    const dailyEntry = hive.locator(".hive-entry");
    for (const letter of "abcdefghijklmnopqrstuvwxyz") {
      await dailyPage.locator("#feed-progress").focus();
      await dailyPage.keyboard.press(letter);
      const allowed = [puzzle.center, ...puzzle.outer].includes(
        letter.toUpperCase(),
      );
      assert.equal(
        await dailyEntry.textContent(),
        allowed ? letter.toUpperCase() : "",
      );
      await dailyPage.keyboard.press("Backspace");
    }
    // A parent-page shortcut and an open editor must keep the hive unchanged.
    await dailyPage.locator("#feed-progress").focus();
    await dailyPage.keyboard.press(`Control+${puzzle.center.toLowerCase()}`);
    assert.equal(await dailyEntry.textContent(), "");
    await dailyPage.locator("#feed-edit").click();
    await dailyPage.getByRole("dialog").waitFor();
    await dailyPage.keyboard.type(puzzle.center.toLowerCase());
    assert.equal(await dailyEntry.textContent(), "");
    await dailyPage.keyboard.press("Escape");
    await dailyPage.getByRole("dialog").waitFor({ state: "hidden" });
    await dailyPage.locator("#feed-progress").focus();
    await dailyPage.keyboard.type(four.toLowerCase());
    assert.equal(await dailyEntry.textContent(), four);
    await dailyPage.keyboard.press("Enter");
    await hive.locator(".hive-feedback").filter({ hasText: "+1" }).waitFor();
    reports.push(
      {
        width,
        colorScheme,
        state: "daily-keyboard",
        ...(await checkPage(dailyPage, policy)),
      },
      {
        width,
        colorScheme,
        state: "daily-hive-keyboard",
        ...(await checkPage(dailyPage.frame({ url: /\/hive\// }), policy)),
      },
    );
    await dailyPage.screenshot({
      path: `${output}/${width}-daily-keyboard.png`,
      fullPage: true,
    });
    await dailyPage.locator("#feed-skip").click();
    await dailyPage
      .frameLocator('iframe[title="groups"]')
      .locator(".puzzle-grid")
      .waitFor();
    await dailyPage.keyboard.type(puzzle.center.toLowerCase());
    await dailyPage.locator("#feed-undo").click();
    await hive.locator(".hive-cell").first().waitFor();
    assert.equal(await dailyEntry.textContent(), "");
    await dailyPage.keyboard.type(puzzle.center);
    assert.equal(await dailyEntry.textContent(), puzzle.center);
    assert.deepEqual(dailyErrors, []);
    await dailyContext.close();
    receipts.push({
      width,
      colorScheme,
      checks: [
        "dark by default",
        "large letter targets",
        "too short, missing center, not in list, already found",
        "letters outside the puzzle ignored",
        "Daily keyboard without clicking the hive; all 26 letters filtered",
        "delete and on-screen keys",
        "1 point, length, and all-seven bonus",
        "rank steps",
        "shuffle keeps the center",
        "reload restore",
        "finish lists missed words",
        "share shows points, no words",
        "practice",
      ],
    });
    await context.close();
  }
} finally {
  await browser.close();
  await fs.writeFile(
    `${output}/receipt.json`,
    JSON.stringify({ base, day, receipts, reports }, null, 2),
  );
}
assert.deepEqual(
  reports.flatMap((r) => r.findings.filter((f) => f.status !== "unresolved")),
  [],
);
console.log(
  `${receipts.length} Letter hive journeys passed, including UI policy.`,
);
