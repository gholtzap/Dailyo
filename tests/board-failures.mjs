import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { makeBoard } from "../dist/games/board-state.js";
import { base } from "./browser-helpers.mjs";
await fs.mkdir("test-results/board-games", { recursive: true });
const browser = await chromium.launch();
const receipts = [];
const day = "2026-11-26";
try {
  for (const width of [390, 1440]) {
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
        const feedback = page.locator(".groups-status [role=status]");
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
      const value = () =>
        game === "sudoku" ? entry.textContent() : entry.inputValue();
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
      assert.match(
        await page.locator(".rot-feedback").innerText(),
        /another look/,
      );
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
} finally {
  await browser.close();
  await fs.writeFile(
    "test-results/board-games/failures.json",
    JSON.stringify({ base, receipts }, null, 2),
  );
}
console.log(
  "Board-game failure, editing and recovery journeys passed on mobile and desktop.",
);
