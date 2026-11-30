import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  findMove,
  isCheckmate,
  legalMoves,
  parseFen,
  perft,
  play,
  san,
  toUci,
} from "../src/games/chess-rules.js";
import {
  chessOutcome,
  chessPuzzleId,
  chessSet,
  DAILY_BANDS,
  gradeChess,
  prepareChess,
  startPosition,
} from "../src/games/chess-puzzles.js";
import type { JsonValue } from "../src/types.js";
import { grade } from "../api/daily-score.js";

// Published perft counts cover castling, en passant, promotion, pins and checks.
const perftCases: [string, number[]][] = [
  [
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    [20, 400, 8902, 197281],
  ],
  [
    "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
    [48, 2039, 97862],
  ],
  ["8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", [14, 191, 2812, 43238]],
  [
    "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",
    [6, 264, 9467],
  ],
  [
    "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8",
    [44, 1486, 62379],
  ],
  [
    "r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10",
    [46, 2079, 89890],
  ],
];
for (const [fen, counts] of perftCases)
  test(`legal move counts match published perft results: ${fen}`, () => {
    const position = parseFen(fen);
    counts.forEach((count, depth) =>
      assert.equal(perft(position, depth + 1), count, `depth ${depth + 1}`),
    );
  });

test("moves are written in standard notation with disambiguation, checks and promotion", () => {
  const cases: [string, string, string][] = [
    ["rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", "g1f3", "Nf3"],
    ["r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "e1g1", "O-O"],
    ["r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "e1c1", "O-O-O"],
    ["7k/8/8/8/8/8/8/R3R1K1 w - - 0 1", "a1d1", "Rad1"],
    ["7k/8/8/8/R7/8/8/R5K1 w - - 0 1", "a1a2", "R1a2"],
    ["6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "a1a8", "Ra8#"],
    ["8/4P1k1/8/8/8/8/8/6K1 w - - 0 1", "e7e8q", "e8=Q"],
    ["8/4P3/8/8/8/8/8/k5K1 w - - 0 1", "e7e8n", "e8=N"],
    ["4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", "e5d6", "exd6"],
    ["8/4k3/8/3pP3/8/8/8/4K3 w - d6 0 1", "e5d6", "exd6+"],
    ["4k3/8/8/2Pp4/8/8/8/4K3 w - d6 0 1", "c5d6", "cxd6"],
  ];
  for (const [fen, uci, expected] of cases) {
    const position = parseFen(fen);
    const move = findMove(position, uci);
    assert.ok(move, uci);
    assert.equal(toUci(move), uci);
    assert.equal(san(position, move), expected);
  }
});

test("pinned pieces, castling through check and illegal input are rejected", () => {
  // The e2 knight is pinned to the king by the e8 rook.
  const pinned = parseFen("4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1");
  assert.equal(findMove(pinned, "e2c3"), undefined);
  // f1 is attacked, so White cannot castle short.
  const attacked = parseFen("5rk1/8/8/8/8/8/8/4K2R w K - 0 1");
  assert.equal(findMove(attacked, "e1g1"), undefined);
  assert.equal(findMove(attacked, "e1e9"), undefined);
  assert.equal(findMove(attacked, "h1h1"), undefined);
  assert.throws(() => parseFen("not a position"));
  assert.throws(() => parseFen("8/8/8/8/8/8/8/8 w - - 0 1"));
});

const data = prepareChess(
  JSON.parse(readFileSync("dist/games/data/chessrot.json", "utf8")),
);

test("every bundled puzzle is legal, ends with the player's move and is solved by its line", () => {
  for (const puzzle of [...data.puzzles, ...data.mates]) {
    let position = parseFen(puzzle.fen);
    for (const uci of [puzzle.setup, ...puzzle.solution]) {
      const move = findMove(position, uci);
      assert.ok(move, `${puzzle.id}: ${uci}`);
      position = play(position, move);
    }
    assert.equal(puzzle.solution.length % 2, 1, puzzle.id);
    const moves = puzzle.solution.filter((_, i) => i % 2 === 0);
    assert.equal(chessOutcome(puzzle, { moves, revealed: false }), "solved");
  }
  for (const puzzle of data.mates) {
    assert.equal(puzzle.solution.length, 1, puzzle.id);
    assert.ok(
      isCheckmate(
        play(
          startPosition(puzzle),
          findMove(startPosition(puzzle), puzzle.solution[0]!)!,
        ),
      ),
      puzzle.id,
    );
  }
  assert.ok(data.puzzles.length >= 2000);
  assert.ok(data.mates.length >= 1000);
});

test("any checkmating move solves a puzzle; any other wrong move fails it", () => {
  let alternatives = 0;
  // Every move of a spread of 300 mate-in-one puzzles keeps this test quick.
  for (const puzzle of data.mates.filter((_, i) => i % 4 === 0).slice(0, 300)) {
    const start = startPosition(puzzle);
    for (const move of legalMoves(start)) {
      const uci = toUci(move);
      const mates = isCheckmate(play(start, move));
      assert.equal(
        chessOutcome(puzzle, { moves: [uci], revealed: false }),
        mates ? "solved" : "failed",
      );
      if (mates && uci !== puzzle.solution[0]) alternatives++;
    }
  }
  assert.ok(
    alternatives > 0,
    "The pool includes puzzles with more than one mate",
  );
  const puzzle = data.puzzles.find((p) => p.solution.length >= 3)!;
  const start = startPosition(puzzle);
  const wrong = legalMoves(start)
    .map(toUci)
    .find(
      (uci) =>
        uci !== puzzle.solution[0] &&
        !isCheckmate(play(start, findMove(start, uci)!)),
    )!;
  assert.equal(
    chessOutcome(puzzle, { moves: [wrong], revealed: false }),
    "failed",
  );
  // Nothing may follow a failed move, and illegal or extra moves are invalid.
  assert.equal(
    chessOutcome(puzzle, {
      moves: [wrong, puzzle.solution[2]!],
      revealed: false,
    }),
    undefined,
  );
  assert.equal(
    chessOutcome(puzzle, { moves: ["a1a1"], revealed: false }),
    undefined,
  );
  assert.equal(
    chessOutcome(puzzle, { moves: [puzzle.solution[0]!], revealed: false }),
    "playing",
  );
  assert.equal(
    chessOutcome(puzzle, { moves: [puzzle.solution[0]!], revealed: true }),
    "revealed",
  );
  assert.equal(
    chessOutcome(puzzle, { moves: [wrong], revealed: true }),
    undefined,
  );
});

test("daily sets rise in rating, differ by day and are graded from the moves played", () => {
  const seen = new Set<string>();
  for (let day = 1; day <= 60; day++) {
    const date = `2026-12-${String((day % 28) + 1).padStart(2, "0")}:${day}`;
    const set = chessSet(data, date);
    assert.deepEqual(set, chessSet(data, date));
    assert.equal(set.length, DAILY_BANDS.length);
    set.forEach((puzzle, i) => {
      const [low, high] = DAILY_BANDS[i]!;
      assert.ok(
        puzzle.rating >= low && puzzle.rating < high,
        `${puzzle.id} ${puzzle.rating}`,
      );
    });
    seen.add(set.map((p) => p.id).join());
  }
  assert.equal(seen.size, 60);
  const set = chessSet(data, "2026-12-01");
  const answers = set.map((p) => ({
    moves: p.solution.filter((_, i) => i % 2 === 0),
    revealed: false,
  }));
  assert.equal(gradeChess(set, answers as JsonValue[]), set.length);
  answers[0] = { moves: [], revealed: true };
  assert.equal(gradeChess(set, answers as JsonValue[]), set.length - 1);
  assert.equal(gradeChess(set, answers.slice(1) as JsonValue[]), undefined);
  assert.equal(
    gradeChess(set, [
      { moves: [], revealed: false },
      ...answers.slice(1),
    ] as JsonValue[]),
    undefined,
  );
  for (const level of ["easy", "standard", "hard"] as const) {
    const practice = chessSet(data, "practice:x", { difficulty: level });
    assert.equal(practice.length, DAILY_BANDS.length);
    for (let i = 1; i < practice.length; i++)
      assert.ok(practice[i]!.rating >= practice[i - 1]!.rating);
  }
  const rush = chessSet(data, "rush:x", { rush: 3 });
  assert.equal(rush.length, 1);
  assert.ok(data.mates.includes(rush[0]!));
});

test("Rush draws mate-in-one puzzles that get harder by round without repeating", () => {
  const rounds = Array.from(
    { length: 40 },
    (_, round) =>
      chessSet(data, "rush:chessrot:2026-12-01:run", { rush: round })[0]!,
  );
  assert.equal(new Set(rounds.map((p) => p.id)).size, rounds.length);
  rounds.forEach((puzzle, round) => {
    assert.ok(data.mates.includes(puzzle));
    assert.ok(puzzle.rating < 1000 + round * 100, `${round}: ${puzzle.rating}`);
  });
  assert.notDeepEqual(
    rounds.map((p) => p.id),
    Array.from(
      { length: 40 },
      (_, round) =>
        chessSet(data, "rush:chessrot:2026-12-01:other", { rush: round })[0]!
          .id,
    ),
  );
});

test("the scores API grades a daily Chess result from the bundled puzzles", () => {
  const day = "2026-12-03";
  const set = chessSet(data, day);
  const answers = set.map((p, i) =>
    i === 1
      ? { moves: [], revealed: true }
      : { moves: p.solution.filter((_, j) => j % 2 === 0), revealed: false },
  ) as JsonValue[];
  const id = chessPuzzleId(set);
  assert.equal(grade(id, "chessrot", day, answers), set.length - 1);
  assert.equal(grade(id, "chessrot", "2026-12-04", answers), undefined);
  assert.equal(grade(id, "chessrot", day, answers.slice(1)), undefined);
  assert.equal(
    grade(id, "chessrot", day, [
      { moves: ["a1a1"], revealed: false },
      ...answers.slice(1),
    ]),
    undefined,
  );
});
