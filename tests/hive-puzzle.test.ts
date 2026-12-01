import { makeHive } from "../src/games/boards/hive-generator.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  wordScore,
  hiveRank,
  rankThresholds,
  usesAllLetters,
} from "../src/games/boards/hive.js";
import { hivePuzzles, hiveWords } from "../src/games/boards/hive-data.js";
import {
  initialBoard,
  restoreBoard,
  stepBoard,
} from "../src/games/board-state.js";

test("every puzzle has 20 to 60 words and one that uses all seven letters", () => {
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
    assert.ok(
      p.answers.length >= 20 && p.answers.length <= 60,
      `${key}: ${p.answers.length} words`,
    );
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
    "thee",
    "baud",
  ])
    assert.ok(!hiveWords.includes(blocked), blocked);
});

test("issued daily puzzles never change", () => {
  const p = makeHive("2026-11-30");
  assert.equal(p.center + [...p.outer].sort().join(""), "ABDGINR");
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
