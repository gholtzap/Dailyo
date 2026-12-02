import { makeHive } from "../src/games/boards/hive-generator.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  wordScore,
  hiveRank,
  rankThresholds,
  usesAllLetters,
} from "../src/games/boards/hive.js";
import {
  hivePuzzles,
  hiveWords,
  legacyHiveWords,
} from "../src/games/boards/hive-data.js";
import {
  initialBoard,
  restoreBoard,
  stepBoard,
} from "../src/games/board-state.js";

test("every puzzle has at least 20 words and one that uses all seven letters", () => {
  assert.ok(hivePuzzles.length >= 365);
  assert.equal(new Set(hivePuzzles).size, hivePuzzles.length);
  for (const letters of hivePuzzles) {
    assert.match(letters, /^[a-rt-z]{7}$/, letters);
    assert.equal(new Set(letters).size, 7, letters);
  }
  // Walk the deck by date so every entry is checked exactly once.
  const start = Date.parse("2026-01-01T00:00:00Z");
  const seen = new Set<string>();
  for (let d = 0; d < hivePuzzles.length; d++) {
    const date = new Date(start + d * 86400000).toISOString().slice(0, 10);
    const p = makeHive(date);
    const key = p.center + [...p.outer].sort().join("");
    seen.add(key);
    assert.ok(p.answers.length >= 20, `${key}: ${p.answers.length} words`);
    assert.ok(
      p.answers.some(usesAllLetters),
      `${key} has no seven-letter word`,
    );
    for (const w of p.answers) {
      assert.ok(w.length >= 4 && w.includes(p.center), w);
      assert.ok(
        [...w].every((c) => c === p.center || p.outer.includes(c)),
        w,
      );
    }
  }
  assert.equal(seen.size, hivePuzzles.length);
});

test("the word list holds no S words, short words or blocked words", () => {
  assert.equal(new Set(hiveWords).size, hiveWords.length);
  const accepted = new Set(hiveWords);
  for (const word of legacyHiveWords) assert.ok(accepted.has(word), word);
  for (const w of hiveWords) {
    assert.match(w, /^[a-rt-z]{4,}$/, w);
    assert.ok(new Set(w).size <= 7, w);
  }
  for (const blocked of [
    "damn",
    "hell",
    "crap",
    "idiot",
    "moron",
    "rape",
    "genocide",
    "heroin",
    "bugger",
  ])
    assert.ok(!hiveWords.includes(blocked), blocked);
});

test("ordinary words and regional spellings are accepted by the dictionary", () => {
  for (const word of [
    "nerd",
    "tent",
    "dent",
    "tint",
    "niece",
    "tinder",
    "internet",
    "email",
    "online",
    "meme",
    "emoji",
    "centre",
    "center",
    "rend",
  ])
    assert.ok(hiveWords.includes(word), word);
  const puzzle = makeHive("2026-12-02");
  let state = initialBoard(puzzle);
  for (const word of [
    "NERD",
    "TENT",
    "DENT",
    "TINT",
    "NIECE",
    "TINDER",
    "INTERNET",
  ]) {
    state = stepBoard(puzzle, state, { type: "word", word });
    assert.ok(state.values.includes(word), `${word}: ${state.notice}`);
  }
  assert.equal(
    stepBoard(puzzle, state, { type: "word", word: "NERD" }).notice,
    "Already found",
  );
  assert.equal(
    stepBoard(puzzle, state, { type: "word", word: "NNNN" }).notice,
    "Not in word list",
  );
  assert.deepEqual(restoreBoard(puzzle, state).values, state.values);
});

test("expanding a dictionary preserves verified old completion without accepting a forged completion", () => {
  const expanded = makeHive("2026-12-02");
  const original = { ...expanded, answers: expanded.legacyAnswers };
  let solved = initialBoard(original);
  for (const word of original.answers)
    solved = stepBoard(original, solved, { type: "word", word });
  assert.ok(expanded.answers.length > original.answers.length);
  const restored = restoreBoard(expanded, solved);
  assert.equal(restored.phase, "solved");
  assert.deepEqual(restored.values, solved.values);
  assert.equal(
    restoreBoard(expanded, { ...solved, values: solved.values.slice(1) }).phase,
    "playing",
  );
  assert.equal(
    restoreBoard(expanded, { ...solved, phase: "revealed" }).phase,
    "revealed",
  );
});

test("issued daily puzzles never change", () => {
  assert.equal(
    createHash("sha256").update(hivePuzzles.join(" ")).digest("hex"),
    "12c8f2444e2d5d191af8f06c20a9af14581f7d315a3e2a645ab02e9094925125",
  );
  const p = makeHive("2026-11-30");
  assert.equal(p.center + [...p.outer].sort().join(""), "ABDGINR");
  for (const [seed, expected] of [
    ["2026-12-01", "ABGILMN"],
    ["2026-12-02", "NCDEIRT"],
    ["practice:existing-hive", "GADEILN"],
  ]) {
    const issued = makeHive(seed);
    assert.equal(issued.center + [...issued.outer].sort().join(""), expected);
  }
});

test("scores: four letters earn 1, longer words their length, all seven a bonus", () => {
  assert.equal(wordScore("TIME"), 1);
  assert.equal(wordScore("TIMER"), 5);
  assert.equal(wordScore("MOTIVE"), 6);
  // OVERTIME uses all seven of its letters: 8 for its length, 7 more.
  assert.equal(wordScore("OVERTIME"), 15);
});

test("ranks rise with the share of the maximum and Complete needs every word", () => {
  const p = makeHive("2026-11-30");
  const ranks = rankThresholds(p);
  assert.equal(ranks[0].points, 0);
  assert.equal(ranks.at(-1)!.points, p.maxScore);
  for (let i = 1; i < ranks.length; i++)
    assert.ok(ranks[i].points >= ranks[i - 1].points);
  assert.equal(hiveRank(p, 0).name, "Starting");
  assert.equal(hiveRank(p, p.maxScore - 1).name, "Expert");
  assert.equal(hiveRank(p, p.maxScore).name, "Complete");
});

test("rejections keep the board and explain the first problem", () => {
  const p = makeHive("2026-11-30");
  const s = initialBoard(p);
  const word = (w: string, from = s) =>
    stepBoard(p, from, { type: "word", word: w });
  const outer = p.outer.find((c) => c !== p.center)!;
  assert.equal(word(p.center + outer).notice, "Too short");
  assert.equal(word(outer.repeat(4)).notice, "Missing center letter");
  assert.equal(word(p.center.repeat(5)).notice, "Not in word list");
  const first = word(p.answers[0]);
  assert.deepEqual(first.values, [p.answers[0]]);
  assert.match(first.notice, /^(All seven letters )?\+\d+$/);
  const again = word(p.answers[0], first);
  assert.equal(again.notice, "Already found");
  assert.deepEqual(again.values, first.values);
});

test("finding every word solves the puzzle; finishing early keeps found words", () => {
  const p = makeHive("2026-11-30");
  let s = initialBoard(p);
  for (const w of p.answers) s = stepBoard(p, s, { type: "word", word: w });
  assert.equal(s.phase, "solved");
  let early = stepBoard(p, initialBoard(p), {
    type: "word",
    word: p.answers[1],
  });
  early = stepBoard(p, early, { type: "reveal" });
  assert.equal(early.phase, "revealed");
  assert.deepEqual(early.values, [p.answers[1]]);
  assert.equal(
    stepBoard(p, early, { type: "word", word: p.answers[2] }),
    early,
  );
});

test("restore replays saved words and rejects tampered saves", () => {
  const p = makeHive("2026-11-30");
  let s = initialBoard(p);
  for (const w of p.answers.slice(0, 3))
    s = stepBoard(p, s, { type: "word", word: w });
  const restored = restoreBoard(p, JSON.parse(JSON.stringify(s)));
  assert.deepEqual(restored.values, s.values);
  assert.equal(restored.notice, "");
  assert.equal(restored.phase, "playing");
  const revealed = restoreBoard(p, { ...s, phase: "revealed" });
  assert.equal(revealed.phase, "revealed");
  assert.deepEqual(revealed.values, s.values);
  for (const bad of [
    { values: ["ZZZZ"] },
    { values: [p.answers[0], p.answers[0]] },
    { values: "TIME" },
    { values: [7] },
  ])
    assert.deepEqual(restoreBoard(p, bad), initialBoard(p));
});
