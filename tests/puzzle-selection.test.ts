import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import fixture from "./fixtures/puzzle-selection.json" with { type: "json" };
import * as quick from "../src/games/quick-puzzles.js";
import * as chess from "../src/games/chess-puzzles.js";
import * as visual from "../src/games/visual-puzzles.js";
const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
// A faster selector must retain every bank entry, issued choice, tile order and
// Chess difficulty progression, including when rounds are revisited out of order.
test("fixed banks and seeded Rush selections retain their issued output", () => {
  assert.equal(hash([quick.anagramDeck, quick.numberDeck]), fixture.banks);
  const data = chess.prepareChess(
    JSON.parse(readFileSync("dist/games/data/chessrot.json", "utf8")),
  );
  for (const [seed, expected] of Object.entries(fixture.runs)) {
    const rows: Record<string, unknown> = {
      quick: Array.from({ length: 40 }, (_, r) => [
        quick.anagramPuzzle(seed, r),
        quick.numberPuzzle(seed, r),
      ]),
    };
    for (const game of visual.visualGames) {
      const items = visual.prepareVisual(
        game,
        JSON.parse(readFileSync(`dist/games/data/${game}.json`, "utf8")),
      );
      rows[game] = Array.from({ length: 12 }, (_, r) =>
        visual.visualSet(game, items, seed, true, r),
      );
    }
    rows.chess = Array.from({ length: 64 }, (_, r) =>
      chess.chessSet(data, seed, { rush: r }),
    );
    assert.equal(hash(rows), expected, seed);
    assert.deepEqual(
      chess.chessSet(data, seed, { rush: 3 }),
      (rows.chess as chess.ChessPuzzle[][])[3],
    );
  }
});
