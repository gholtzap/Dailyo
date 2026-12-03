import { ciWidths, ciShared, ciGames } from "./ci-parts.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { makeBoard } from "../dist/games/board-factory.js";
import { base } from "./browser-helpers.mjs";
await fs.mkdir("test-results/board-games", { recursive: true });
const browser = await chromium.launch();
const receipts = [];
const day = "2026-11-26";
try {
  // A failed deferred generator cannot accept mode changes until Reload succeeds.
  for (const width of ciWidths([390, 1440])) {
    const page = await browser.newPage({
      viewport: { width, height: 1000 },
      colorScheme: "light",
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/games/boards/word-grid.js", (route) =>
      route.fulfill({ status: 503, body: "Unavailable" }),
    );
    await page.goto(`${base}/wordgrid/`);
    await page
      .getByRole("button", { name: "Reload game", exact: true })
      .waitFor();
    assert.equal(
      await page.locator(".modes").isVisible(),
      false,
      "Unavailable generators do not expose mode actions",
    );
    await page.screenshot({
      path: `test-results/board-games/startup-failure-${width}.png`,
    });
    await page.unroute("**/games/boards/word-grid.js");
    await page
      .getByRole("button", { name: "Reload game", exact: true })
      .click();
    await page.locator(".puzzle-grid").waitFor();
    assert.equal(await page.locator(".modes").isVisible(), true);
    await page.getByRole("button", { name: "Practice", exact: true }).click();
    assert.equal(
      await page.locator("#practice").getAttribute("aria-pressed"),
      "true",
    );
    assert.deepEqual(errors, []);
    receipts.push({
      width,
      checks: ["deferred generator failure and reload recovery"],
    });
    await page.close();
  }
  for (const width of ciWidths([390, 1440])) {
    const page = await browser.newPage({
      viewport: { width, height: 1000 },
      colorScheme: "light",
    });
    page.setDefaultTimeout(10000);
    await page.clock.setFixedTime(new Date(day + "T17:00:00Z"));
    await page.goto(`${base}/path/`);
    await page.locator(".puzzle-grid").waitFor();
    const path = makeBoard("path", day);
    const centers = [];
    for (const cell of path.solution.slice(0, 4)) {
      const r = await page.locator(`[data-cell="${cell}"]`).boundingBox();
      centers.push({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
    }
    if (width === 390) {
      const touch = await page.context().newCDPSession(page);
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [centers[0]],
      });
      for (const point of centers.slice(1))
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [point],
        });
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    } else {
      await page.mouse.move(centers[0].x, centers[0].y);
      await page.mouse.down();
      for (const point of centers.slice(1))
        await page.mouse.move(point.x, point.y, { steps: 3 });
      await page.mouse.up();
    }
    assert.match(
      await page.locator(".puzzle-progress").innerText(),
      /^4 of 25/,
    );
    await page.reload();
    await page.locator(".puzzle-grid").waitFor();
    assert.match(
      await page.locator(".puzzle-progress").innerText(),
      /^4 of 25/,
    );
    await page.goto(`${base}/groups/`);
    await page.locator(".puzzle-grid").waitFor();
    const groups = makeBoard("groups", day);
    const submit = page.getByRole("button", {
      name: "Submit group",
      exact: true,
    });
    const deselect = page.getByRole("button", {
      name: "Deselect all",
      exact: true,
    });
    const tile = (word) =>
      page.locator(`[data-cell="${groups.items.indexOf(word)}"]`);
    const actionsTop = async () =>
      (await page.locator("#quiz .rot-actions").boundingBox()).y;
    // Words stay on one line (this board includes Trombone and Scramble).
    const wrapped = await page.$$eval(".group-word", (tiles) =>
      tiles
        .filter((t) => {
          const range = document.createRange();
          range.selectNodeContents(t);
          const lines = new Set(
            [...range.getClientRects()].map((r) => Math.round(r.top)),
          );
          return lines.size > 1 || t.scrollWidth > t.clientWidth;
        })
        .map((t) => t.textContent),
    );
    assert.deepEqual(wrapped, [], `Tiles wrap at ${width}px`);
    assert.equal(await deselect.isDisabled(), true);
    const top = await actionsTop();
    // A solved group fills one board row, in the tiles' capitalisation.
    const tileHeight = (await tile(groups.groups[1].words[0]).boundingBox())
      .height;
    for (const word of groups.groups[0].words) await tile(word).click();
    await submit.click();
    const found = page.locator(".groups-grid .puzzle-found");
    assert.equal(
      await found.locator("p").innerText(),
      groups.groups[0].words
        .map((w) => w[0] + w.slice(1).toLowerCase())
        .join(" · "),
    );
    assert.equal((await found.boundingBox()).height, tileHeight);
    assert.equal(await actionsTop(), top, "Solving a group moved the actions");
    // Shuffle reorders the tiles in play and keeps the player's selection.
    const order = () =>
      page.$$eval(".groups-grid .group-word", (t) =>
        t.map((b) => b.textContent),
      );
    const unshuffled = await order();
    await tile(groups.groups[1].words[0]).click();
    await page.getByRole("button", { name: "Shuffle", exact: true }).click();
    const shuffled = await order();
    assert.notDeepEqual(shuffled, unshuffled);
    assert.deepEqual([...shuffled].sort(), [...unshuffled].sort());
    assert.equal(
      await tile(groups.groups[1].words[0]).getAttribute("aria-pressed"),
      "true",
    );
    assert.equal(await found.count(), 1);
    assert.equal(await actionsTop(), top, "Shuffling moved the actions");
    await deselect.click();
    const remaining = groups.groups.slice(1);
    for (let guess = 0; guess < 4; guess++) {
      for (const word of [
        ...remaining.map((g) => g.words[guess]),
        remaining[0].words[(guess + 1) % 4],
      ])
        await tile(word).click();
      await submit.click();
      if (guess === 3) break;
      if (guess === 0) {
        const feedback = page.locator(".puzzle-status [role=status]");
        assert.equal(await feedback.innerText(), "Not a group");
        assert.equal(await actionsTop(), top, "Feedback moved the actions");
        await submit.click();
        assert.equal(await feedback.innerText(), "Already tried");
        assert.match(
          await page.locator(".puzzle-progress").innerText(),
          /^3 mistakes/,
        );
        // Clearing from the keyboard leaves focus on the board.
        await deselect.focus();
        await page.keyboard.press("Enter");
        assert.equal(
          await page.evaluate(() =>
            document.activeElement?.classList.contains("group-word"),
          ),
          true,
        );
      } else await deselect.click();
      assert.equal(await page.locator(".is-picked").count(), 0);
      assert.equal(await deselect.isDisabled(), true);
    }
    // A lost board clears the last guess and lays out every group, with
    // the one the player found apart from the three they did not.
    const lostBoard = async () => {
      await page
        .locator("#puzzle-title")
        .filter({ hasText: "Not solved" })
        .waitFor();
      assert.equal(
        await page.locator("#quiz .round-verdict-detail").innerText(),
        "1 of 4 groups found",
      );
      assert.deepEqual(
        await page.$$eval(".puzzle-found", (bars) =>
          bars.map((b) => [
            b.querySelector("h3").textContent,
            b.dataset.outcome,
          ]),
        ),
        groups.groups.map((g, i) => [g.name, i ? "missed" : "found"]),
      );
      assert.equal(await page.locator(".group-word, .is-picked").count(), 0);
      assert.equal(
        await page.getByRole("button", { name: "Show answer" }).count(),
        0,
      );
    };
    await lostBoard();
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      "puzzle-title",
    );
    await page.reload();
    await lostBoard();
    await page.goto(`${base}/wordgrid/`);
    await page.locator(".puzzle-grid").waitFor();
    const words = makeBoard("wordgrid", day);
    const movable = words.initial.flatMap((v, i) =>
      v !== words.solution[i] ? [i] : [],
    );
    const pair = movable.flatMap((a) =>
      movable
        .filter(
          (b) =>
            a < b &&
            words.initial[a] !== words.initial[b] &&
            words.initial[a] !== words.solution[b] &&
            words.initial[b] !== words.solution[a],
        )
        .map((b) => [a, b]),
    )[0];
    assert.ok(pair);
    for (let n = 0; n < 15; n++)
      for (const cell of pair)
        await page.locator(`[data-cell="${cell}"]`).click();
    await page
      .locator("#puzzle-title")
      .filter({ hasText: "Not solved" })
      .waitFor();
    await page.reload();
    await page
      .locator("#puzzle-title")
      .filter({ hasText: "Not solved" })
      .waitFor();
    await page
      .getByRole("button", { name: "Show answer", exact: true })
      .click();
    await page
      .locator("#puzzle-title")
      .filter({ hasText: "Answer shown" })
      .waitFor();
    for (const game of ["crossword", "sudoku"]) {
      await page.goto(`${base}/${game}/`);
      const entry = page
        .locator(
          game === "sudoku"
            ? ".sudoku-cell:not(:disabled)"
            : "input.puzzle-input:not([readonly])",
        )
        .first();
      await entry.waitFor();
      const value = () => entry.inputValue();
      if (game === "sudoku") {
        await entry.focus();
        await entry.press("9");
      } else await entry.fill("9");
      assert.equal(await value(), "");
      if (game === "sudoku") await entry.press("1");
      else await entry.fill("A");
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      assert.equal(await value(), "");
      if (game === "sudoku") {
        await entry.focus();
        await entry.press("2");
      } else await entry.fill("B");
      await entry.press("Backspace");
      assert.equal(await value(), "");
      await page
        .getByRole("button", { name: "Check answers", exact: true })
        .click();
      // Nothing is filled in, so nothing is wrong yet.
      assert.match(
        await page.locator(".rot-feedback").innerText(),
        /^No mistakes so far\. \d+ squares to go\.$/,
      );
      if (game === "crossword") {
        const puzzle = makeBoard("crossword", day);
        const squares = puzzle.solution.flatMap((v, i) =>
          v === "#" ? [] : [i],
        );
        const square = (i) => page.locator(`[data-cell="${i}"]`);
        const miss = (i) => (puzzle.solution[i] === "Q" ? "Z" : "Q");
        await square(squares[0]).fill(puzzle.solution[squares[0]]);
        await square(squares[1]).fill(miss(squares[1]));
        await square(squares[2]).fill(miss(squares[2]));
        await page.getByRole("button", { name: "Check answers" }).click();
        assert.equal(
          await page.locator(".rot-feedback").innerText(),
          "2 squares are wrong. 18 still empty.",
        );
        const marked = () =>
          page.$$eval("[aria-invalid=true].is-wrong", (ns) =>
            ns.map((n) => Number(n.dataset.cell)),
          );
        assert.deepEqual(await marked(), squares.slice(1, 3));
        // Fixing a square clears its mark; the other stays until changed.
        await square(squares[1]).fill(puzzle.solution[squares[1]]);
        assert.deepEqual(await marked(), [squares[2]]);
        await page.getByRole("button", { name: "Undo", exact: true }).click();
        assert.deepEqual(await marked(), []);
      }
      if (game === "sudoku") {
        const puzzle = makeBoard("sudoku", day);
        const open = puzzle.initial.flatMap((v, i) => (v ? [] : [i]));
        const put = async (i, digit) => {
          await page.locator(`[data-cell="${i}"]`).focus();
          await page.keyboard.press(digit);
        };
        const miss = (i) => String((Number(puzzle.solution[i]) % 6) + 1);
        await put(open[0], puzzle.solution[open[0]]);
        await put(open[1], miss(open[1]));
        await put(open[2], miss(open[2]));
        await page.getByRole("button", { name: "Check answers" }).click();
        assert.equal(
          await page.locator(".rot-feedback").innerText(),
          `2 squares are wrong. ${open.length - 3} still empty.`,
        );
        const marked = () =>
          page.$$eval(".sudoku-cell.is-wrong", (ns) =>
            ns.map((n) => [
              Number(n.dataset.cell),
              n.getAttribute("aria-label").endsWith(", wrong"),
            ]),
          );
        assert.deepEqual(await marked(), [
          [open[1], true],
          [open[2], true],
        ]);
        await put(open[1], puzzle.solution[open[1]]);
        assert.deepEqual(await marked(), [[open[2], true]]);
      }
    }
    receipts.push({
      width,
      checks: [
        "four mistakes",
        "repeated guess",
        "swap exhaustion",
        "failed reload",
        "truthful answer review",
        "invalid input",
        "undo",
        "backspace",
        "checking",
      ],
    });
    await page.close();
  }
  if (ciShared()) {
    const motionGames = ciGames([
      "crossword",
      "sudoku",
      "crowns",
      "path",
      "wordgrid",
      "groups",
    ]);
    // The last letter or digit plays the solve wave, then settles to the
    // same page a reload shows, with the grid where it was.
    for (const game of motionGames.filter((game) =>
      ["crossword", "sudoku"].includes(game),
    )) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
      });
      await context.addInitScript(() =>
        Object.defineProperty(Navigator.prototype, "webdriver", {
          get: () => false,
        }),
      );
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date(day + "T17:00:00Z"));
      await page.goto(`${base}/${game}/`);
      await page.locator(".puzzle-grid").waitFor();
      const puzzle = makeBoard(game, day);
      const top = () =>
        page.evaluate(
          () =>
            document.querySelector(".puzzle-grid").getBoundingClientRect().top +
            scrollY,
        );
      const start = await top();
      for (let i = 0; i < puzzle.solution.length; i++) {
        const square = page.locator(`[data-cell="${i}"]`);
        if (game === "crossword" && puzzle.solution[i] !== "#")
          await square.fill(puzzle.solution[i]);
        if (game === "sudoku" && !puzzle.initial[i]) {
          await square.focus();
          await square.press(puzzle.solution[i]);
        }
      }
      assert.ok(
        await page.evaluate(() => document.getAnimations().length > 0),
        `The ${game} solve must animate`,
      );
      await page.evaluate(() =>
        Promise.all(document.getAnimations().map((a) => a.finished)),
      );
      assert.ok(Math.abs((await top()) - start) <= 4, "Solving moved the grid");
      const layout = () =>
        page.evaluate(() => ({
          verdict: document.querySelector("#puzzle-title").textContent,
          squares: [
            ...document.querySelectorAll(
              "#quiz :is(.round-verdict-row, .puzzle-input, .rot-actions)",
            ),
          ].map((n) => {
            const r = n.getBoundingClientRect();
            return [
              Math.round(r.x),
              Math.round(r.y),
              Math.round(r.width),
              getComputedStyle(n).backgroundColor,
              getComputedStyle(n).opacity,
            ];
          }),
        }));
      const settled = await layout();
      assert.equal(settled.verdict, "Solved");
      await page.reload();
      await page.locator(".puzzle-grid").waitFor();
      assert.equal(
        await page.evaluate(() => document.getAnimations().length),
        0,
      );
      assert.deepEqual(await layout(), settled);
      receipts.push({ width: 390, checks: [`${game} solve motion settles`] });
      await context.close();
    }
    // Crowns: the last crown crowns each region in turn and settles to the
    // reloaded page. The board carries no tooltip, and shown crowns are plain.
    if (motionGames.includes("crowns")) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      await context.addInitScript(() =>
        Object.defineProperty(Navigator.prototype, "webdriver", {
          get: () => false,
        }),
      );
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date(day + "T17:00:00Z"));
      await page.goto(`${base}/crowns/`);
      await page.locator(".puzzle-grid").waitFor();
      const puzzle = makeBoard("crowns", day);
      for (const i of puzzle.solution)
        await page.locator(`[data-cell="${i}"]`).tap();
      assert.ok(await page.evaluate(() => document.getAnimations().length > 0));
      await page.evaluate(() =>
        Promise.all(document.getAnimations().map((a) => a.finished)),
      );
      const layout = () =>
        page.evaluate(() => ({
          verdict: document.querySelector("#puzzle-title").textContent,
          crowns: [...document.querySelectorAll(".crowns-crown")].map((n) => {
            const r = n.getBoundingClientRect();
            return [
              Math.round(r.x),
              Math.round(r.y),
              Math.round(r.width),
              getComputedStyle(n).opacity,
            ];
          }),
        }));
      const settled = await layout();
      assert.equal(settled.verdict, "Solved");
      assert.equal(settled.crowns.length, 6);
      await page.reload();
      await page.locator(".puzzle-grid").waitFor();
      assert.equal(
        await page.evaluate(() => document.getAnimations().length),
        0,
      );
      assert.deepEqual(await layout(), settled);
      assert.equal(await page.locator(".puzzle-tooltip").count(), 0);
      await page.getByRole("button", { name: "Practice", exact: true }).click();
      await page.locator(".puzzle-cell").first().tap();
      await page.locator(".puzzle-assistance summary").click();
      await page.getByRole("button", { name: "Show answer" }).click();
      await page
        .locator("#puzzle-title")
        .filter({ hasText: "Answer shown" })
        .waitFor();
      assert.equal(await page.locator(".crowns-crown").count(), 6);
      assert.equal(await page.locator(".is-picked").count(), 0);
      receipts.push({
        width: 390,
        checks: [
          "crowns solve motion settles",
          "no tooltip",
          "plain shown crowns",
        ],
      });
      await context.close();
    }
    // Path: the last square traces the route green and settles to the
    // reloaded page; a tap leaves no tooltip over the board.
    if (motionGames.includes("path")) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      await context.addInitScript(() =>
        Object.defineProperty(Navigator.prototype, "webdriver", {
          get: () => false,
        }),
      );
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date(day + "T17:00:00Z"));
      await page.goto(`${base}/path/`);
      await page.locator(".puzzle-grid").waitFor();
      const puzzle = makeBoard("path", day);
      await page.locator(`[data-cell="${puzzle.solution[0]}"]`).tap();
      assert.equal(await page.locator(".puzzle-tooltip:visible").count(), 0);
      for (const i of puzzle.solution.slice(1))
        await page.locator(`[data-cell="${i}"]`).tap();
      assert.ok(await page.evaluate(() => document.getAnimations().length > 0));
      await page.evaluate(() =>
        Promise.all(document.getAnimations().map((a) => a.finished)),
      );
      const layout = () =>
        page.evaluate(() => ({
          verdict: document.querySelector("#puzzle-title").textContent,
          cells: [...document.querySelectorAll(".path-grid .puzzle-cell")].map(
            (n) => [n.dataset.step, getComputedStyle(n).backgroundColor],
          ),
        }));
      const settled = await layout();
      assert.equal(settled.verdict, "Solved");
      await page.reload();
      await page.locator(".puzzle-grid").waitFor();
      assert.equal(
        await page.evaluate(() => document.getAnimations().length),
        0,
      );
      assert.deepEqual(await layout(), settled);
      receipts.push({
        width: 390,
        checks: ["path trace settles", "no tooltip after tap"],
      });
      await context.close();
    }
    // Word grid: a swap flies both tiles; a wrong swap earns no praise, and a
    // solve settles to the reloaded page.
    if (motionGames.includes("wordgrid")) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
      });
      await context.addInitScript(() =>
        Object.defineProperty(Navigator.prototype, "webdriver", {
          get: () => false,
        }),
      );
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date(day + "T17:00:00Z"));
      await page.goto(`${base}/wordgrid/`);
      await page.locator(".puzzle-grid").waitFor();
      const words = makeBoard("wordgrid", day);
      const values = [...words.initial];
      const swap = async (a, b) => {
        await page
          .locator(".word-grid")
          .evaluate((grid) =>
            Promise.all(
              grid
                .getAnimations({ subtree: true })
                .map((animation) => animation.finished),
            ),
          );
        await page.locator(`[data-cell="${a}"]`).click();
        await page.locator(`[data-cell="${b}"]`).click();
        [values[a], values[b]] = [values[b], values[a]];
        assert.deepEqual(
          await page
            .locator(".word-grid [data-cell]")
            .evaluateAll((tiles) => tiles.map((tile) => tile.dataset.value)),
          values.filter((value) => value !== "#"),
          "Each completed swap must match the rendered letters",
        );
      };
      const open = values.flatMap((v, i) =>
        v !== "#" && v !== words.solution[i] ? [i] : [],
      );
      const [a, b] = open.flatMap((x) =>
        open
          .filter(
            (y) =>
              x < y &&
              values[x] !== values[y] &&
              values[x] !== words.solution[y] &&
              values[y] !== words.solution[x],
          )
          .map((y) => [x, y]),
      )[0];
      await swap(a, b);
      assert.ok(
        await page.evaluate(() => document.getAnimations().length > 0),
        "A swap must move its tiles",
      );
      await page.waitForTimeout(200);
      assert.equal(
        await page.locator(".juice-toast").count(),
        0,
        "A wrong swap must not be praised",
      );
      await swap(a, b);
      for (let i = 0; i < 25; i++) {
        if (words.solution[i] === "#" || values[i] === words.solution[i])
          continue;
        const j = values.findIndex(
          (v, k) =>
            k !== i && v === words.solution[i] && v !== words.solution[k],
        );
        await swap(i, j);
      }
      await page.evaluate(() =>
        Promise.all(document.getAnimations().map((x) => x.finished)),
      );
      const layout = () =>
        page.evaluate(() => ({
          verdict: document.querySelector("#puzzle-title").textContent,
          tiles: [...document.querySelectorAll(".word-grid .puzzle-cell")].map(
            (n) => {
              const r = n.getBoundingClientRect();
              return [
                Math.round(r.x),
                Math.round(r.y),
                getComputedStyle(n).backgroundColor,
              ];
            },
          ),
        }));
      const settled = await layout();
      assert.equal(settled.verdict, "Solved");
      await page.reload();
      await page.locator(".puzzle-grid").waitFor();
      assert.equal(
        await page.evaluate(() => document.getAnimations().length),
        0,
      );
      assert.deepEqual(await layout(), settled);
      receipts.push({
        width: 390,
        checks: ["swap motion", "no praise for a wrong swap", "solve settles"],
      });
      await context.close();
    }
    // With motion on, the player's own last move plays the Groups result;
    // once it settles the page matches the static result exactly.
    for (const ending of motionGames.includes("groups")
      ? ["solved", "lost"]
      : []) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
      });
      await context.addInitScript(() =>
        Object.defineProperty(Navigator.prototype, "webdriver", {
          get: () => false,
        }),
      );
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date(day + "T17:00:00Z"));
      await page.goto(`${base}/groups/`);
      await page.locator(".puzzle-grid").waitFor();
      const groups = makeBoard("groups", day);
      const guess = async (words) => {
        for (const word of words)
          await page
            .locator(`[data-cell="${groups.items.indexOf(word)}"]`)
            .click();
        await page.getByRole("button", { name: "Submit group" }).click();
      };
      await guess(groups.groups[0].words);
      if (ending === "solved")
        for (const group of groups.groups.slice(1)) await guess(group.words);
      else
        for (let n = 0; n < 4; n++) {
          await guess([
            ...groups.groups.slice(1).map((g) => g.words[n]),
            groups.groups[1].words[(n + 1) % 4],
          ]);
          if (n < 3)
            await page.getByRole("button", { name: "Deselect all" }).click();
        }
      assert.ok(
        await page.evaluate(() => document.getAnimations().length > 0),
        `The ${ending} Groups result must animate`,
      );
      await page.evaluate(() =>
        Promise.all(document.getAnimations().map((a) => a.finished)),
      );
      const layout = () =>
        page.evaluate(() => ({
          verdict: document.querySelector("#puzzle-title").textContent,
          flight: document.querySelectorAll(".groups-flight").length,
          bars: [
            ...document.querySelectorAll(
              "#quiz :is(.round-verdict-row, .puzzle-found, .rot-actions)",
            ),
          ].map((n) => {
            const r = n.getBoundingClientRect();
            return [
              n.className,
              Math.round(r.x),
              Math.round(r.y),
              Math.round(r.width),
              Math.round(r.height),
              getComputedStyle(n).opacity,
            ];
          }),
        }));
      const settled = await layout();
      assert.equal(
        settled.verdict,
        ending === "solved" ? "Solved" : "Not solved",
      );
      assert.equal(settled.flight, 0, "Flying tiles must remove themselves");
      await page.reload();
      await page.locator(".puzzle-found").first().waitFor();
      assert.equal(
        await page.evaluate(() => document.getAnimations().length),
        0,
        "A restored result must not replay",
      );
      assert.deepEqual(await layout(), settled);
      receipts.push({
        width: 390,
        checks: [`groups ${ending} motion settles`],
      });
      await context.close();
    }
  }
} finally {
  await browser.close();
  await fs.writeFile(
    `test-results/board-games/failures-${process.argv.slice(2).join("-").replaceAll("=", "-") || "all"}.json`,
    JSON.stringify({ base, receipts }, null, 2),
  );
}
console.log(
  "Board-game failure, editing and recovery journeys passed on mobile and desktop.",
);
