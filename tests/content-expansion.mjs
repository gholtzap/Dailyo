import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import { ciWidths, ciColorSchemes } from "./ci-parts.mjs";
import { assertEditorialUI } from "./editorial-helpers.mjs";
import { visualSet, prepareVisual } from "../dist/games/visual-puzzles.js";
import {
  makeSet,
  puzzleDeck,
  preparePuzzles,
} from "../dist/games/rot-puzzles.js";
import { makeBoard } from "../dist/games/board-factory.js";
import {
  openingGroups,
  groupChallenges,
} from "../dist/games/boards/group-challenges.js";
import { rareTriviaCategories } from "../dist/games/rare-data.js";
import {
  rareDeck,
  rareExpandedPracticePrefix,
} from "../dist/games/rare-state.js";
import { prepareExtra, extraPuzzle } from "../dist/games/extra-puzzles.js";
import { quizDeck } from "../dist/daily/puzzles.js";

const base = process.env.TRAINROT_TEST_URL ?? "http://127.0.0.1:4173";
const output = "test-results/content-expansion";
const group = process.argv
  .find((arg) => arg.startsWith("--ci-group="))
  ?.slice("--ci-group=".length);
assert.ok(
  !group || ["photos", "boards", "knowledge"].includes(group),
  "Unknown content group",
);
const selected = (name) => !group || group === name;
const part = process.argv.slice(2).map(encodeURIComponent).join("-") || "all";
const read = async (name) => JSON.parse(await fs.readFile(name, "utf8"));
const data = async (game) => read(`dist/games/data/${game}.json`);
const policy = await read("ui-policy.json");
await fs.mkdir(output, { recursive: true });
const reports = [],
  receipts = [];
let activePage, activeErrors;
const browser = await chromium.launch();
const chooseSeed = (make, accept) => {
  for (let n = 0; n < 10000; n++) {
    const seed = `practice:bank-${n}`,
      puzzle = make(seed);
    if (accept(puzzle)) return { seed, puzzle };
  }
  throw new Error("No seed exercises the expanded bank");
};
const originalWords = new Set(
  (await read("scripts/word-board-prefix.json")).flat(),
);
const newGroups = new Set(
  [...openingGroups, ...groupChallenges.flat()].map((g) => g.name),
);
const years = preparePuzzles("yearrot", await data("yearrot"));
const oldEvents = new Set(years.items.slice(0, 200).map((r) => r[1]));
try {
  for (const width of ciWidths([390, 1440]))
    for (const colorScheme of ciColorSchemes()) {
      const context = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 1000 },
        colorScheme,
        reducedMotion: "reduce",
      });
      await context.route("**/api/daily-score", (route) =>
        route.fulfill({ status: 404 }),
      );
      const page = await context.newPage(),
        errors = [];
      activePage = page;
      activeErrors = errors;
      page.setDefaultTimeout(10000);
      page.on("pageerror", (error) => errors.push(error.message));
      await page.clock.setFixedTime(new Date("2026-12-01T17:00:00Z"));
      await page.goto(`${base}/games/data/WORDNET-LICENSE.txt`);
      const inspect = async (game, state, lint = false) => {
        await assertEditorialUI(page);
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
          `${game} ${state}: overflow`,
        );
        assert.equal(
          await page.evaluate(
            () => getComputedStyle(document.documentElement).colorScheme,
          ),
          "dark",
        );
        if (lint)
          reports.push({
            game,
            state,
            width,
            colorScheme,
            ...(await checkPage(page, policy)),
          });
        await page.screenshot({
          path: `${output}/${game}-${width}-${colorScheme}-${state}.png`,
          fullPage: true,
        });
      };
      const practice = async (
        game,
        seed,
        difficulty = "standard",
        board = false,
      ) => {
        await page.evaluate(
          ({ game, seed, difficulty, board }) => {
            const key = `dailyo:${game}:v1:`;
            localStorage.setItem(
              key + "mode",
              board ? "practice" : JSON.stringify("practice"),
            );
            localStorage.setItem(
              key + "difficulty",
              JSON.stringify(difficulty),
            );
            localStorage.setItem(
              key +
                (difficulty === "standard"
                  ? "practice"
                  : `practice:${difficulty}`),
              JSON.stringify({
                seed,
                ...(game === "rare"
                  ? {
                      state: {
                        phase: "playing",
                        results: [],
                        deadline: Date.now() + 25000,
                        draft: "",
                        notice: "",
                      },
                    }
                  : {}),
              }),
            );
          },
          { game, seed, difficulty, board },
        );
        await page.goto(`${base}/${game}/?practice=1`);
      };

      for (const game of selected("photos")
        ? ["skyrot", "skylinerot", "zoomrot", "orderrot"]
        : []) {
        const rows = prepareVisual(game, await data(game));
        const newIds = new Set(
          rows
            .slice(game === "orderrot" ? 40 : game === "zoomrot" ? 68 : 60)
            .map((r) => r.id),
        );
        const { seed, puzzle } = chooseSeed(
          (s) => visualSet(game, rows, s, false, 0, "hard"),
          (qs) => qs.every((q) => newIds.has(q.item.id)),
        );
        await practice(game, seed, "hard");
        await page.locator("#question-title").waitFor();
        if (game !== "orderrot")
          await page
            .locator(".visual-viewport img")
            .evaluate((img) => img.decode());
        await inspect(game, "playing", true);
        for (const [index, q] of puzzle.entries()) {
          if (game === "orderrot") {
            const order = q.tiles.toSorted((a, b) => a.value - b.value);
            for (let target = 0; target < order.length; target++) {
              const position = () =>
                page
                  .locator(".visual-order li")
                  .evaluateAll(
                    (rows, name) =>
                      rows.findIndex(
                        (row) => row.firstChild.textContent === name,
                      ),
                    order[target].name,
                  );
              while ((await position()) > target)
                await page
                  .getByRole("button", {
                    name: `Move ${order[target].name} up`,
                    exact: true,
                  })
                  .click();
            }
            await page
              .getByRole("button", { name: "Check order", exact: true })
              .click();
          } else {
            assert.deepEqual(
              new Set(await page.locator(".visual-choice").allTextContents()),
              new Set(q.options.map((o) => o.name)),
            );
            await page
              .getByRole("button", { name: q.item.name, exact: true })
              .click();
          }
          assert.match(
            await page.locator("#visual-feedback").textContent(),
            /100 \/ 100/,
          );
          if (index === 0) await inspect(game, "correct");
          await page
            .getByRole("button", {
              name: index === 4 ? "See results" : "Next",
              exact: true,
            })
            .click();
        }
        assert.equal(
          await page.locator("#question-title").textContent(),
          "500 / 500 points",
        );
        await inspect(game, "complete", true);
        await page.reload();
        await page
          .getByRole("heading", { name: "500 / 500 points", exact: true })
          .waitFor();
        receipts.push({
          game,
          width,
          colorScheme,
          seed,
          ids: puzzle.map((q) => q.item.id),
          result: "500 / 500",
        });
      }

      for (const game of selected("boards")
        ? ["wordgrid", "crossword", "groups"]
        : []) {
        const { seed, puzzle } = chooseSeed(
          (s) => makeBoard(game, s),
          (p) =>
            game === "groups"
              ? p.groups.every((g) => newGroups.has(g.name))
              : (
                  p.words ??
                  p.clues.map((c) => c.cells.map((i) => p.solution[i]).join(""))
                ).some((word) => !originalWords.has(word)),
        );
        await practice(game, seed, "standard", true);
        await page.locator(".puzzle-grid").waitFor();
        await inspect(game, "playing", true);
        if (game === "groups")
          for (const group of puzzle.groups) {
            for (const word of group.words)
              await page
                .locator(`[data-cell="${puzzle.items.indexOf(word)}"]`)
                .click();
            await page
              .getByRole("button", { name: "Submit group", exact: true })
              .click();
          }
        if (game === "crossword")
          for (let i = 0; i < 25; i++)
            if (puzzle.solution[i] !== "#")
              await page.locator(`[data-cell="${i}"]`).fill(puzzle.solution[i]);
        if (game === "wordgrid")
          for (let i = 0; i < 25; i++)
            if (puzzle.solution[i] !== "#") {
              const cell = page.locator(`[data-cell="${i}"]`);
              if (
                (await cell.getAttribute("data-value")) === puzzle.solution[i]
              )
                continue;
              const cells = await page
                .locator("[data-cell]")
                .evaluateAll((nodes) =>
                  nodes.map((n) => ({
                    i: Number(n.dataset.cell),
                    value: n.dataset.value,
                    disabled: n.disabled,
                  })),
                );
              const other = cells.find(
                (c) =>
                  !c.disabled && c.i !== i && c.value === puzzle.solution[i],
              );
              assert.ok(other);
              await cell.click();
              await page.locator(`[data-cell="${other.i}"]`).click();
            }
        await page
          .locator("#puzzle-title")
          .filter({ hasText: "Solved" })
          .waitFor();
        await inspect(game, "solved", true);
        await page.reload();
        await page
          .locator("#puzzle-title")
          .filter({ hasText: "Solved" })
          .waitFor();
        receipts.push({ game, width, colorScheme, seed, result: "Solved" });
      }

      if (selected("knowledge")) {
        const rare = chooseSeed(
          (s) => rareDeck(s.replace("practice:", rareExpandedPracticePrefix)),
          (deck) =>
            deck.some((c) => rareTriviaCategories.some((t) => t.id === c.id)),
        );
        rare.seed = rare.seed.replace("practice:", rareExpandedPracticePrefix);
        await practice("rare", rare.seed);
        await page
          .getByRole("textbox", { name: "Your answer", exact: true })
          .waitFor();
        await inspect("rare", "playing", true);
        let total = 0;
        for (const [index, category] of rare.puzzle.entries()) {
          assert.equal(
            await page.locator("#rare-title").textContent(),
            category.prompt,
          );
          const answer = category.answers.toSorted(
            (a, b) => b.points - a.points,
          )[0];
          total += answer.points;
          await page
            .getByRole("textbox", { name: "Your answer", exact: true })
            .fill(answer.aliases[0] ?? answer.name);
          await page
            .getByRole("textbox", { name: "Your answer", exact: true })
            .press("Enter");
          assert.match(
            await page.locator(".rare-award").textContent(),
            new RegExp(`${answer.points}`),
          );
          await page
            .getByRole("button", {
              name: index === 6 ? "Surface" : "Dive deeper",
              exact: true,
            })
            .click();
        }
        assert.equal(
          await page.locator(".rare-final-score").textContent(),
          `${total} / 700 points`,
        );
        await inspect("rare", "complete", true);
        await page.reload();
        await page
          .locator(".rare-final-score")
          .filter({ hasText: `${total} / 700 points` })
          .waitFor();
        receipts.push({
          game: "rare",
          width,
          colorScheme,
          seed: rare.seed,
          result: total,
        });

        const clueRows = await data("cluerot"),
          clues = prepareExtra("cluerot", clueRows);
        const oldClues = new Set(clueRows.slice(0, 72).map((r) => r[0]));
        const clue = chooseSeed(
          (s) => extraPuzzle("cluerot", clues, s),
          (p) => !oldClues.has(p.answer),
        );
        await page.evaluate(
          (token) =>
            localStorage.setItem(
              "dailyo:cluerot:v1:practice",
              JSON.stringify({ token }),
            ),
          clue.seed,
        );
        await page.goto(`${base}/cluerot/?practice=1`);
        await page.getByLabel("Your guess").waitFor();
        await inspect("cluerot", "playing", true);
        await page.getByLabel("Your guess").fill(clue.puzzle.answer);
        await page.getByLabel("Your guess").press("Enter");
        await page
          .locator("#extra-title")
          .filter({ hasText: "1 clue" })
          .waitFor();
        await inspect("cluerot", "complete", true);
        await page.reload();
        await page
          .locator("#extra-title")
          .filter({ hasText: "1 clue" })
          .waitFor();
        receipts.push({
          game: "cluerot",
          width,
          colorScheme,
          seed: clue.seed,
          answer: clue.puzzle.answer,
        });

        const timeline = chooseSeed(
          (s) => makeSet("yearrot", years, s),
          (qs) => qs.every((q) => !oldEvents.has(q.event[1])),
        );
        await practice("yearrot", timeline.seed);
        await page.locator("#round-title").waitFor();
        await inspect("yearrot", "playing", true);
        for (const [index, q] of timeline.puzzle.entries()) {
          await page
            .locator(".rot-slot")
            .nth(q.timeline.filter(([year]) => year < q.event[0]).length)
            .click();
          await page
            .getByRole("button", {
              name: index === 4 ? "See results" : "Next",
              exact: true,
            })
            .click();
        }
        await page
          .getByRole("heading", { name: "5 out of 5", exact: true })
          .waitFor();
        await inspect("yearrot", "complete", true);
        await page.reload();
        await page
          .getByRole("heading", { name: "5 out of 5", exact: true })
          .waitFor();
        receipts.push({
          game: "yearrot",
          width,
          colorScheme,
          seed: timeline.seed,
          result: "5 out of 5",
        });

        const words = await data("vocabulary"),
          deck = quizDeck(words, "vocabulary", "2026-12-01");
        assert.ok(deck.some((word) => words.indexOf(word) >= 122));
        await page.goto(`${base}/vocabulary/`);
        for (const [index, word] of deck.entries()) {
          await page
            .locator(".vocabulary-word")
            .filter({ hasText: word.id })
            .waitFor();
          if (index === 0) await inspect("vocabulary", "playing", true);
          await page
            .getByRole("button", { name: word.name, exact: true })
            .click();
          await page
            .getByRole("button", {
              name: index === 4 ? "See results" : "Next",
              exact: true,
            })
            .click();
        }
        await inspect("vocabulary", "complete", true);
        assert.match(
          await page.locator("#quiz").textContent(),
          /5 out of 5|5 of 5|5 correct/,
        );
        receipts.push({
          game: "vocabulary",
          width,
          colorScheme,
          words: deck.map((w) => w.id),
        });

        // Rush must use the number of distinct years, including its last partial
        // five-question batch and the first question after wrapping the deck.
        const run = "content-expansion",
          seed = `rush:yearrot:2026-12-01:${run}`,
          count = puzzleDeck("yearrot", years, seed).length;
        for (const round of [count - 1, count]) {
          const position = round % count,
            index = position % 5;
          const q = makeSet("yearrot", years, seed, position - index)[index];
          await page.goto(`${base}/games/data/WORDNET-LICENSE.txt`);
          await page.evaluate((src) => {
            const frame = document.createElement("iframe");
            frame.title = "Timeline Rush";
            frame.src = src;
            document.body.replaceChildren(frame);
          }, `/yearrot/?rush=${round}&date=2026-12-01&run=${run}`);
          const frame = page.frameLocator("iframe");
          await frame
            .locator("#round-title")
            .filter({ hasText: q.event[1] })
            .waitFor();
          await frame
            .locator(".rot-slot")
            .nth(q.timeline.filter(([year]) => year < q.event[0]).length)
            .click();
          assert.match(
            await frame.locator("#rot-verdict").textContent(),
            /Correct/,
          );
        }
      }
      assert.deepEqual(errors, []);
      console.log(
        "CONTENT_EXPANSION_COVERAGE " +
          JSON.stringify({
            width,
            colorScheme,
            group: group ?? "all",
            games: receipts
              .filter((r) => r.width === width && r.colorScheme === colorScheme)
              .map((r) => r.game),
            rushWrap: selected("knowledge"),
          }),
      );
      await context.close();
      console.log(
        `${width}px ${colorScheme} preference: ${group ?? "all"} content journeys passed`,
      );
    }
} catch (error) {
  if (activePage && !activePage.isClosed()) {
    await activePage.screenshot({
      path: `${output}/failure-${part}.png`,
      fullPage: true,
    });
    await fs.writeFile(
      `${output}/failure-${part}.json`,
      JSON.stringify(
        {
          url: activePage.url(),
          body: await activePage.locator("body").innerText(),
          errors: activeErrors,
        },
        null,
        2,
      ),
    );
  }
  throw error;
} finally {
  await browser.close();
  await fs.writeFile(
    `${output}/receipt-${part}.json`,
    JSON.stringify({ base, group: group ?? "all", receipts, reports }, null, 2),
  );
}
assert.deepEqual(
  reports.flatMap((r) => r.findings.filter((f) => f.status !== "unresolved")),
  [],
);
console.log(
  `${receipts.length} content journeys passed; ${reports.length} Lintapple states checked; unresolved checks retained in ${output}/receipt-${part}.json`,
);
