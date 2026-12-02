// Word guess: scoring shown on tiles and keys, rejected guesses, reload,
// failure review and the letter-free share grid on phones and desktop.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import { makeBoard } from "../dist/games/board-factory.js";
import { wordguessAnswers } from "../dist/games/boards/wordguess-answers.js";
import { base, collectErrors } from "./browser-helpers.mjs";

const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
const output = "test-results/wordguess";
await fs.mkdir(output, { recursive: true });
const day = "2026-11-26";
// Issued daily answers never change; this pins the rotation for this date.
assert.equal(makeBoard("wordguess", day).answer, "REACH");
const browser = await chromium.launch();
const receipts = [],
  reports = [];
const marks = (page, row) =>
  page
    .locator(`.wordguess-row[data-row="${row}"] .wordguess-tile`)
    .evaluateAll((tiles) => tiles.map((t) => t.dataset.mark ?? ""));
try {
  for (const [width, colorScheme] of [
    [390, "light"],
    [1440, "dark"],
  ]) {
    const viewport = { width, height: width === 390 ? 844 : 900 };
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
    // The guess list fails to load: the guess waits, then succeeds on retry.
    await page.route("**/games/data/wordguess-guesses.json", (r) => r.abort());
    await page.goto(`${base}/wordguess/`);
    await page.locator(".wordguess-key").first().waitFor();
    const enter = await page.locator('[data-key="Enter"]').boundingBox();
    assert.ok(
      enter && enter.y >= 0 && enter.y + enter.height <= viewport.height,
    );
    assert.ok(enter.height >= 44, "Enter keeps its touch target");
    await page.keyboard.type("crane");
    await page.keyboard.press("Enter");
    await page
      .locator(".puzzle-feedback")
      .filter({ hasText: "The word list could not load" })
      .waitFor();
    await page.unroute("**/games/data/wordguess-guesses.json");
    await page.keyboard.press("Enter");
    await page
      .locator(".puzzle-progress")
      .filter({ hasText: "5 tries left" })
      .waitFor();
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator(".wordguess-key").first().waitFor();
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
    const progress = () => page.locator(".puzzle-progress").innerText();
    const feedback = page.locator(".puzzle-feedback");
    const press = (key) =>
      page
        .locator(`.wordguess-key[data-key="${key}"]`)
        [width === 390 ? "tap" : "click"]();

    // A word outside the list is rejected inline and keeps every try.
    await page.keyboard.type("qzxjv");
    await page.keyboard.press("Enter");
    await feedback.filter({ hasText: "Not in the word list" }).waitFor();
    assert.equal(await progress(), "6 tries left");
    assert.deepEqual(await marks(page, 0), Array(5).fill("typed"));
    await inspect("rejected");
    for (let i = 0; i < 5; i++) await page.keyboard.press("Backspace");
    assert.equal(await feedback.innerText(), "");
    assert.deepEqual(await marks(page, 0), Array(5).fill(""));

    // On-screen keys type and check. REACH has one E, so EERIE marks only
    // the E in the right spot; the other two are not in the word.
    for (const key of [..."EERIE", "Enter"]) await press(key);
    await page
      .locator('.wordguess-row[data-row="0"] [data-mark=hit]')
      .waitFor();
    await page.locator('.wordguess[data-phase="typing"]').waitFor();
    assert.deepEqual(await marks(page, 0), [
      "miss",
      "hit",
      "near",
      "miss",
      "miss",
    ]);
    assert.deepEqual(
      await page
        .locator('.wordguess-row[data-row="0"] .wordguess-tile')
        .evaluateAll((tiles) => tiles.map((t) => t.getAttribute("aria-label"))),
      [
        "E, not in the word",
        "E, in the right spot",
        "R, in the word, elsewhere",
        "I, not in the word",
        "E, not in the word",
      ],
    );
    const key = (k) => page.locator(`.wordguess-key[data-key="${k}"]`);
    assert.equal(await key("E").getAttribute("data-mark"), "hit");
    assert.equal(
      await key("E").getAttribute("aria-label"),
      "E, in the right spot",
    );
    assert.equal(await key("R").getAttribute("data-mark"), "near");
    assert.equal(await key("I").getAttribute("data-mark"), "miss");
    assert.equal(await progress(), "5 tries left");
    // A short word and a repeated word do not use a try either.
    await page.keyboard.type("cran");
    await page.keyboard.press("Enter");
    await feedback.filter({ hasText: "Not enough letters" }).waitFor();
    for (let i = 0; i < 4; i++) await page.keyboard.press("Backspace");
    await page.keyboard.type("eerie");
    await page.keyboard.press("Enter");
    await feedback.filter({ hasText: "Already tried" }).waitFor();
    assert.equal(await progress(), "5 tries left");
    await inspect("one-guess");

    // Reload keeps accepted guesses and unfinished letters without using a try.
    for (let i = 0; i < 5; i++) await page.keyboard.press("Backspace");
    await page.keyboard.type("bl");
    await page.reload();
    await page.locator(".wordguess-key").first().waitFor();
    assert.deepEqual(await marks(page, 0), [
      "miss",
      "hit",
      "near",
      "miss",
      "miss",
    ]);
    const draftText = () =>
      page.locator('.wordguess-row[data-row="1"]').innerText();
    assert.deepEqual(await marks(page, 1), ["typed", "typed", "", "", ""]);
    assert.equal((await draftText()).replace(/\s/g, ""), "BL");
    assert.equal(await progress(), "5 tries left");
    await page.keyboard.press("Backspace");
    await page.reload();
    await page.locator(".wordguess-key").first().waitFor();
    assert.equal((await draftText()).trim(), "B");
    // Daily and Practice keep separate drafts, including after mode reload.
    await page.locator("#practice").click();
    await page.keyboard.type("cat");
    await page.locator("#daily").click();
    assert.equal((await draftText()).trim(), "B");
    await page.locator("#practice").click();
    assert.equal(
      (await page.locator('.wordguess-row[data-row="0"]').innerText()).replace(
        /\s/g,
        "",
      ),
      "CAT",
    );
    for (let i = 0; i < 3; i++) await page.keyboard.press("Backspace");
    await page.locator("#daily").click();
    await page.keyboard.press("Backspace");
    await page.reload();
    await page.locator(".wordguess-key").first().waitFor();
    assert.deepEqual(await marks(page, 1), Array(5).fill(""));
    assert.equal(await key("E").getAttribute("data-mark"), "hit");

    // Help keeps its native Enter action even with an unsubmitted word.
    await page
      .getByRole("button", { name: "How to play", exact: true })
      .click();
    await page.getByRole("dialog").waitFor();
    await inspect("help");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement?.id === "help");
    await page.keyboard.type("reach");
    await page.keyboard.press("Enter");
    await page.getByRole("dialog").waitFor();
    assert.equal(await progress(), "5 tries left");
    assert.equal((await draftText()).replace(/\s/g, ""), "REACH");
    await inspect("help-with-draft");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement?.id === "help");
    await press("Enter");
    await page.locator("#puzzle-title").filter({ hasText: "Solved" }).waitFor();
    assert.equal(await page.getByRole("dialog").isVisible(), false);
    assert.match(
      await page.locator(".puzzle-progress").innerText(),
      /^2 of 6 tries · \d+:\d\d$/,
    );
    assert.equal(await page.locator(".wordguess-keys").count(), 0);
    await inspect("solved");
    await page
      .getByRole("button", { name: "Copy results", exact: true })
      .click();
    const shared = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(
      shared,
      /^dailyo · Word guess · 2026-11-26\n2\/6 · \d+:\d\d\n⬛🟩🟧⬛⬛\n🟩🟩🟩🟩🟩\n\n/,
    );
    assert.doesNotMatch(shared, /EERIE|REACH/);

    // Six misses end the game and show the answer.
    await page
      .getByRole("button", { name: "Play practice", exact: true })
      .click();
    await page.locator(".wordguess-key").first().waitFor();
    const { seed } = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("dailyo:wordguess:v1:practice")),
    );
    const answer = makeBoard("wordguess", seed).answer;
    const misses = wordguessAnswers
      .map((w) => w.toUpperCase())
      .filter((w) => w !== answer)
      .slice(0, 6);
    for (const [n, word] of misses.entries()) {
      await page.keyboard.type(word);
      await page.keyboard.press("Enter");
      if (n < 5)
        await page
          .locator(".puzzle-progress")
          .filter({ hasText: `${5 - n} ${n === 4 ? "try" : "tries"} left` })
          .waitFor();
    }
    await page
      .locator("#puzzle-title")
      .filter({ hasText: "Not solved" })
      .waitFor();
    assert.equal(
      await page.locator(".puzzle-progress").innerText(),
      `The word was ${answer}`,
    );
    assert.equal(
      await page.getByRole("button", { name: "Show answer" }).count(),
      0,
    );
    await inspect("failed");
    await page.reload();
    await page
      .locator("#puzzle-title")
      .filter({ hasText: "Not solved" })
      .waitFor();
    await page
      .getByRole("button", { name: "Copy results", exact: true })
      .click();
    const lost = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(
      lost,
      /^dailyo · Word guess · Practice\nNot solved · 6\/6\n(?:[🟩🟧⬛]{5}\n){6}\n/u,
    );
    assert.deepEqual(errors, []);
    receipts.push({
      width,
      colorScheme,
      checks: [
        "word list failure keeps the guess for retry",
        "unknown word keeps tries",
        "short and repeated words keep tries",
        "repeated letters scored once per unmatched copy",
        "tile and key labels",
        "on-screen and physical keyboard",
        "reload preserves accepted guesses, drafts and deletions",
        "Daily and Practice drafts stay separate",
        "Enter fits the opening viewport with its touch target",
        "enter after help",
        "solved share grid without letters",
        "six misses show the answer",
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
  reports.flatMap((r) => r.findings),
  [],
);
console.log(
  `${receipts.length} Word guess journeys passed, including UI policy.`,
);
