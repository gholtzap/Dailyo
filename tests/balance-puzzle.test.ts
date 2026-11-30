import { test } from "node:test";
import assert from "node:assert/strict";
import {
  makeBalance,
  balanceSolutions,
  balanceDeduce,
  balanceConflicts,
  balanceSolved,
  formatSolveTime,
  type BalancePuzzle,
} from "../src/games/boards/balance.js";

// Ways a Balance board can go wrong that the browser journey cannot see on one
// day's puzzle: a day with two answers, a day only guessing can finish, givens
// or markers that disagree with the answer, an answer that breaks a rule, and
// conflict marks that leak the answer or miss a clear break.
function days(from: string, count: number) {
  const start = Date.parse(from + "T00:00:00Z");
  return Array.from({ length: count }, (_, i) =>
    new Date(start + i * 86400000).toISOString().slice(0, 10),
  );
}
function lines() {
  return Array.from({ length: 6 }, (_, n) => [
    Array.from({ length: 6 }, (_, i) => n * 6 + i),
    Array.from({ length: 6 }, (_, i) => i * 6 + n),
  ]).flat();
}
function checkAnswer(p: BalancePuzzle) {
  for (const line of lines()) {
    const symbols = line.map((i) => p.solution[i]);
    assert.equal(symbols.filter((v) => v === "D").length, 3);
    assert.equal(symbols.filter((v) => v === "R").length, 3);
    assert.doesNotMatch(symbols.join(""), /DDD|RRR/);
  }
  p.initial.forEach((v, i) => v && assert.equal(v, p.solution[i]));
  for (const edge of p.edges) {
    assert.ok(edge.b === edge.a + 1 || edge.b === edge.a + 6);
    if (edge.b === edge.a + 1) assert.notEqual(edge.a % 6, 5);
    assert.equal(p.solution[edge.a] === p.solution[edge.b], edge.same);
  }
}

test("every daily Balance board for three years has one answer reached by logic alone", () => {
  const boards = new Set<string>();
  for (const day of days("2026-11-01", 3 * 366)) {
    const p = makeBalance(day);
    checkAnswer(p);
    assert.equal(balanceSolutions(p, 2).length, 1, `${day} has one answer`);
    assert.deepEqual(
      balanceDeduce(p.initial, p.edges),
      p.solution,
      `${day} is solved by row and column reasoning without guessing`,
    );
    assert.ok(balanceSolved(p, p.solution));
    const givens = p.initial.filter(Boolean).length;
    assert.ok(givens >= 6 && givens <= 14, `${day} has ${givens} givens`);
    assert.ok(
      p.edges.length >= 3 && p.edges.length <= 12,
      `${day} has ${p.edges.length} markers`,
    );
    assert.ok(p.edges.some((e) => e.same) && p.edges.some((e) => !e.same));
    // A marker beside two given squares would tell the player nothing.
    for (const e of p.edges)
      assert.ok(!(p.initial[e.a] && p.initial[e.b]), `${day} useless marker`);
    boards.add(JSON.stringify([p.initial, p.edges]));
  }
  assert.equal(boards.size, 3 * 366);
});

test("practice boards are deterministic per seed and differ between seeds", () => {
  const boards = new Set<string>();
  for (let n = 0; n < 200; n++) {
    const p = makeBalance(`practice:${n}`);
    assert.deepEqual(p, makeBalance(`practice:${n}`));
    checkAnswer(p);
    assert.equal(balanceSolutions(p, 2).length, 1);
    assert.deepEqual(balanceDeduce(p.initial, p.edges), p.solution);
    boards.add(p.solution.join(""));
  }
  assert.ok(boards.size > 190);
});

test("the solution counter finds every answer of an open board", () => {
  const open = { initial: Array(36).fill(""), edges: [] };
  assert.equal(balanceSolutions(open, 3).length, 3);
  const p = makeBalance("2026-11-30");
  // Without its givens or markers the day's board has several answers.
  assert.equal(
    balanceSolutions({ initial: Array(36).fill(""), edges: p.edges }, 2).length,
    2,
  );
  assert.deepEqual(balanceDeduce(Array(36).fill(""), []), Array(36).fill(""));
});

test("conflicts mark only rules that are clearly broken", () => {
  const p: BalancePuzzle = {
    kind: "balance",
    size: 6,
    initial: Array(36).fill(""),
    solution: Array(36).fill(""),
    edges: [
      { a: 6, b: 7, same: true },
      { a: 12, b: 18, same: false },
    ],
  };
  const values = Array(36).fill("");
  assert.deepEqual(balanceConflicts(p, values), { cells: [], edges: [] });
  // Three in a row across.
  values[0] = values[1] = values[2] = "D";
  assert.deepEqual(balanceConflicts(p, values), {
    cells: [0, 1, 2],
    edges: [],
  });
  values[1] = "R";
  assert.deepEqual(balanceConflicts(p, values), { cells: [], edges: [] });
  // Three in a column.
  values[0] = values[6] = values[12] = "R";
  assert.deepEqual(balanceConflicts(p, values).cells, [0, 6, 12]);
  values[6] = "";
  values[12] = "";
  // A fourth disc in one row, with no three touching.
  values.splice(24, 6, "D", "D", "R", "D", "", "D");
  assert.deepEqual(balanceConflicts(p, values).cells, [24, 25, 27, 29]);
  values.splice(24, 6, "", "", "", "", "", "");
  // Markers break only once both squares are filled.
  values[6] = "D";
  assert.deepEqual(balanceConflicts(p, values).edges, []);
  values[7] = "R";
  assert.deepEqual(balanceConflicts(p, values), { cells: [6, 7], edges: [0] });
  values[7] = "D";
  values[12] = "R";
  values[18] = "R";
  assert.deepEqual(balanceConflicts(p, values), {
    cells: [12, 18],
    edges: [1],
  });
  // A rule-abiding square that differs from the answer is not marked.
  const day = makeBalance("2026-11-30");
  const quiet = day.initial.flatMap((v, i) => {
    if (v) return [];
    const guess = [...day.initial];
    guess[i] = day.solution[i] === "D" ? "R" : "D";
    const marks = balanceConflicts(day, guess);
    return marks.cells.length || marks.edges.length ? [] : [guess];
  });
  assert.ok(quiet.length > 0);
  for (const guess of quiet) assert.equal(balanceSolved(day, guess), false);
  // Every square filled, every rule kept: solved, even before comparing.
  assert.equal(balanceSolved(day, day.solution), true);
  const swapped = day.solution.map((v) => (v === "D" ? "R" : "D"));
  assert.equal(balanceSolved(day, swapped), false);
});

test("solve times read as minutes and seconds", () => {
  assert.equal(formatSolveTime(0), "0:00");
  assert.equal(formatSolveTime(59_999), "0:59");
  assert.equal(formatSolveTime(61_000), "1:01");
  assert.equal(formatSolveTime(3_600_000 + 5_000), "1:00:05");
});

test("issued daily boards never change", () => {
  // A change to the generator must keep every board already played.
  const fingerprint = (day: string) => {
    const p = makeBalance(day);
    return `${p.initial.map((v) => v || ".").join("")} ${p.edges
      .map((e) => `${e.a}${e.same ? "=" : "x"}${e.b}`)
      .join(" ")}`;
  };
  assert.equal(
    fingerprint("2026-11-30"),
    "...R.D..........R.........R..R.....D 9=10 12=18 13=14 25x31 26=32",
  );
  assert.equal(
    fingerprint("2027-06-15"),
    ".......D..D....R...D....R...R......R 21x27 25=31 33x34 34x35",
  );
});
