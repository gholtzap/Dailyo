import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  rareDeck,
  gradeRare,
  normalizeRare,
  newRarePracticeSeed,
} from "../src/games/rare-state.js";
import {
  rareCalendarCategories,
  rareCalendarDeck,
} from "../src/games/rare-calendar.js";
import {
  rareVocabularyCategories,
  rareVocabularyPracticePrefix,
  rareVocabularyPracticeDeck,
  restoreVocabularyPracticeDeck,
  rememberVocabularyPractice,
} from "../src/games/rare-vocabulary.js";

test("the vocabulary edition preserves issued dates and saved calendar practice", () => {
  const issued = JSON.parse(
    readFileSync(
      new URL("./fixtures/rare-vocabulary-issued.json", import.meta.url),
      "utf8",
    ),
  );
  for (const [seed, hash] of Object.entries(issued))
    assert.equal(
      createHash("sha256")
        .update(JSON.stringify(rareDeck(seed)))
        .digest("hex"),
      hash,
      seed,
    );
  assert.ok(newRarePracticeSeed().startsWith(rareVocabularyPracticePrefix));
});
test("the new edition has all 20 broad categories and more than ten times the original vocabulary", () => {
  assert.equal(rareVocabularyCategories.length, 210);
  const expanded = rareVocabularyCategories.filter((c) =>
    c.id.startsWith("wordnet-"),
  );
  assert.equal(expanded.length, 20);
  const words = expanded.flatMap((c) =>
    c.answers.flatMap((a) => [a.name, ...a.aliases]),
  );
  assert.ok(words.length >= 1893 * 10);
  assert.ok(new Set(words.map(normalizeRare)).size >= 16650);
  for (const category of expanded) {
    const seen = new Map<string, string>();
    for (const answer of category.answers) {
      assert.ok([25, 50, 75, 100].includes(answer.points));
      for (const form of [answer.name, ...answer.aliases]) {
        const key = normalizeRare(form);
        assert.ok(
          !seen.has(key) || seen.get(key) === answer.name,
          `${category.id}: ${form}`,
        );
        seen.set(key, answer.name);
        assert.equal(gradeRare(category, form), answer, form);
      }
    }
  }
});
test("broad prompts accept specific words and synonyms in the right scope", () => {
  for (const [id, words, wrong] of [
    ["animals", ["axolotl", "African elephant", "capybara"], "violin"],
    ["plants", ["sequoia", "Venus flytrap", "oak"], "penguin"],
    ["instruments", ["didgeridoo", "sax", "saxophone"], "cucumber"],
    ["foods", ["hummus", "humus", "falafel"], "granite"],
  ] as const) {
    const c = rareVocabularyCategories.find((c) => c.id === `wordnet-${id}`)!;
    for (const word of words)
      assert.ok(gradeRare(c, ` ${word.toUpperCase()} `), word);
    assert.equal(gradeRare(c, wrong), undefined);
  }
});
test("new Daily and Practice keep the balanced calendar and avoid repeat dives", () => {
  let history: unknown = [];
  const seen = new Set<string>();
  const prior: string[][] = [];
  for (let i = 0; i < 31; i++) {
    const deck = rareVocabularyPracticeDeck(
      `${rareVocabularyPracticePrefix}${i}`,
      history,
    );
    const ids = deck.map((c) => c.id);
    assert.deepEqual(restoreVocabularyPracticeDeck(ids), deck);
    assert.equal(
      new Set(deck.filter((c) => c.group === "everyday").map((c) => c.topic))
        .size,
      4,
    );
    for (const group of ["nature", "entertainment", "wildcard"])
      assert.equal(deck.filter((c) => c.group === group).length, 1);
    assert.ok(
      !prior
        .slice(-29)
        .flat()
        .some((id) => ids.includes(id)),
    );
    ids.forEach((id) => seen.add(id));
    history = rememberVocabularyPractice(history, deck);
    prior.push(ids);
  }
  assert.equal(seen.size, 210);
  assert.equal(
    restoreVocabularyPracticeDeck(Array(7).fill("wordnet-plants")),
    undefined,
  );
  for (let i = 0; i < 30; i++) {
    const day = new Date(Date.UTC(2026, 11, 4 + i)).toISOString().slice(0, 10);
    assert.deepEqual(
      rareDeck(day).map((c) => c.group),
      rareCalendarDeck(day).map((c) => c.group),
    );
    assert.deepEqual(
      rareDeck(day).map((c) => c.topic),
      rareCalendarDeck(day).map((c) => c.topic),
    );
  }
  assert.equal(rareCalendarCategories.length, 210);
});
