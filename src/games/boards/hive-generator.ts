import { hash, shuffle } from "../../daily/puzzles.js";
import { hivePuzzles, hiveWords, legacyHiveWords } from "./hive-data.js";
import { hiveScore, type HivePuzzle } from "./hive.js";
export function makeHive(seed: string): HivePuzzle {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(seed)
    ? Math.floor(Date.parse(`${seed}T00:00:00Z`) / 86400000)
    : hash(seed);
  const n = hivePuzzles.length;
  const letters = hivePuzzles[((day % n) + n) % n].toUpperCase();
  const set = new Set(letters);
  const center = letters[0];
  const matchingWords = (words: string[]) =>
    words
      .map((w) => w.toUpperCase())
      .filter((w) => w.includes(center) && [...w].every((c) => set.has(c)));
  const answers = matchingWords(hiveWords);
  return {
    kind: "hive",
    size: 7,
    center,
    outer: shuffle([...letters.slice(1)], `hive:${seed}`),
    answers,
    legacyAnswers: matchingWords(legacyHiveWords),
    maxScore: hiveScore(answers),
  };
}
