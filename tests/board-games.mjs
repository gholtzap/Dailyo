import { ciWidths } from "./ci-parts.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { checkPage } from "lintapple";
import { boardGames } from "../dist/games/board-catalog.js";
import { makeBoard } from "../dist/games/board-factory.js";
import {
  base,
  tokenColor,
  tokenRgb,
  collectErrors,
} from "./browser-helpers.mjs";
const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
const output = "test-results/board-games";
await fs.mkdir(output, { recursive: true });
const reports = [],
  receipts = [];
const safari = process.argv.includes("--webkit");
const browser = await (safari ? webkit : chromium).launch();
const only = process.argv.find((a) => a.startsWith("--game="))?.split("=")[1];
async function solve(page, puzzle) {
  // Leave the Help button before using the game's global typing shortcut.
  if (puzzle.kind === "hive" || puzzle.kind === "wordguess")
    await page
      .locator(puzzle.kind === "hive" ? ".hive-entry" : ".wordguess-grid")
      .click();
  if (puzzle.kind === "hive")
    for (const word of puzzle.answers) {
      await page.keyboard.type(word.toLowerCase());
      await page.keyboard.press("Enter");
    }
  if (puzzle.kind === "wordguess") {
    await page.keyboard.type(puzzle.answer.toLowerCase());
    await page.keyboard.press("Enter");
  }
  if (puzzle.kind === "balance")
    for (let i = 0; i < 36; i++)
      if (!puzzle.initial[i]) {
        await page.locator(`[data-cell="${i}"]`).click();
        if (puzzle.solution[i] === "R")
          await page.locator(`[data-cell="${i}"]`).click();
      }
  if (puzzle.kind === "sudoku")
    for (let i = 0; i < 36; i++)
      if (!puzzle.initial[i]) {
        const cell = page.locator(`[data-cell="${i}"]`);
        await cell.focus();
        await cell.press(puzzle.solution[i]);
        assert.equal(
          await cell.inputValue(),
          puzzle.solution[i],
          `Sudoku cell ${i}`,
        );
      }
  if (puzzle.kind === "groups")
    for (const group of puzzle.groups) {
      for (const word of group.words)
        await page
          .locator(`[data-cell="${puzzle.items.indexOf(word)}"]`)
          .click();
      await page
        .getByRole("button", { name: "Submit group", exact: true })
        .click();
    }
  if (puzzle.kind === "crossword")
    for (let i = 0; i < puzzle.solution.length; i++)
      if (puzzle.solution[i] !== "#")
        await page.locator(`[data-cell="${i}"]`).fill(puzzle.solution[i]);
  if (puzzle.kind === "wordgrid") {
    for (let i = 0; i < 25; i++)
      if (puzzle.solution[i] !== "#") {
        const cell = page.locator(`[data-cell="${i}"]`);
        if ((await cell.getAttribute("data-value")) === puzzle.solution[i])
          continue;
        const cells = await page.locator("[data-cell]").evaluateAll((ns) =>
          ns.map((n) => ({
            i: Number(n.dataset.cell),
            v: n.dataset.value,
            disabled: n.disabled,
          })),
        );
        const other = cells.find(
          (c) => !c.disabled && c.i !== i && c.v === puzzle.solution[i],
        );
        assert.ok(other);
        await cell.click();
        await page.locator(`[data-cell="${other.i}"]`).click();
      }
  }

  if (puzzle.kind === "crowns")
    for (const cell of puzzle.solution)
      await page.locator(`[data-cell="${cell}"]`).click();
  if (puzzle.kind === "path")
    for (const cell of puzzle.solution)
      await page.locator(`[data-cell="${cell}"]`).click();
}
try {
  for (const game of boardGames.filter((g) => !only || g.id === only))
    for (const viewport of policy.viewports.filter((v) =>
      ciWidths([390, 1440]).includes(v.width),
    ))
      for (const colorScheme of ["light", "dark"]) {
        const context = await browser.newContext({
          viewport,
          colorScheme,
          hasTouch: viewport.width === 390,
          permissions: safari ? [] : ["clipboard-read", "clipboard-write"],
        });
        const page = await context.newPage();
        const errors = collectErrors(page);
        const requests = [];
        page.on("request", (request) =>
          requests.push(new URL(request.url()).pathname),
        );
        page.setDefaultTimeout(10000);
        const day = game.id === "groups" ? "2026-12-02" : "2026-11-26";
        await page.clock.setFixedTime(new Date(day + "T17:00:00Z"));
        await page.goto(`${base}/${game.id}/`);
        await page.locator(".puzzle-grid").waitFor();
        for (const [bank, games] of [
          ["word-board-data", ["wordgrid", "crossword"]],
          ["hive-data", ["hive"]],
          ["wordguess-answers", ["wordguess"]],
        ])
          assert.equal(
            requests.includes(`/games/boards/${bank}.js`),
            games.includes(game.id),
            `${game.id} loads only its own word bank`,
          );
        assert.equal(
          await page.evaluate(
            () => getComputedStyle(document.documentElement).colorScheme,
          ),
          "dark",
        );
        assert.equal(
          await page
            .locator('meta[name="theme-color"]')
            .getAttribute("content"),
          tokenColor("paper"),
        );
        const inspect = async (state) => {
          reports.push({
            game: game.id,
            viewport,
            colorScheme,
            state,
            ...(await checkPage(page, policy)),
          });
          await page.screenshot({
            path: `${output}/${game.id}-${viewport.width}-${colorScheme}-${state}.png`,
            fullPage: true,
          });
        };
        assert.ok(
          (await page.locator(".puzzle-grid").boundingBox()).width <= 480,
        );
        await inspect("opening");
        await page
          .getByRole("button", { name: "How to play", exact: true })
          .press("Enter");
        await page.getByRole("dialog").waitFor();
        await inspect("help");
        const dialogPaint = await page.getByRole("dialog").evaluate((node) => ({
          foreground: getComputedStyle(node).color,
          background: getComputedStyle(node).backgroundColor,
        }));
        assert.deepEqual(dialogPaint, {
          foreground: tokenRgb("ink"),
          background: tokenRgb("panel"),
        });

        await page.keyboard.press("Escape");
        await page.waitForFunction(() => document.activeElement?.id === "help");
        const puzzle = makeBoard(game.id, day);
        if (puzzle.kind === "crossword") {
          const activeClue = page.locator("#crossword-active-clue");
          const down = puzzle.clues.find((c) => c.direction === "Down");
          const across = puzzle.clues.find((c) => c.direction === "Across");
          const choose = (clue) =>
            page.getByRole("button", {
              name: `${clue.number}. ${clue.text}`,
              exact: true,
            });
          const expectWord = async (clue, cell) => {
            assert.equal(
              await activeClue.innerText(),
              `${clue.number} ${clue.direction}\n${clue.text}`,
            );
            assert.deepEqual(
              await page
                .locator(".puzzle-input.is-current-word")
                .evaluateAll((nodes) =>
                  nodes.map((n) => Number(n.dataset.cell)),
                ),
              clue.cells,
            );
            assert.equal(
              await page
                .locator(".puzzle-input.is-current-cell")
                .getAttribute("data-cell"),
              String(cell),
            );
            assert.equal(
              await choose(clue).getAttribute("aria-pressed"),
              "true",
            );
          };
          await expectWord(across, 0);
          const widest = await page
            .locator(".crossword-grid .puzzle-input")
            .first()
            .evaluate((input) => {
              const previous = input.value;
              input.value = "W";
              const widths = [input.scrollWidth, input.clientWidth];
              input.value = previous;
              return widths;
            });
          assert.ok(
            widest[0] <= widest[1],
            `A crossword cell must fit the letter W: ${widest}`,
          );
          await page.evaluate(() => scrollTo(0, 0));
          const check = await page
            .getByRole("button", { name: "Check answers" })
            .boundingBox();
          assert.ok(
            check.y + check.height <= viewport.height,
            `Crossword checking must fit the ${viewport.width}px opening viewport`,
          );
          if (viewport.width === 390) {
            await page.setViewportSize({ width: 320, height: viewport.height });
            const clippedLabels = await page
              .locator(".crossword-layout .rot-actions button")
              .evaluateAll((buttons) =>
                buttons
                  .filter((button) => {
                    const text = document.createRange();
                    text.selectNodeContents(button);
                    return (
                      text.getBoundingClientRect().right >
                      button.getBoundingClientRect().right - 8
                    );
                  })
                  .map((button) => button.textContent),
              );
            assert.deepEqual(
              clippedLabels,
              [],
              "Crossword actions must fit on narrow phones",
            );
            await page.setViewportSize(viewport);
          }
          await choose(down).click();
          await expectWord(down, 0);
          await page.keyboard.press(puzzle.solution[0]);
          await expectWord(down, 5);
          assert.equal(
            await page.evaluate(() => document.activeElement.dataset.cell),
            "5",
          );
          await choose(across).click();
          await expectWord(across, 0);
          await page.keyboard.press("ArrowRight");
          await expectWord(across, 1);
          await page.locator('[data-cell="0"]').focus();
          await page.keyboard.press("ArrowDown");
          await expectWord(down, 5);
          await page.getByRole("button", { name: "Undo", exact: true }).click();
          assert.equal(await page.locator('[data-cell="0"]').inputValue(), "");
          await expectWord(down, 5);
          const wrong = puzzle.solution[0] === "X" ? "Z" : "X";
          await page.locator('[data-cell="0"]').fill(wrong);
          await page.getByRole("button", { name: "Check answers" }).click();
          const marked = page.locator('[data-cell="0"]');
          assert.equal(await marked.getAttribute("aria-invalid"), "true");
          assert.equal(
            await marked.evaluate((n) => getComputedStyle(n).backgroundColor),
            tokenRgb("candy-red"),
          );
          await inspect("crossword-wrong-selected-word");
          await page
            .getByRole("button", { name: "Restart", exact: true })
            .click();
          await expectWord(across, 0);
          await page
            .getByRole("button", { name: "Practice", exact: true })
            .click();
          assert.match(await activeClue.innerText(), /^1 Across/);
          await page
            .getByRole("button", { name: "Daily", exact: true })
            .click();
          await expectWord(across, 0);
        }
        if (puzzle.kind === "sudoku") {
          await page.evaluate(() => scrollTo(0, 0));
          const actions = await page.locator(".rot-actions").boundingBox();
          assert.ok(
            actions.y + actions.height <= Math.min(viewport.height, 900),
            "Sudoku checking and Restart must fit the opening viewport",
          );
          const index = puzzle.initial.findIndex((v) => !v);
          const cell = page.locator(`[data-cell="${index}"]`);
          await cell.hover();
          assert.equal(
            await page.locator(".sudoku-grid [role=tooltip]:visible").count(),
            0,
            "Hovering a Sudoku square must leave the board unobstructed",
          );
          await cell.focus();
          assert.equal(
            await page.locator(".sudoku-grid [role=tooltip]:visible").count(),
            0,
            "Keyboard focus must leave the board unobstructed",
          );
          assert.equal(
            await cell.getAttribute("aria-label"),
            `Row ${Math.floor(index / 6) + 1}, column ${(index % 6) + 1}, empty`,
          );
          await cell.click();
          assert.equal(
            await page.locator(".sudoku-grid [role=tooltip]:visible").count(),
            0,
            "Selecting a Sudoku square must leave the board unobstructed",
          );
          await page
            .getByRole("button", {
              name: `Place ${puzzle.solution[index]}`,
              exact: true,
            })
            .click();
          const paint = () =>
            cell.evaluate((n) => ({
              background: getComputedStyle(n).backgroundColor,
              foreground: getComputedStyle(n).color,
            }));
          assert.equal(await cell.getAttribute("aria-current"), "true");
          assert.deepEqual(await paint(), {
            background: tokenRgb("action"),
            foreground: tokenRgb("action-ink"),
          });
          await inspect("sudoku-selected-digit");
          await cell.press(String((Number(puzzle.solution[index]) % 6) + 1));
          await page.getByRole("button", { name: "Check answers" }).click();
          assert.equal(
            await page.locator(".rot-feedback").innerText(),
            `1 square is wrong. ${puzzle.initial.filter((v) => !v).length - 1} still empty.`,
          );
          assert.equal(await page.locator(".sudoku-cell.is-wrong").count(), 1);
          await cell.click();
          await page.mouse.move(viewport.width - 4, 4);
          await page.waitForTimeout(500);
          assert.match(await cell.getAttribute("aria-label"), /, wrong$/);
          assert.equal(await cell.getAttribute("aria-current"), "true");
          assert.deepEqual(await paint(), {
            background: tokenRgb("candy-red"),
            foreground: tokenRgb("error-ink"),
          });
          assert.equal(
            await cell.evaluate((n) => getComputedStyle(n).outlineColor),
            tokenRgb("accent"),
          );
          await inspect("sudoku-selected-mistake");
          await page
            .getByRole("button", { name: "Restart", exact: true })
            .click();
          const keptFocus = await page.evaluate(async () => {
            const dialog = document.querySelector("#help-dialog");
            const cell = document.querySelector(".sudoku-cell:not(:disabled)");
            const closed = new Promise((resolve) =>
              dialog.addEventListener("close", resolve, { once: true }),
            );
            dialog.showModal();
            dialog.close();
            cell.focus();
            await closed;
            return document.activeElement === cell;
          });
          assert.equal(
            keptFocus,
            true,
            "A queued Help close event must not steal the player's new cell focus",
          );
        }

        if (puzzle.kind === "path") {
          await page.locator(`[data-cell="${puzzle.solution[1]}"]`).click();
          assert.match(
            await page.locator(".puzzle-progress").textContent(),
            /^0 of/,
          );
          const start = page.locator(`[data-cell="${puzzle.solution[0]}"]`);
          await start.scrollIntoViewIfNeeded();
          const box = await start.boundingBox();
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.mouse.down();
          const savedPath = () =>
            page.evaluate(
              (day) => localStorage.getItem(`dailyo:path:v1:daily:${day}`),
              day,
            );
          const before = await savedPath();
          for (let i = 0; i < 20; i++)
            await page.mouse.move(
              box.x + box.width / 2 + (i % 2),
              box.y + box.height / 2,
            );
          await page.mouse.up();
          assert.equal(
            await savedPath(),
            before,
            "Moving within the endpoint must not save or count moves",
          );
          await page.getByRole("button", { name: "Undo", exact: true }).click();
          await page.locator(`[data-cell="${puzzle.solution[0]}"]`).focus();
          await page.keyboard.press("Enter");
          await page.reload();
          await page.locator(".puzzle-grid").waitFor();
          assert.match(
            await page.locator(".puzzle-progress").textContent(),
            /^1 of/,
          );
          await page.getByRole("button", { name: "Undo", exact: true }).click();
        }
        // Letter hive's result is the rank; every word found is Complete.
        const solvedTitle = puzzle.kind === "hive" ? "Complete" : "Solved";
        await solve(page, puzzle);
        await page
          .locator("#puzzle-title")
          .filter({ hasText: solvedTitle })
          .waitFor();
        const finishedSave = await page.evaluate(
          ({ game, day }) =>
            JSON.parse(localStorage.getItem(`dailyo:${game}:v1:daily:${day}`)),
          { game: game.id, day },
        );
        if (puzzle.kind === "groups")
          assert.equal(
            finishedSave.state.history.length,
            4,
            "Groups must retain the guesses used to restore its result",
          );
        else
          assert.deepEqual(
            finishedSave.state.history,
            [],
            "Finished saves must omit unusable undo snapshots",
          );
        if (puzzle.kind === "crossword") {
          assert.equal(await page.locator("#crossword-active-clue").count(), 0);
          assert.equal(await page.locator(".is-current-word").count(), 0);
        }
        await inspect("solved");
        await page.reload();
        await page
          .locator("#puzzle-title")
          .filter({ hasText: solvedTitle })
          .waitFor();
        if (safari)
          await page.evaluate(() =>
            Object.defineProperty(navigator, "clipboard", { value: undefined }),
          );
        await page
          .getByRole("button", { name: "Copy results", exact: true })
          .click();
        if (safari)
          assert.match(
            await page
              .getByRole("textbox", { name: "Results to copy" })
              .inputValue(),
            new RegExp(`dailyo · ${game.name}`),
          );
        else
          assert.match(
            await page.evaluate(() => navigator.clipboard.readText()),
            new RegExp(`dailyo · ${game.name}`),
          );
        await page
          .getByRole("button", { name: "Play practice", exact: true })
          .click();
        await page.locator(".puzzle-grid").waitFor();
        await inspect("practice");
        await page.reload();
        await page.locator(".puzzle-grid").waitFor();
        assert.equal(
          await page
            .getByRole("button", { name: "Practice", exact: true })
            .getAttribute("aria-pressed"),
          "true",
        );

        await page.locator(".puzzle-assistance summary").click();
        await page
          .getByRole("button", {
            name: puzzle.kind === "hive" ? "Show missed words" : "Show answer",
            exact: true,
          })
          .click();
        await page
          .locator("#puzzle-title")
          .filter({
            hasText: puzzle.kind === "hive" ? "Starting" : "Answer shown",
          })
          .waitFor();
        await inspect("revealed");
        await page
          .getByRole("button", { name: "New puzzle", exact: true })
          .click();
        await page.locator(".puzzle-grid").waitFor();
        await page.getByRole("button", { name: "Daily", exact: true }).click();
        await page
          .locator("#puzzle-title")
          .filter({ hasText: solvedTitle })
          .waitFor();
        await page.clock.setFixedTime(new Date("2026-11-27T17:00:00Z"));
        await page.evaluate(() =>
          document.dispatchEvent(new Event("visibilitychange")),
        );
        await page
          .locator(
            ":is(.puzzle-grid :is(button:not(:disabled),input:not([readonly])), .wordguess-key, .hive-cell)",
          )
          .first()
          .waitFor();
        assert.deepEqual(errors, []);
        receipts.push({
          game: game.id,
          viewport,
          colorScheme,
          checks: [
            "solve",
            "reload",
            "keyboard",
            "help",
            "practice",
            "reveal",
            "share",
            "rollover",
          ],
        });
        await context.close();
      }
} finally {
  await browser.close();
  await fs.writeFile(
    `${output}/receipt${only ? "-" + only : ""}.json`,
    JSON.stringify({ base, receipts, reports }, null, 2),
  );
}
assert.deepEqual(
  reports.flatMap((r) => r.findings.filter((f) => f.status !== "unresolved")),
  [],
);
console.log(
  `${receipts.length} board-game journeys passed, including UI policy.`,
);
