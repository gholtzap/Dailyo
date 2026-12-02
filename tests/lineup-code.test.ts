import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decodeLineup,
  encodeLineup,
  lineupLinkIds,
} from "../src/daily/lineup-code.js";
import { feedCatalog } from "../src/daily/lineup.js";

// Protocol risks: collisions, lost order, BigInt truncation, unstable IDs,
// malformed/unbounded input, and future catalog additions changing old links.
test("permanent IDs cover the daily catalog and preserve published codes", () => {
  assert.deepEqual(
    new Set(lineupLinkIds),
    new Set(feedCatalog.map((g) => g.id)),
  );
  assert.equal(encodeLineup(["wordguess"]), "A");
  assert.equal(encodeLineup(["groups"]), "B");
  assert.equal(encodeLineup(["wordguess", "groups"]), "a");
  assert.equal(encodeLineup(["groups", "wordguess"]), "z");
  assert.equal(encodeLineup(["wordguess", "groups", "hive"]), "Kk");
  assert.deepEqual(decodeLineup("Kk"), ["wordguess", "groups", "hive"]);
});

test("every queue over the first eight IDs has a distinct rank", () => {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const ranks = new Set<number>();
  function visit(queue: string[], remaining: string[]) {
    if (queue.length) {
      const code = encodeLineup(queue);
      assert.deepEqual(decodeLineup(code), queue);
      const rank = [...code].reduce(
        (n, ch) => n * 64 + alphabet.indexOf(ch),
        0,
      );
      assert.equal(ranks.has(rank), false);
      ranks.add(rank);
    }
    for (const id of remaining)
      visit(
        [...queue, id],
        remaining.filter((other) => other !== id),
      );
  }
  visit([], [...lineupLinkIds.slice(0, 8)]);
  assert.equal(ranks.size, 109600);
});

test("all games and large ranks round trip without Number precision loss", () => {
  for (const ids of [lineupLinkIds, [...lineupLinkIds].reverse()]) {
    for (let length = 1; length <= ids.length; length++) {
      const queue = ids.slice(0, length);
      assert.deepEqual(decodeLineup(encodeLineup(queue)), queue);
    }
  }
  assert.ok(encodeLineup([...lineupLinkIds].reverse()).length <= 16);
});

test("invalid codes and invalid queues cannot silently become another queue", () => {
  for (const code of [
    "",
    "AA",
    "AB",
    "A=",
    "a/b",
    "a+b",
    "%41",
    " N",
    "N\n",
    "_".repeat(16),
    "A".repeat(100000),
  ])
    assert.equal(decodeLineup(code), null);
  for (const queue of [[], ["missing"], ["groups", "groups"]])
    assert.throws(() => encodeLineup(queue));
});

// Short lineups must stay short even when they include the last catalog entry.
// This also independently checks that the initial length blocks contain no gaps.
test("all one-, two-, and three-game queues occupy consecutive short codes", () => {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const ranks = new Set<number>();
  function visit(queue: string[], remaining: string[]) {
    if (queue.length) {
      const code = encodeLineup(queue);
      assert.ok(code.length <= queue.length);
      assert.deepEqual(decodeLineup(code), queue);
      const rank = [...code].reduce(
        (n, ch) => n * 64 + alphabet.indexOf(ch),
        0,
      );
      assert.equal(ranks.has(rank), false);
      ranks.add(rank);
    }
    if (queue.length === 3) return;
    for (const id of remaining)
      visit(
        [...queue, id],
        remaining.filter((other) => other !== id),
      );
  }
  visit([], [...lineupLinkIds.slice(0, 26)]);
  assert.equal(ranks.size, 16276);
  assert.equal(Math.min(...ranks), 0);
  assert.equal(Math.max(...ranks), ranks.size - 1);
});
