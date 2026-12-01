// Balance: tapping and keyboard entry, conflict marks that never give the
// answer away, the solve clock across reloads and restarts, the shared time,
// and the Daily feed recap, on a phone and on desktop.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import { makeBoard } from "../dist/games/board-factory.js";
import { balanceConflicts } from "../dist/games/boards/balance.js";
import {
  base,
  collectErrors,
  tokenRgb,
  useLineup,
} from "./browser-helpers.mjs";

const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
const output = "test-results/balance";
await fs.mkdir(output, { recursive: true });
const day = "2026-11-26";
const puzzle = makeBoard("balance", day);
const open = puzzle.initial.flatMap((v, i) => (v ? [] : [i]));
const other = (v) => (v === "D" ? "R" : "D");
const browser = await chromium.launch();
const receipts = [],
  reports = [];
try {
  for (const [width, colorScheme] of [
    [390, "light"],
    [1440, "dark"],
  ]) {
    const touch = width === 390;
    const viewport = { width, height: touch ? 844 : 1000 };
    const context = await browser.newContext({
      viewport,
      colorScheme,
      hasTouch: touch,
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const page = await context.newPage();
    const errors = collectErrors(page);
    page.setDefaultTimeout(10000);
    await page.clock.setFixedTime(new Date(day + "T17:00:00Z"));
    await page.goto(`${base}/balance/`);
    await page.locator(".balance-grid").waitFor();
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
    const cell = (i) => page.locator(`[data-cell="${i}"]`);
    const press = (i) => cell(i)[touch ? "tap" : "click"]();
    const symbol = (i) =>
      cell(i)
        .locator(".balance-symbol")
        .evaluateAll((n) => n[0]?.dataset.symbol ?? "");
    const marked = () =>
      page
        .locator(".balance-cell.is-wrong")
        .evaluateAll((ns) => ns.map((n) => Number(n.dataset.cell)));
    const clock = () => page.locator("[data-clock]").innerText();
    const seconds = (text) =>
      text.split(":").reduce((total, part) => total * 60 + Number(part), 0);

    // The board fits the phone, and every square is a comfortable target.
    const grid = await page.locator(".balance-grid").boundingBox();
    assert.ok(grid.x >= 16 && grid.x + grid.width <= width - 16);
    const square = await cell(open[0]).boundingBox();
    assert.ok(square.width >= 44 && square.height >= 44);
    await inspect("opening");

    // Givens are locked; a tap cycles disc, ring, empty.
    const given = puzzle.initial.findIndex(Boolean);
    assert.equal(await cell(given).isDisabled(), true);
    assert.match(await cell(given).getAttribute("aria-label"), /, given/);
    for (const want of ["D", "R", ""]) {
      await press(open[0]);
      assert.equal(await symbol(open[0]), want);
    }
    // The two symbols are different shapes, not just different colours.
    await press(open[0]);
    await press(open[1]);
    await press(open[1]);
    const shapes = await page.locator(".balance-symbol").evaluateAll((ns) =>
      Object.fromEntries(
        ns.map((n) => [
          n.dataset.symbol,
          {
            fill: getComputedStyle(n).backgroundColor,
            ring: getComputedStyle(n).borderTopWidth,
          },
        ]),
      ),
    );
    assert.notEqual(shapes.D.fill, "rgba(0, 0, 0, 0)");
    assert.equal(shapes.D.ring, "0px");
    assert.equal(shapes.R.fill, "rgba(0, 0, 0, 0)");
    assert.notEqual(shapes.R.ring, "0px");
    await page.getByRole("button", { name: "Restart", exact: true }).click();

    // Keyboard: 1, 2 and Backspace set and clear; arrows skip given squares.
    const row = Math.floor(open[0] / 6);
    await cell(open[0]).focus();
    await page.keyboard.press("1");
    assert.equal(await symbol(open[0]), "D");
    assert.match(await cell(open[0]).getAttribute("aria-label"), /, disc/);
    await page.keyboard.press("2");
    assert.equal(await symbol(open[0]), "R");
    await page.keyboard.press("Backspace");
    assert.equal(await symbol(open[0]), "");
    const nextInRow = open.find(
      (i) => i > open[0] && Math.floor(i / 6) === row,
    );
    if (nextInRow !== undefined) {
      await page.keyboard.press("ArrowRight");
      assert.equal(
        await page.evaluate(() => document.activeElement.dataset.cell),
        String(nextInRow),
      );
    }

    // A wrong but legal symbol is not marked, so marks never give the answer.
    const quiet = open.find((i) => {
      const values = [...puzzle.initial];
      values[i] = other(puzzle.solution[i]);
      const marks = balanceConflicts(puzzle, values);
      return !marks.cells.length && !marks.edges.length;
    });
    await cell(quiet).focus();
    await page.keyboard.press(
      other(puzzle.solution[quiet]) === "D" ? "1" : "2",
    );
    assert.deepEqual(await marked(), []);
    await page.keyboard.press("Backspace");

    // A broken marker marks itself and both squares.
    const edge = puzzle.edges.findIndex(
      (e) => !puzzle.initial[e.a] || !puzzle.initial[e.b],
    );
    const { a, b, same } = puzzle.edges[edge];
    const free = puzzle.initial[a] ? b : a;
    const fixed = free === a ? b : a;
    const fill = async (i, v) => {
      await cell(i).focus();
      await page.keyboard.press(v === "D" ? "1" : "2");
    };
    const fixedValue = puzzle.initial[fixed] || "D";
    if (!puzzle.initial[fixed]) await fill(fixed, fixedValue);
    await fill(free, same ? other(fixedValue) : fixedValue);
    const marker = page.locator(".balance-marker").nth(edge);
    assert.equal(
      await marker.evaluate((n) => n.classList.contains("is-wrong")),
      true,
    );
    assert.ok((await marked()).includes(a) && (await marked()).includes(b));
    assert.match(await cell(free).getAttribute("aria-label"), /breaks a rule$/);
    assert.equal(
      await cell(free).evaluate((n) => getComputedStyle(n).backgroundColor),
      tokenRgb("candy-red"),
    );
    await inspect("broken-marker");
    await page.getByRole("button", { name: "Restart", exact: true }).click();
    assert.deepEqual(await marked(), []);

    // Three touching symbols in a line are marked.
    const lines = [0, 1, 2, 3, 4, 5].flatMap((n) => [
      [0, 1, 2, 3, 4, 5].map((i) => n * 6 + i),
      [0, 1, 2, 3, 4, 5].map((i) => i * 6 + n),
    ]);
    const triple = lines
      .flatMap((line) => [0, 1, 2, 3].map((s) => line.slice(s, s + 3)))
      .find((run) => run.every((i) => !puzzle.initial[i]));
    for (const i of triple) await fill(i, "R");
    assert.deepEqual(
      (await marked()).filter((i) => triple.includes(i)),
      [...triple].sort((x, y) => x - y),
    );
    await inspect("three-in-a-row");
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    assert.equal(await symbol(triple[2]), "");
    assert.equal((await marked()).includes(triple[2]), false);

    // The clock runs, survives a reload and Restart, and stops when solved.
    await page.waitForTimeout(1100);
    const beforeReload = seconds(await clock());
    assert.ok(beforeReload >= 1);
    await page.reload();
    await page.locator(".balance-grid").waitFor();
    assert.equal(await symbol(triple[0]), "R");
    assert.ok(seconds(await clock()) >= beforeReload);
    assert.equal(
      await page.locator(".puzzle-progress").getAttribute("role"),
      "timer",
    );
    await page.getByRole("button", { name: "Restart", exact: true }).click();
    assert.ok(seconds(await clock()) >= beforeReload);

    for (const i of open) {
      if (i % 2) {
        await press(i);
        if (puzzle.solution[i] === "R") await press(i);
      } else await fill(i, puzzle.solution[i]);
    }
    await page.locator("#puzzle-title").filter({ hasText: "Solved" }).waitFor();
    const time = await page
      .locator(".puzzle-result-below .puzzle-progress")
      .innerText();
    assert.match(time, /^Time \d+:\d\d$/);
    assert.ok(seconds(time.slice(5)) >= beforeReload);
    await page.waitForTimeout(1100);
    assert.equal(
      await page.locator(".puzzle-result-below .puzzle-progress").innerText(),
      time,
    );
    assert.equal(await page.locator("[data-clock]").count(), 0);
    assert.equal(await page.locator(".balance-cell:not(:disabled)").count(), 0);
    await inspect("solved");
    await page.reload();
    await page.locator("#puzzle-title").filter({ hasText: "Solved" }).waitFor();
    assert.equal(
      await page.locator(".puzzle-result-below .puzzle-progress").innerText(),
      time,
    );
    await page
      .getByRole("button", { name: "Copy results", exact: true })
      .click();
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      `dailyo · Balance · ${day}\nSolved in ${time.slice(5)}\n\nhttps://trainrot.vercel.app/balance/`,
    );

    // Help shows the board's own shapes beside their rules.
    await page
      .getByRole("button", { name: "How to play", exact: true })
      .click();
    await page.getByRole("dialog").waitFor();
    for (const shape of [
      '.balance-symbol[data-symbol="D"]',
      '.balance-symbol[data-symbol="R"]',
      '.balance-marker[data-rule="same"]',
      '.balance-marker[data-rule="opposite"]',
    ])
      assert.equal(await page.getByRole("dialog").locator(shape).count(), 1);
    await inspect("help");
    await page.keyboard.press("Escape");
    assert.deepEqual(errors, []);
    receipts.push({
      width,
      colorScheme,
      checks: [
        "tap cycle",
        "keyboard entry",
        "locked givens",
        "shapes",
        "quiet wrong guess",
        "broken marker",
        "three in a row",
        "undo",
        "clock reload",
        "restart keeps clock",
        "solve",
        "share time",
        "help shapes",
      ],
    });
    await context.close();
  }

  // In the Daily feed, the recap carries the solve time.
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  await useLineup(context, ["balance"]);
  const page = await context.newPage();
  const errors = collectErrors(page);
  page.setDefaultTimeout(10000);
  await page.clock.setFixedTime(new Date(day + "T17:00:00Z"));
  await page.goto(`${base}/`);
  const frame = page.frameLocator('iframe[title="balance"]');
  await frame.locator(".balance-grid").waitFor();
  for (const i of open) {
    await frame.locator(`[data-cell="${i}"]`).focus();
    await frame
      .locator(`[data-cell="${i}"]`)
      .press(puzzle.solution[i] === "D" ? "1" : "2");
  }
  await page.getByRole("button", { name: "See recap", exact: true }).click();
  const recap = page.locator("#feed-results li span");
  assert.equal(await recap.first().innerText(), "Balance");
  assert.match(await recap.last().innerText(), /^Solved in \d+:\d\d$/);
  assert.deepEqual(errors, []);
  receipts.push({ width: 1440, checks: ["feed recap time"] });
  await context.close();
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
console.log(`${receipts.length} Balance journeys passed, including UI policy.`);
