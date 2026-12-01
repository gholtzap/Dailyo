import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rareTriviaCategories } from "../src/games/rare-data.js";
import {
  rareDeck,
  rareExpandedLaunch,
  gradeRare,
  newRarePracticeSeed,
  rareExpandedPracticePrefix,
} from "../src/games/rare-state.js";

test("Rare expansion preserves issued editions and keeps the everyday question mix", () => {
  const issued = JSON.parse(
    readFileSync(
      new URL("./fixtures/rare-previous-edition.json", import.meta.url),
      "utf8",
    ),
  );
  for (const [seed, expected] of Object.entries(issued))
    assert.deepEqual(rareDeck(seed), expected);
  assert.ok(newRarePracticeSeed().startsWith(rareExpandedPracticePrefix));
  const seen = new Set<string>();
  for (let i = 0; i < 2000; i++) {
    const deck = rareDeck(`${rareExpandedPracticePrefix}content-${i}`);
    assert.equal(deck.filter((c) => c.group === "everyday").length, 4);
    assert.equal(deck.filter((c) => c.group === "nature").length, 1);
    assert.equal(deck.filter((c) => c.group === "entertainment").length, 1);
    assert.equal(deck.filter((c) => c.group === "wildcard").length, 1);
    for (const c of deck) seen.add(c.id);
  }
  const dailySeen = new Set<string>();
  for (let i = 0; i < 135; i++) {
    const day = new Date(
      Date.parse(rareExpandedLaunch + "T00:00:00Z") + i * 86400000,
    )
      .toISOString()
      .slice(0, 10);
    for (const c of rareDeck(day)) dailySeen.add(c.id);
  }
  assert.equal(rareTriviaCategories.length, 130);
  for (const c of rareTriviaCategories) {
    assert.ok(seen.has(c.id), c.id);
    assert.ok(dailySeen.has(c.id), `Daily: ${c.id}`);
    for (const a of c.answers)
      for (const alias of [a.name, ...a.aliases])
        assert.equal(gradeRare(c, alias)?.name, a.name, `${c.id}: ${alias}`);
  }
});
