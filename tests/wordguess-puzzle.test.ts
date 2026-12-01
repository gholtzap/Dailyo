import { makeWordGuess } from "../src/games/boards/wordguess-generator.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { scoreGuess, letterMarks } from "../src/games/boards/wordguess.js";
import { wordguessAnswers } from "../src/games/boards/wordguess-answers.js";
import {
  initialBoard,
  restoreBoard,
  stepBoard,
} from "../src/games/board-state.js";

const marks = (guess: string, answer: string) =>
  scoreGuess(guess, answer)
    .map((m) => ({ hit: "G", near: "Y", miss: "." })[m])
    .join("");

test("repeated letters are marked elsewhere only as often as they remain unmatched", () => {
  // One unmatched E in the answer: only the first extra E is elsewhere.
  assert.equal(marks("EERIE", "THEME"), "Y...G");
  // An exact match takes precedence over an earlier misplaced copy.
  assert.equal(marks("SASSY", "CLASS"), "YY.G.");
  assert.equal(marks("LEVEL", "HELLO"), "YG..Y");
  assert.equal(marks("LLAMA", "HELLO"), "YY...");
  assert.equal(marks("SPEED", "ABIDE"), "..Y.Y");
  assert.equal(marks("ROBOT", "FLOOR"), "YY.G.");
  assert.equal(marks("ALLOW", "LOYAL"), "YYYY.");
  assert.equal(marks("CRANE", "CRANE"), "GGGGG");
  assert.equal(marks("MUMMY", "MAGIC"), "G....");
});

test("the keyboard keeps each letter's best-known mark", () => {
  const keys = letterMarks(["EERIE", "THEME"], "THEME");
  assert.equal(keys.E, "hit");
  assert.equal(keys.R, "miss");
  assert.equal(keys.T, "hit");
  assert.equal(letterMarks(["EMBER"], "THEME").E, "near");
  // A letter seen both elsewhere and missing keeps the stronger elsewhere.
  assert.equal(letterMarks(["LLAMA"], "HELLO").L, "near");
});

test("answers are distinct common words with no plurals ending in s", () => {
  assert.ok(wordguessAnswers.length >= 1800);
  assert.equal(new Set(wordguessAnswers).size, wordguessAnswers.length);
  for (const word of wordguessAnswers) {
    assert.match(word, /^[a-z]{5}$/);
    if (word.endsWith("s")) assert.match(word, /(?:ss|us|is)$/, word);
  }
  const guesses = JSON.parse(
    readFileSync("dist/games/data/wordguess-guesses.json", "utf8"),
  ) as string;
  assert.match(guesses, /^(?:[A-Z]{5})+$/);
  const extra = guesses.match(/.{5}/g)!;
  assert.equal(new Set(extra).size, extra.length);
  const answers = new Set(wordguessAnswers.map((w) => w.toUpperCase()));
  assert.ok(extra.every((w) => !answers.has(w)));
  for (const blocked of ["WHORE", "PENIS", "NIGGA", "SLUTS", "DYKES"])
    assert.ok(!answers.has(blocked) && !extra.includes(blocked), blocked);
});

test("daily answers do not repeat until the whole list has been used", () => {
  const seen = new Set<string>();
  const start = Date.parse("2026-12-01T00:00:00Z");
  for (let n = 0; n < wordguessAnswers.length; n++) {
    const day = new Date(start + n * 86400000).toISOString().slice(0, 10);
    const p = makeWordGuess(day);
    assert.deepEqual(p, makeWordGuess(day));
    seen.add(p.answer);
  }
  assert.equal(seen.size, wordguessAnswers.length);
  assert.match(makeWordGuess("practice:abc").answer, /^[A-Z]{5}$/);
});

test("only known five-letter guesses use a try; six misses end the game", () => {
  const p = makeWordGuess("2026-12-01");
  const wrong = p.answer === "CRANE" ? "SLATE" : "CRANE";
  let s = initialBoard(p);
  const before = s;
  s = stepBoard(p, s, { type: "guess", word: "QZXJV", known: false });
  assert.equal(s.values.length, 0);
  assert.equal(s.notice, "Not in the word list");
  s = stepBoard(p, s, { type: "guess", word: "CRA", known: false });
  assert.equal(s.values.length, 0);
  assert.equal(s.notice, "Not enough letters");
  s = stepBoard(p, before, { type: "guess", word: wrong, known: true });
  assert.deepEqual(s.values, [wrong]);
  assert.equal(
    stepBoard(p, s, { type: "guess", word: wrong, known: true }).values.length,
    1,
  );
  // The answer itself is always accepted, even before the word list loads.
  const won = stepBoard(p, s, { type: "guess", word: p.answer, known: false });
  assert.equal(won.phase, "solved");
  assert.equal(
    stepBoard(p, won, { type: "guess", word: wrong, known: true }),
    won,
  );
  const fillers = [
    "CRANE",
    "SLATE",
    "MOUNT",
    "PIZZA",
    "GHOST",
    "BLIMP",
    "DUCKY",
  ]
    .filter((w) => w !== p.answer)
    .slice(0, 6);
  let lost = initialBoard(p);
  for (const word of fillers)
    lost = stepBoard(p, lost, { type: "guess", word, known: true });
  assert.equal(lost.phase, "failed");
  assert.equal(lost.values.length, 6);

  // Reload restores accepted guesses and rejects edited saves.
  assert.deepEqual(restoreBoard(p, lost).values, lost.values);
  assert.equal(restoreBoard(p, lost).phase, "failed");
  assert.equal(restoreBoard(p, won).phase, "solved");
  assert.deepEqual(
    restoreBoard(p, { ...lost, values: [...lost.values, "EXTRA"] }).values,
    [],
  );
  assert.deepEqual(restoreBoard(p, { values: ["no!"] }).values, []);
  const shown = stepBoard(p, s, { type: "reveal" });
  assert.equal(shown.phase, "revealed");
  assert.equal(restoreBoard(p, shown).phase, "revealed");
  assert.deepEqual(restoreBoard(p, shown).values, [wrong]);
});
