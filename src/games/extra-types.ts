import type { JsonValue } from "../types.js";
export type LadderRow = [string, string];
export type ClueRow = [string, string[], string[]];
export type ExtraData =
  | {
      game: "ladderrot";
      rows: LadderRow[];
      words: Set<string>;
      buckets: Map<string, string[]>;
    }
  | { game: "cluerot"; rows: ClueRow[] };
export type ExtraPuzzle =
  | {
      game: "ladderrot";
      id: string;
      start: string;
      goal: string;
      words: Set<string>;
      solution: string[];
    }
  | {
      game: "cluerot";
      id: string;
      answer: string;
      aliases: string[];
      clues: string[];
    };
export type ExtraMove = string | null;
export interface ExtraState {
  phase: "playing" | "complete";
  moves: ExtraMove[];
  score: number | null;
  path: string[];
  clue: number;
}
export interface ExtraSession {
  slot?: string;
  token?: string;
  puzzle: ExtraPuzzle;
  state: ExtraState;
  cycle?: JsonValue;
}
export interface ExtraSave {
  token: string;
  puzzle: string;
  moves: JsonValue[];
  cycle?: JsonValue;
}