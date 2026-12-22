import { test } from "node:test";
import assert from "node:assert/strict";
import {
  anagramPuzzle,
  numberPuzzle,
  initialQuick,
  stepQuick,
  restoreQuick,
  anagramDeck,
  withAnagramAnswers,
  numberDeck,
  type NumberStep,
} from "../src/games/quick-puzzles.js";
import { hiveWords } from "../src/games/boards/hive-data.js";

test("accepted anagrams validate the dictionary and retain the preferred reveal", () => {
  const puzzle = anagramDeck.find((p) => p.answers.includes("STARE"))!;
  const expanded = withAnagramAnswers(puzzle, "tearsRATEStaresTEARSother");
  assert.deepEqual(expanded.answers, ["STARE", "TEARS", "RATES", "TARES"]);
  assert.deepEqual(puzzle.answers, ["STARE"]);
  for (const invalid of [
    null,
    [],
    {},
    "",
    "tears!",
    "tear!",
    "tears".repeat(50001),
  ])
    assert.throws(() => withAnagramAnswers(puzzle, invalid));
});

test("anagrams use five or six letters, accept alternate words and never open solved", () => {
  assert.ok(anagramDeck.length > 500);
  for (const p of anagramDeck) {
    assert.ok(p.answers.every((w) => /^[A-Z]{5,6}$/.test(w)));
    assert.ok(
      p.answers.every(
        (w) => [...w].sort().join("") === [...p.letters].sort().join(""),
      ),
    );
    assert.ok(!p.answers.includes(p.letters.join("")));
    for (const word of p.answers) {
      let s = initialQuick(p);
      const left = p.letters.map((_, i) => i);
      for (const char of word) {
        const n = left.findIndex((i) => p.letters[i] === char);
        const [index] = left.splice(n, 1);
        s = stepQuick(p, s, { type: "letter", index });
      }
      s = stepQuick(p, s, { type: "submit" });
      assert.equal(s.kind, "answered");
      if (s.kind === "answered") assert.equal(s.correct, true);
      assert.equal(stepQuick(p, s, { type: "clear" }), s);
    }
  }
  assert.deepEqual(anagramPuzzle("test", 7), anagramPuzzle("test", 7));
});

test("six-letter anagrams accept every word that Letter Hive accepts", () => {
  const words = new Map<string, string[]>();
  for (const word of hiveWords) {
    const key = [...word.toUpperCase()].sort().join("");
    words.set(key, [...(words.get(key) ?? []), word.toUpperCase()]);
  }
  const missing = anagramDeck
    .filter((p) => p.letters.length === 6)
    .flatMap((p) =>
      (words.get([...p.letters].sort().join("")) ?? []).filter(
        (word) => !p.answers.includes(word),
      ),
    );
  assert.deepEqual(missing, []);
  const mental = anagramDeck.find((p) => p.answers.includes("MENTAL"))!;
  assert.equal(mental.answers[0], "MENTAL", "The revealed answer stays");
  assert.ok(mental.answers.includes("LAMENT"));
  assert.ok(mental.answers.includes("MANTLE"));
});

test("every easy Number target has a legal exact solution using every number once", () => {
  assert.ok(numberDeck.length > 30);
  for (const p of numberDeck) {
    assert.ok(p.numbers.every((n) => Number.isInteger(n) && n >= 1 && n <= 9));
    let s = initialQuick(p);
    for (const [a, operator, b] of p.solution as NumberStep[]) {
      s = stepQuick(p, s, { type: "choose", id: a });
      s = stepQuick(p, s, { type: "operator", operator });
      s = stepQuick(p, s, { type: "choose", id: b });
    }
    assert.equal(s.kind, "answered");
    if (s.kind === "answered") assert.equal(s.correct, true);
  }
  assert.deepEqual(numberPuzzle("test", 6), numberPuzzle("test", 6));
});

test("invalid saved events, duplicate letters and late edits are rejected", () => {
  const p = anagramPuzzle("test", 0);
  const s = stepQuick(p, initialQuick(p), { type: "letter", index: 0 });
  assert.equal(stepQuick(p, s, { type: "letter", index: 0 }), s);
  assert.equal(restoreQuick(p, [{ type: "letter", index: 999 }]), undefined);
  assert.equal(
    restoreQuick(p, [{ type: "operator", operator: "eval" }]),
    undefined,
  );
  assert.equal(restoreQuick(p, Array(513).fill({ type: "clear" })), undefined);
  const finished = stepQuick(p, s, { type: "reveal" });
  assert.equal(stepQuick(p, finished, { type: "reveal" }), finished);
  assert.equal(stepQuick(p, finished, { type: "submit" }), finished);
});

test("number operations preserve instances and undo without evaluating text", () => {
  const p = {
    kind: "numbertarget" as const,
    numbers: [3, 3, 8, 8],
    solution: [],
  };
  let s = initialQuick(p);
  for (const event of [
    { type: "choose", id: 4 },
    { type: "operator", operator: "/" },
    { type: "choose", id: 1 },
    { type: "choose", id: 2 },
    { type: "operator", operator: "-" },
    { type: "choose", id: 5 },
    { type: "choose", id: 8 },
    { type: "operator", operator: "/" },
    { type: "choose", id: 7 },
  ])
    s = stepQuick(p, s, event);
  assert.equal(s.kind, "answered");
  if (s.kind === "answered") assert.equal(s.correct, true);
  const q = {
    kind: "numbertarget" as const,
    numbers: [1, 1, 2, 3],
    solution: [],
  };
  let v = initialQuick(q);
  for (const e of [
    { type: "choose", id: 1 },
    { type: "operator", operator: "-" },
    { type: "choose", id: 2 },
  ])
    v = stepQuick(q, v, e);
  const combined = v;
  for (const e of [
    { type: "choose", id: 4 },
    { type: "operator", operator: "/" },
  ])
    v = stepQuick(q, v, e);
  assert.equal(stepQuick(q, v, { type: "choose", id: 3 }), v);
  assert.equal(stepQuick(q, v, { type: "choose", id: 999 }), v);
  const undo = stepQuick(q, combined, { type: "undo" });
  assert.equal(undo.kind, "calculating");
  if (undo.kind === "calculating") assert.equal(undo.terms.length, 4);
});
