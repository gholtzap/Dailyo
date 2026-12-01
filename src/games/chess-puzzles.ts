import type { JsonValue } from "../types.js";
import { cachedRun, shuffle } from "../daily/puzzles.js";
import type { PracticeDifficulty } from "./difficulty.js";
import { findMove, isCheckmate, parseFen, play } from "./chess-rules.js";
import type { Position } from "./chess-rules.js";

export interface ChessPuzzle {
  id: string;
  /** The position before the opponent's setup move. */
  fen: string;
  setup: string;
  /** Player and opponent moves in UCI, alternating and ending with the player's. */
  solution: string[];
  rating: number;
}
export interface ChessData {
  puzzles: ChessPuzzle[];
  /** Mate-in-one puzzles for Rush. */
  mates: ChessPuzzle[];
}
/** The moves the player made, and whether they asked to see the answer. */
export interface ChessAnswer {
  moves: string[];
  revealed: boolean;
}
export type ChessOutcome = "playing" | "solved" | "failed" | "revealed";

/**
 * Four daily puzzles, rising from beginner to strong club level. A chess
 * puzzle takes longer than a multiple-choice question, so four keeps the
 * daily set close to its siblings' length while still climbing in difficulty.
 */
export const DAILY_BANDS = [
  [800, 1100],
  [1200, 1500],
  [1600, 1900],
  [2000, 2300],
] as const;
/** Rush round 1 draws mates rated under 1000; each later round allows 100 more. */
const RUSH_FIRST_CAP = 1000;
const RUSH_CAP_STEP = 100;
export const PRACTICE_RANGES: Record<PracticeDifficulty, [number, number]> = {
  easy: [700, 1300],
  standard: [1300, 1900],
  hard: [1900, 2500],
};

export function prepareChess(value: JsonValue): ChessData {
  const rows = (list: JsonValue | undefined) => {
    if (!Array.isArray(list) || list.length < 50)
      throw new Error("Not enough puzzles");
    return list.map((row) => {
      if (
        !Array.isArray(row) ||
        typeof row[0] !== "string" ||
        typeof row[1] !== "string" ||
        typeof row[2] !== "string" ||
        typeof row[3] !== "number"
      )
        throw new Error("Invalid puzzle");
      const [setup, ...solution] = row[2].split(" ");
      if (!setup || solution.length % 2 !== 1)
        throw new Error("Invalid puzzle");
      return { id: row[0], fen: row[1], setup, solution, rating: row[3] };
    });
  };
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid puzzles");
  return { puzzles: rows(value.puzzles), mates: rows(value.mates) };
}

/** The position the player sees: after the opponent's setup move. */
export function startPosition(puzzle: ChessPuzzle): Position {
  const position = parseFen(puzzle.fen);
  const setup = findMove(position, puzzle.setup);
  if (!setup) throw new Error("Invalid puzzle");
  return play(position, setup);
}

export function chessSet(
  data: ChessData,
  seed: string,
  options: { rush?: number; difficulty?: PracticeDifficulty } = {},
): ChessPuzzle[] {
  if (options.rush !== undefined) {
    // Each round may use harder mates than the last; no mate repeats in a run.
    const { deck, used, chosen } = cachedRun(data, `mates:${seed}`, () => ({
      deck: shuffle(data.mates, `chessrot:mates:v1:${seed}`),
      used: new Set<ChessPuzzle>(),
      chosen: [] as ChessPuzzle[],
    }));
    for (
      let round = chosen.length;
      round <= Math.min(options.rush, deck.length - 1);
      round++
    ) {
      const cap = RUSH_FIRST_CAP + round * RUSH_CAP_STEP;
      const next =
        deck.find((p) => !used.has(p) && p.rating < cap) ??
        deck.find((p) => !used.has(p)) ??
        deck[round % deck.length]!;
      used.add(next);
      chosen.push(next);
    }
    return [
      options.rush < deck.length
        ? chosen[options.rush]!
        : deck[options.rush % deck.length]!,
    ];
  }
  if (options.difficulty) {
    const [low, high] = PRACTICE_RANGES[options.difficulty];
    return shuffle(
      data.puzzles.filter((p) => p.rating >= low && p.rating < high),
      `chessrot:practice:v1:${seed}`,
    )
      .slice(0, DAILY_BANDS.length)
      .sort((a, b) => a.rating - b.rating);
  }
  return DAILY_BANDS.map(
    ([low, high], index) =>
      shuffle(
        data.puzzles.filter((p) => p.rating >= low && p.rating < high),
        `chessrot:v1:${seed}:${index}`,
      )[0]!,
  );
}

export const chessPuzzleId = (puzzles: ChessPuzzle[]) =>
  JSON.stringify(puzzles.map((p) => p.id));
export const emptyChessAnswer = (): ChessAnswer => ({
  moves: [],
  revealed: false,
});

/**
 * Replays the player's moves against the solution. Each move must be the
 * solution move or a move that checkmates at once. Returns undefined when the
 * answer is not a legal record of play.
 */
export function chessOutcome(
  puzzle: ChessPuzzle,
  answer: ChessAnswer,
): ChessOutcome | undefined {
  let position = startPosition(puzzle);
  let outcome: ChessOutcome = "playing";
  for (const [index, uci] of answer.moves.entries()) {
    if (outcome !== "playing" || typeof uci !== "string") return;
    const move = findMove(position, uci);
    if (!move) return;
    position = play(position, move);
    const expected = puzzle.solution[index * 2];
    if (isCheckmate(position)) outcome = "solved";
    else if (uci !== expected) outcome = "failed";
    else {
      const reply = puzzle.solution[index * 2 + 1];
      if (reply === undefined) outcome = "solved";
      else position = play(position, findMove(position, reply)!);
    }
  }
  if (answer.revealed) return outcome === "playing" ? "revealed" : undefined;
  return outcome;
}

export function validChessAnswer(
  puzzle: ChessPuzzle,
  value: JsonValue | undefined,
): value is ChessAnswer & JsonValue {
  return checkedOutcome(puzzle, value) !== undefined;
}

function checkedOutcome(
  puzzle: ChessPuzzle,
  value: JsonValue | undefined,
): ChessOutcome | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const answer = value as unknown as ChessAnswer;
  if (!(
    Array.isArray(answer.moves) &&
    typeof answer.revealed === "boolean" &&
    answer.moves.length <= (puzzle.solution.length + 1) / 2 &&
    answer.moves.every((move) => typeof move === "string")
  ))
    return;
  return chessOutcome(puzzle, answer);
}

/** The number solved, or undefined when any answer is unfinished or invalid. */
export function gradeChess(puzzles: ChessPuzzle[], values: JsonValue[]) {
  if (values.length !== puzzles.length) return;
  let solved = 0;
  for (const [index, puzzle] of puzzles.entries()) {
    const value = values[index];
    const outcome = checkedOutcome(puzzle, value);
    if (outcome === undefined) return;
    if (outcome === "playing") return;
    if (outcome === "solved") solved++;
  }
  return solved;
}
