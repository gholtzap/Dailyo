import { hash, shuffle } from "../../daily/puzzles.js";
import { hivePuzzles, hiveWords } from "./hive-data.js";
export interface HivePuzzle {
  kind: "hive";
  size: 7;
  center: string;
  // The six outer letters in their opening order.
  outer: string[];
  // Every word the puzzle accepts, alphabetical.
  answers: string[];
  maxScore: number;
}
// A word using all seven letters earns this on top of its length.
export const ALL_LETTERS_BONUS = 7;
// Ranks by share of the puzzle's maximum score. The last needs every word.
export const hiveRanks = [
  { name: "Starting", share: 0 },
  { name: "Steady", share: 0.05 },
  { name: "Good", share: 0.15 },
  { name: "Strong", share: 0.3 },
  { name: "Great", share: 0.5 },
  { name: "Expert", share: 0.7 },
  { name: "Complete", share: 1 },
] as const;
export const usesAllLetters = (word: string) => new Set(word).size === 7;
export function wordScore(word: string) {
  return (
    (word.length === 4 ? 1 : word.length) +
    (usesAllLetters(word) ? ALL_LETTERS_BONUS : 0)
  );
}
export function hiveScore(words: readonly string[]) {
  return words.reduce((total, word) => total + wordScore(word), 0);
}
/** The points each rank needs in this puzzle. */
export function rankThresholds(p: HivePuzzle) {
  return hiveRanks.map(({ name, share }) => ({
    name,
    points: Math.ceil(share * p.maxScore),
  }));
}
export function hiveRank(p: HivePuzzle, score: number) {
  return rankThresholds(p).findLast((rank) => score >= rank.points)!;
}
// Daily puzzles walk the deck one day at a time; practice picks from it.
export function makeHive(seed: string): HivePuzzle {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(seed)
    ? Math.floor(Date.parse(`${seed}T00:00:00Z`) / 86400000)
    : hash(seed);
  const n = hivePuzzles.length;
  const letters = hivePuzzles[((day % n) + n) % n].toUpperCase();
  const set = new Set(letters);
  const center = letters[0];
  const answers = hiveWords
    .map((w) => w.toUpperCase())
    .filter((w) => w.includes(center) && [...w].every((c) => set.has(c)));
  return {
    kind: "hive",
    size: 7,
    center,
    outer: shuffle([...letters.slice(1)], `hive:${seed}`),
    answers,
    maxScore: hiveScore(answers),
  };
}
/** Why a word is not accepted, or "" when it scores. */
export function rejectWord(
  p: HivePuzzle,
  found: readonly string[],
  word: string,
) {
  if (word.length < 4) return "Too short";
  if (!word.includes(p.center)) return "Missing center letter";
  if (found.includes(word)) return "Already found";
  if (!p.answers.includes(word)) return "Not in word list";
  return "";
}
