import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  makeSet,
  preparePuzzles,
  rankingPuzzle,
  restoreSession,
  roundCount,
  scoreSet,
  transition,
  newSession,
} from "../src/games/rot-puzzles.js";
import {
  exactCountryMatch,
  searchCountries,
} from "../src/games/country-search.js";
import type { ShapeRow } from "../src/games/rot-types.js";
import type { JsonValue } from "../src/types.js";

const raw = JSON.parse(
  readFileSync("dist/games/data/shaperot.json", "utf8"),
) as JsonValue;
const data = preparePuzzles("shaperot", raw);
if (data.kind !== "shaperot") throw new Error("Expected Shapes data");
const ids = (set: ReturnType<typeof makeSet>) =>
  (set as ShapeRow[]).map(([id]) => id);

test("every asked outline is a searchable country the player can type exactly", () => {
  const names = new Map(data.countries.map((c) => [c.id, c]));
  for (const [id] of data.items) {
    const country = names.get(id);
    assert.ok(country, `${id} is asked but cannot be answered`);
    assert.ok(exactCountryMatch(country, country.name));
    assert.ok(
      searchCountries(data.countries, country.name).some((c) => c.id === id),
      `${country.name} is not offered when typed in full`,
    );
  }
});

test("practice levels draw from the matching recognisability tiers", () => {
  const levels = { easy: [1], standard: [1, 2], hard: [3] } as const;
  for (const [level, allowed] of Object.entries(levels)) {
    for (let n = 0; n < 40; n++) {
      const set = makeSet(
        "shaperot",
        data,
        `practice:${n}`,
        0,
        level as keyof typeof levels,
      ) as ShapeRow[];
      assert.equal(set.length, roundCount);
      assert.equal(new Set(ids(set)).size, roundCount);
      for (const row of set)
        assert.ok(
          (allowed as readonly number[]).includes(row[1]),
          `${level} asked ${row[0]}`,
        );
    }
  }
});

test("the daily set is shared, standard and identified only by country ids", () => {
  const day = "2026-12-01";
  const set = makeSet("shaperot", data, day);
  assert.deepEqual(ids(set), ids(makeSet("shaperot", data, day)));
  assert.notDeepEqual(ids(set), ids(makeSet("shaperot", data, "2026-12-02")));
  assert.ok((set as ShapeRow[]).every((row) => row[1] <= 2));
  assert.equal(rankingPuzzle("shaperot", set), JSON.stringify(ids(set)));
});

test("one named country or a shown answer settles each round; scores count exact ids", () => {
  const day = "2026-12-01";
  const questions = makeSet("shaperot", data, day);
  const answers = ids(questions);
  let state = newSession(day);
  state = transition("shaperot", data, questions, state, {
    type: "name",
    country: "not-a-country",
  });
  assert.equal(state.answers.length, 0);
  state = transition("shaperot", data, questions, state, {
    type: "name",
    country: answers[0]!,
  });
  assert.deepEqual(state.answers, [answers[0]]);
  // A second guess on a settled round does nothing.
  assert.equal(
    transition("shaperot", data, questions, state, {
      type: "name",
      country: answers[1]!,
    }),
    state,
  );
  const wrong = answers[0] === "FR" ? "ES" : "FR";
  const full = [answers[0]!, wrong, null, answers[3]!, answers[4]!];
  assert.equal(scoreSet("shaperot", questions, full).total, 3);
  const saved = { seed: day, index: roundCount, answers: full, draft: [] };
  assert.equal(
    restoreSession("shaperot", data, questions, saved, day).index,
    roundCount,
  );
  for (const bad of [["XX"], [7], [["FR"]]])
    assert.equal(
      restoreSession(
        "shaperot",
        data,
        questions,
        { seed: day, index: 1, answers: bad as never, draft: [] },
        day,
      ).index,
      0,
    );
});
