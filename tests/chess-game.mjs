import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import {
  base,
  collectErrors,
  tokenRgb,
  useLineup,
} from "./browser-helpers.mjs";
import { ciShared, ciWidths } from "./ci-parts.mjs";
import { assertEditorialUI } from "./editorial-helpers.mjs";
import { rushSeed } from "./rush-helpers.mjs";
import {
  findMove,
  isCheckmate,
  legalMoves,
  play,
  san,
  toUci,
} from "../dist/games/chess-rules.js";
import {
  chessSet,
  prepareChess,
  startPosition,
} from "../dist/games/chess-puzzles.js";

const out = "test-results/chess-game";
await fs.mkdir(out, { recursive: true });
const data = prepareChess(
  JSON.parse(await fs.readFile("dist/games/data/chessrot.json", "utf8")),
);
// The first date from December 2026 whose opening puzzle needs two moves.
let day = "2026-12-01";
for (let n = 1; ; n++) {
  day = `2026-12-${String(n).padStart(2, "0")}`;
  if (chessSet(data, day)[0].solution.length >= 3) break;
}
const daily = chessSet(data, day);
const now = new Date(`${day}T17:00:00Z`);
const receipts = [],
  reports = [];
const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
// Saves the state and checks it against the UI policy.
async function inspect(page, name) {
  reports.push({ state: name, ...(await checkPage(page, policy)) });
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
}
const browser = await chromium.launch();

const square = (scope, name) =>
  scope.locator(`.chess-board [data-square="${name}"]`);
async function tap(scope, uci) {
  await square(scope, uci.slice(0, 2)).click();
  await square(scope, uci.slice(2, 4)).click();
}
async function finishPromotion(scope, uci) {
  if (uci.length === 5)
    await scope
      .getByRole("group", { name: "Promote to" })
      .getByRole("button", {
        name: { q: "Queen", r: "Rook", b: "Bishop", n: "Knight" }[uci[4]],
        exact: true,
      })
      .click();
}
// Moves focus with the arrow keys, honouring the board's orientation.
async function keyTo(page, flip, target) {
  for (;;) {
    const at = await page.evaluate(
      () => document.activeElement?.getAttribute("data-square") ?? "",
    );
    assert.ok(at, "A board square has focus");
    if (at === target) return;
    const df = target.charCodeAt(0) - at.charCodeAt(0),
      dr = Number(target[1]) - Number(at[1]);
    const sign = flip ? -1 : 1;
    if (df)
      await page.keyboard.press(df * sign > 0 ? "ArrowRight" : "ArrowLeft");
    else await page.keyboard.press(dr * sign > 0 ? "ArrowUp" : "ArrowDown");
  }
}
async function drag(page, uci) {
  const from = await square(page, uci.slice(0, 2)).boundingBox();
  const to = await square(page, uci.slice(2, 4)).boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
    steps: 8,
  });
  await page.mouse.up();
}
// The solution must stay out of the page and out of request names during play.
// `scope` is a page, or a locator inside an embedded game.
async function assertNoLeak(scope, puzzle, requests) {
  const html =
    typeof scope.content === "function"
      ? await scope.content()
      : await scope.evaluate((n) => n.ownerDocument.documentElement.outerHTML);
  let position = startPosition(puzzle);
  for (const uci of puzzle.solution) {
    const move = findMove(position, uci);
    assert.ok(!html.includes(uci), `${uci} leaked into the page`);
    assert.ok(
      !html.includes(san(position, move)),
      `${san(position, move)} leaked into the page`,
    );
    position = play(position, move);
  }
  for (const url of requests)
    assert.ok(
      !puzzle.solution.some((uci) => url.includes(uci)) &&
        !url.includes(puzzle.id),
      `${url} names the puzzle or its answer`,
    );
}
const wrongMove = (puzzle) => {
  const start = startPosition(puzzle);
  return legalMoves(start)
    .map(toUci)
    .find(
      (uci) =>
        uci !== puzzle.solution[0] &&
        !isCheckmate(play(start, findMove(start, uci))),
    );
};
const pieceOn = async (page, name) =>
  (await square(page, name).getAttribute("aria-label")).replace(
    /, legal move$/,
    "",
  );

try {
  for (const width of ciWidths([390, 1440])) {
    const mobile = width < 600;
    const context = await browser.newContext({
      viewport: { width, height: mobile ? 844 : 1000 },
      colorScheme: "light",
      hasTouch: mobile,
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(now);
    const errors = collectErrors(page);
    const requests = [];
    page.on("request", (request) => requests.push(request.url()));
    await page.goto(`${base}/chessrot/`);
    await page.locator(".chess-board").waitFor();
    assert.equal(
      await page.locator(".game-progress").innerText(),
      `1 of ${daily.length}`,
    );
    // Puzzle 1, two moves by tapping: the opponent replies, and a reload keeps it.
    const first = daily[0];
    const start = startPosition(first);
    const side = start.turn === "w" ? "White" : "Black";
    await page.getByRole("heading", { name: `${side} to move` }).waitFor();
    assert.match(
      (await page
        .locator(".chess-square")
        .first()
        .getAttribute("data-square")) ?? "",
      start.turn === "w" ? /^a8$/ : /^h1$/,
      "The side to move plays up the board",
    );
    await assertNoLeak(page, first, requests);
    const moverSquare = first.solution[0].slice(0, 2);
    await square(page, moverSquare).click();
    assert.equal(
      await square(page, moverSquare).getAttribute("aria-selected"),
      "true",
    );
    const hinted = await page
      .locator(".chess-is-target, .chess-is-capture")
      .count();
    assert.equal(
      hinted,
      new Set(
        legalMoves(start)
          .filter((m) => toUci(m).startsWith(moverSquare))
          .map((m) => m.to),
      ).size,
      "Every legal destination of the selected piece is shown",
    );
    assert.match(
      await square(page, first.solution[0].slice(2, 4)).getAttribute(
        "aria-label",
      ),
      /, legal move$/,
    );
    await inspect(page, `${width}-selected`);
    await square(page, first.solution[0].slice(2, 4)).click();
    await page
      .getByText("Correct. Find the next move.", { exact: true })
      .waitFor();
    const reply = first.solution[1];
    const replied = await pieceOn(page, reply.slice(2, 4));
    assert.notEqual(replied, reply.slice(2, 4), "The reply has landed");
    await page.reload();
    await page.locator(".chess-board").waitFor();
    assert.equal(await pieceOn(page, reply.slice(2, 4)), replied);
    for (let i = 2; i < first.solution.length; i += 2)
      await tap(page, first.solution[i]);
    await page.locator("#chess-feedback", { hasText: "Solved" }).waitFor();
    await inspect(page, `${width}-solved`);
    await page.getByRole("button", { name: "Next", exact: true }).click();

    // Puzzle 2, a wrong move with the keyboard ends it and shows the solution.
    const second = daily[1];
    const wrong = wrongMove(second);
    const flip = startPosition(second).turn === "b";
    await page.locator(".chess-square[tabindex='0']").focus();
    await keyTo(page, flip, wrong.slice(0, 2));
    await page.keyboard.press("Enter");
    await keyTo(page, flip, wrong.slice(2, 4));
    await page.keyboard.press(wrong.length > 4 ? "Enter" : "Space");
    if (wrong.length > 4)
      await page
        .getByRole("button", {
          name: { q: "Queen", r: "Rook", b: "Bishop", n: "Knight" }[wrong[4]],
          exact: true,
        })
        .click();
    await page.locator("#chess-feedback", { hasText: "Missed" }).waitFor();
    assert.equal(
      await page
        .locator(".chess-lines dt")
        .allTextContents()
        .then((t) => t.join()),
      "Solution,You played",
    );
    await inspect(page, `${width}-missed`);
    await page.getByRole("button", { name: "Next", exact: true }).click();

    // Puzzle 3 by dragging pieces.
    const third = daily[2];
    await page.locator(".chess-board").waitFor();
    for (let i = 0; i < third.solution.length; i += 2) {
      if (i)
        await page
          .getByText("Correct. Find the next move.", { exact: true })
          .waitFor();
      await drag(page, third.solution[i]);
      if (third.solution[i].length > 4)
        await page
          .getByRole("button", {
            name: { q: "Queen", r: "Rook", b: "Bishop", n: "Knight" }[
              third.solution[i][4]
            ],
            exact: true,
          })
          .click();
    }
    await page.locator("#chess-feedback", { hasText: "Solved" }).waitFor();
    await page.getByRole("button", { name: "Next", exact: true }).click();

    // Puzzle 4: give up.
    await assertNoLeak(page, daily[3], requests);
    await page
      .getByRole("button", { name: "Show answer", exact: true })
      .click();
    await page
      .locator("#chess-feedback", { hasText: "Answer revealed" })
      .waitFor();
    await page
      .getByRole("button", { name: "See results", exact: true })
      .click();
    const total = `2 out of ${daily.length}`;
    await page.getByRole("heading", { name: total }).waitFor();
    assert.deepEqual(
      await page
        .locator(".chess-recap > li > details > summary > span:last-child")
        .allTextContents(),
      ["Solved", "Missed", "Solved", "Answer shown"],
    );
    await page.locator(".chess-recap > li > details > summary").nth(1).click();
    await inspect(page, `${width}-results`);
    await page
      .getByRole("button", { name: "Copy results", exact: true })
      .click();
    await page.getByText("Copied", { exact: true }).waitFor();
    const shared = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(
      shared,
      `Chess ${day}\n${total}\n🟩⬛🟩⬛\nhttps://trainrot.vercel.app/chessrot/`,
    );
    await assertEditorialUI(page);
    await page.reload();
    await page.getByRole("heading", { name: total }).waitFor();
    assert.deepEqual(errors, []);
    receipts.push({ width, day, puzzles: daily.map((p) => p.id), total });
    await context.close();
  }

  if (ciShared()) {
    // Practice: a promotion needs a choice, and Escape cancels the picker.
    let found;
    for (let n = 0; !found; n++)
      for (const level of ["easy", "standard", "hard"]) {
        const seed = `practice:promotion-${n}`;
        const set = chessSet(data, seed, { difficulty: level });
        if (set[0].solution[0].length > 4) {
          found = { seed, level, puzzle: set[0], set };
          break;
        }
      }
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      colorScheme: "dark",
      hasTouch: true,
    });
    const page = await context.newPage();
    const errors = collectErrors(page);
    const slot =
      found.level === "standard" ? "practice" : `practice:${found.level}`;
    await page.addInitScript(
      ({ slot, seed, level }) => {
        if (localStorage.getItem("dailyo:chessrot:v1:mode")) return;
        localStorage.setItem("dailyo:chessrot:v1:mode", '"practice"');
        localStorage.setItem(
          "dailyo:chessrot:v1:difficulty",
          JSON.stringify(level),
        );
        localStorage.setItem(
          `dailyo:chessrot:v1:${slot}`,
          JSON.stringify({
            seed,
            answers: Array.from({ length: 4 }, () => ({
              moves: [],
              revealed: false,
            })),
          }),
        );
      },
      { slot, seed: found.seed, level: found.level },
    );
    await page.goto(`${base}/chessrot/`);
    await page.locator(".chess-board").waitFor();
    assert.equal(await page.getByLabel("Difficulty").inputValue(), found.level);
    const promotion = found.puzzle.solution[0];
    await tap(page, promotion);
    const picker = page.getByRole("group", { name: "Promote to" });
    await picker.waitFor();
    assert.deepEqual(await picker.getByRole("button").allTextContents(), [
      "Queen",
      "Rook",
      "Bishop",
      "Knight",
      "Cancel",
    ]);
    await inspect(page, `390-promotion`);
    await page.keyboard.press("Escape");
    await picker.waitFor({ state: "hidden" });
    await tap(page, promotion);
    await picker
      .getByRole("button", {
        name: { q: "Queen", r: "Rook", b: "Bishop", n: "Knight" }[promotion[4]],
        exact: true,
      })
      .click();
    await page
      .locator("#chess-feedback, #chess-status")
      .filter({ hasText: /Solved|Correct/ })
      .first()
      .waitFor();
    await page.getByLabel("Difficulty").selectOption("hard");
    await page.locator(".chess-board").waitFor();
    assert.equal(await page.locator(".game-progress").innerText(), "1 of 4");
    // The page stays dark whatever the system prefers.
    assert.deepEqual(
      await page.evaluate(() => ({
        scheme: getComputedStyle(document.documentElement).colorScheme,
        background: getComputedStyle(document.body).backgroundColor,
      })),
      { scheme: "dark", background: tokenRgb("paper") },
    );
    assert.deepEqual(errors, []);
    await context.close();

    // Daily mix: a feed of only Chess plays the same four puzzles to a recap.
    const feed = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    const feedPage = await feed.newPage();
    await feedPage.clock.setFixedTime(now);
    await useLineup(feedPage, ["chessrot"]);
    const feedErrors = collectErrors(feedPage);
    await feedPage.goto(`${base}/daily/`);
    const child = feedPage.frameLocator('iframe[title="chessrot"]');
    await child.locator(".chess-board").waitFor();
    await assertNoLeak(child.locator("body"), daily[0], []);
    for (let round = 0; round < daily.length; round++) {
      await child
        .getByRole("button", { name: "Show answer", exact: true })
        .click();
      await child
        .getByRole("button", {
          name: round === daily.length - 1 ? "See results" : "Next",
          exact: true,
        })
        .click();
    }
    await feedPage
      .getByRole("button", { name: "See recap", exact: true })
      .click();
    await feedPage.getByRole("heading", { name: "Daily recap" }).waitFor();
    assert.match(
      await feedPage.locator("#feed-results li").innerText(),
      new RegExp(`Chess\\s+0 out of ${daily.length}`),
    );
    assert.deepEqual(feedErrors, []);
    await feed.close();

    // Rush: any checkmate solves a round; any other move ends the run.
    const rush = await browser.newContext({
      viewport: { width: 390, height: 844 },
      colorScheme: "light",
      hasTouch: true,
    });
    const rushPage = await rush.newPage();
    await rushPage.clock.install({ time: now });
    await rushPage.clock.pauseAt(new Date(+now + 1000));
    const rushErrors = collectErrors(rushPage);
    await rushPage.goto(`${base}/rush/chessrot/`);
    const frame = rushPage.frameLocator("iframe[title]:not([hidden])");
    await frame.locator(".chess-board").waitFor();
    const seed = await rushSeed(rushPage, "chessrot");
    const roundOne = chessSet(data, seed, { rush: 0 })[0];
    const rushStart = startPosition(roundOne);
    await frame
      .getByRole("heading", {
        name: `${rushStart.turn === "w" ? "White" : "Black"} mates in one`,
      })
      .waitFor();
    const mates = legalMoves(rushStart)
      .map(toUci)
      .filter((uci) => isCheckmate(play(rushStart, findMove(rushStart, uci))));
    const mate = mates.find((uci) => uci !== roundOne.solution[0]) ?? mates[0];
    console.log(
      "CHESS_RUSH_CASE " +
        JSON.stringify({ seed, mate, listed: roundOne.solution[0] }),
    );
    await tap(frame, mate);
    await finishPromotion(frame, mate);
    await frame.locator("#chess-feedback", { hasText: "Correct" }).waitFor();
    await rushPage.clock.runFor(600);
    await rushPage
      .locator("iframe[title][src*='rush=1']:not([hidden])")
      .waitFor();
    const roundTwo = chessSet(data, seed, { rush: 1 })[0];
    const next = rushPage.frameLocator("iframe[title][src*='rush=1']");
    await next.locator(".chess-board").waitFor();
    const missedMove = wrongMove(roundTwo);
    await tap(next, missedMove);
    await finishPromotion(next, missedMove);
    await next.locator("#chess-feedback", { hasText: "Missed" }).waitFor();
    await rushPage
      .getByRole("button", { name: "Keep answer", exact: true })
      .click();
    await rushPage.clock.resume();
    await inspect(rushPage, `390-rush-missed`);
    assert.deepEqual(rushErrors, []);
    receipts.push({ rush: { seed, mate, listed: roundOne.solution[0] } });
    await rush.close();

    // A saved opening with a promotion catches the input step random runs may miss.
    let promotionCase;
    for (let i = 0; i < 1000 && !promotionCase; i++) {
      const runId = `00000000-0000-4000-8000-${i.toString(16).padStart(12, "0")}`;
      const seed = `rush:chessrot:${day}:${runId}`;
      const puzzle = chessSet(data, seed, { rush: 0 })[0],
        position = startPosition(puzzle);
      const mate = legalMoves(position)
        .map(toUci)
        .find(
          (uci) =>
            uci.length === 5 &&
            isCheckmate(play(position, findMove(position, uci))),
        );
      if (mate) promotionCase = { runId, mate };
    }
    assert.ok(promotionCase, "The Rush bank retains a promotion-mate control");
    const promotionContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    const promotionPage = await promotionContext.newPage(),
      promotionErrors = collectErrors(promotionPage);
    await promotionPage.clock.install({ time: now });
    await promotionPage.clock.pauseAt(new Date(+now + 1000));
    await promotionPage.addInitScript(
      ({ day, runId }) => {
        const key = "dailyo:rush:run:chessrot";
        if (!sessionStorage.getItem(key))
          sessionStorage.setItem(
            key,
            JSON.stringify({
              date: day,
              games: "chessrot",
              runId,
              index: 0,
              round: 0,
              remaining: 0,
              scores: [0],
              streak: 0,
            }),
          );
      },
      { day, runId: promotionCase.runId },
    );
    await promotionPage.goto(`${base}/rush/chessrot/`);
    const promotionFrame = promotionPage.frameLocator(
      'iframe[title="chessrot"]',
    );
    await promotionFrame.locator(".chess-board").waitFor();
    await tap(promotionFrame, promotionCase.mate);
    await promotionFrame.getByRole("group", { name: "Promote to" }).waitFor();
    await finishPromotion(promotionFrame, promotionCase.mate);
    await promotionFrame
      .locator("#chess-feedback", { hasText: "Correct" })
      .waitFor();
    assert.deepEqual(promotionErrors, []);
    receipts.push({ promotionRush: promotionCase });
    await promotionContext.close();
  }
} finally {
  await browser.close();
  await fs.writeFile(
    `${out}/receipt${process.argv.slice(2).join("")}.json`,
    JSON.stringify({ base, receipts, reports }, null, 2),
  );
}
assert.deepEqual(
  reports.flatMap((r) =>
    r.findings
      .filter((f) => f.status !== "unresolved")
      .map((f) => ({ state: r.state, ...f })),
  ),
  [],
);
console.log(`Chess: daily, practice, promotion and Rush passed (${base})`);
