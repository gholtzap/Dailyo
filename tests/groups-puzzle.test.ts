import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGroups } from "../src/games/boards/groups.js";
import { initialBoard, stepBoard } from "../src/games/board-state.js";
import { createHash } from "node:crypto";
import {
  groupChallenges,
  openingGroups,
  openingCategoryNames,
} from "../src/games/boards/group-challenges.js";

test("issued Groups puzzles stay unchanged while new games contain authored wordplay", () => {
  assert.equal(
    createHash("sha256")
      .update(JSON.stringify(makeGroups("2026-12-01")))
      .digest("hex"),
    "03a827cd43a66f5acc1b71bd097ec7a6963305c3ba0557245e5249f411eb87b9",
  );
  const seen = new Set<string>();
  const seeds = Array.from(
    { length: 500 },
    (_, n) => `practice:challenge-${n}`,
  );
  seeds.push(
    ...Array.from(
      { length: 28 },
      (_, n) => `2026-12-${String(n + 2).padStart(2, "0")}`,
    ),
  );
  for (const seed of seeds) {
    const puzzle = makeGroups(seed);
    assert.deepEqual(makeGroups(seed), puzzle);
    assert.equal(new Set(puzzle.items).size, 16);
    const trio = groupChallenges.find((groups) =>
      groups.every((g) => puzzle.groups.some((p) => p.name === g.name)),
    );
    assert.ok(trio, `${seed}: missing authored wordplay`);
    assert.ok(
      openingCategoryNames.has(puzzle.groups[0].name),
      `${seed}: missing approachable opening`,
    );
    assert.deepEqual(
      puzzle.groups[0],
      openingGroups.find((g) => g.name === puzzle.groups[0].name),
      `${seed}: opening must use the reviewed words, not a legacy namesake`,
    );
    assert.deepEqual(
      puzzle.groups.slice(1),
      trio,
      `${seed}: connections must retain their authored difficulty order`,
    );
    seen.add(trio[0].name);
  }
  assert.equal(seen.size, groupChallenges.length);
  assert.equal(openingGroups.length, openingCategoryNames.size);
  for (const trio of groupChallenges) {
    assert.equal(trio.length, 3);
    assert.equal(new Set(trio.flatMap((g) => g.words)).size, 12);
    assert.ok(trio.every((g) => g.words.length === 4));
  }
});
test("Groups has sixteen distinct words and accepts each intended partition exactly once", () => {
  for (let n = 0; n < 100; n++) {
    const p = makeGroups(`groups:${n}`);
    assert.equal(new Set(p.items).size, 16);
    let s = initialBoard(p);
    for (const group of p.groups) {
      for (const word of group.words)
        s = stepBoard(p, s, { type: "cell", index: p.items.indexOf(word) });
      s = stepBoard(p, s, { type: "check" });
    }
    assert.equal(s.phase, "solved");
    assert.equal(s.found.length, 4);
    assert.equal(s.mistakes, 0);
    assert.equal(stepBoard(p, s, { type: "check" }), s);
  }
});
test("a repeated incorrect group cannot consume another mistake", () => {
  const p = makeGroups("repeat");
  let s = initialBoard(p);
  const mixed = p.groups.map((g) => p.items.indexOf(g.words[0]));
  for (const i of mixed) s = stepBoard(p, s, { type: "cell", index: i });
  s = stepBoard(p, s, { type: "check" });
  assert.equal(s.mistakes, 1);
  s = stepBoard(p, s, { type: "check" });
  assert.equal(s.mistakes, 1);
});
