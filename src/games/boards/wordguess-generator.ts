import { hash } from "../../daily/puzzles.js";
import { wordguessAnswers } from "./wordguess-answers.js";
import type { WordGuessPuzzle } from "./wordguess.js";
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
