import { hash } from "../../daily/puzzles.js";
import { wordguessAnswers } from "./wordguess-answers.js";
export interface WordGuessPuzzle {
  kind: "wordguess";
  size: 5;
  tries: 6;
  answer: string;
}
export type LetterMark = "hit" | "near" | "miss";
// Daily answers walk the generated deck one day at a time, so no word repeats
// until every answer has been used. Practice picks from the same deck.
export function makeWordGuess(seed: string): WordGuessPuzzle {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(seed)
    ? Math.floor(Date.parse(`${seed}T00:00:00Z`) / 86400000)
    : hash(seed);
  const n = wordguessAnswers.length;
  return {
    kind: "wordguess",
    size: 5,
    tries: 6,
    answer: wordguessAnswers[((day % n) + n) % n].toUpperCase(),
  };
}
// Exact matches claim their letters first. A letter elsewhere is marked only
// while the answer still has an unclaimed copy of it.
export function scoreGuess(guess: string, answer: string): LetterMark[] {
  const marks: LetterMark[] = Array(5).fill("miss");
  const spare = new Map<string, number>();
  for (let i = 0; i < 5; i++)
    if (guess[i] === answer[i]) marks[i] = "hit";
    else spare.set(answer[i], (spare.get(answer[i]) ?? 0) + 1);
  for (let i = 0; i < 5; i++) {
    const left = spare.get(guess[i]) ?? 0;
    if (marks[i] === "hit" || !left) continue;
    marks[i] = "near";
    spare.set(guess[i], left - 1);
  }
  return marks;
}
const rank: Record<LetterMark, number> = { miss: 0, near: 1, hit: 2 };
export function letterMarks(
  guesses: readonly string[],
  answer: string,
): Record<string, LetterMark> {
  const keys: Record<string, LetterMark> = {};
  for (const guess of guesses)
    scoreGuess(guess, answer).forEach((mark, i) => {
      const prior = keys[guess[i]];
      if (!prior || rank[mark] > rank[prior]) keys[guess[i]] = mark;
    });
  return keys;
}
