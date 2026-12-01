import { cachedRun, shuffle } from "../daily/puzzles.js";
import { anagramDeck, numberDeck } from "./quick-bank-data.js";
export { anagramDeck, numberDeck };

export type Operator = "+" | "-" | "*" | "/";
export type NumberStep = [number, Operator, number];
export type AnagramPuzzle = {
  kind: "anagram";
  letters: string[];
  answers: string[];
};
export type NumberPuzzle = {
  kind: "numbertarget";
  numbers: number[];
  solution: NumberStep[];
};
export type QuickPuzzle = AnagramPuzzle | NumberPuzzle;
export type Term = { id: number; n: number; d: number; expression: string };
export type QuickState =
  | { kind: "spelling"; chosen: number[]; notice: string }
  | {
      kind: "calculating";
      terms: Term[];
      selected: number | null;
      operator: Operator | null;
      history: Term[][];
    }
  | { kind: "answered"; correct: boolean; answer: string };

export function anagramPuzzle(seed: string, round: number): AnagramPuzzle {
  const size = round < 2 || round % 2 === 1 ? 5 : 6;
  const index =
    round < 2 ? round : size === 5 ? (round + 1) / 2 : round / 2 - 1;
  const deck = cachedRun(anagramDeck, `${seed}:${size}`, () =>
    shuffle(
      anagramDeck.filter((p) => p.letters.length === size),
      `anagram:v1:${seed}:${size}`,
    ),
  );
  return deck[index % deck.length]!;
}

/** Share Word guess's packed accepted-word list without changing seeded puzzles. */
export function withAnagramAnswers(
  puzzle: AnagramPuzzle,
  raw: unknown,
): AnagramPuzzle {
  if (
    typeof raw !== "string" ||
    !raw.length ||
    raw.length > 250000 ||
    raw.length % 5 ||
    !/^[a-z]+$/i.test(raw)
  )
    throw new Error("Invalid Anagram dictionary");
  if (puzzle.letters.length !== 5) return puzzle;
  const key = [...puzzle.letters].sort().join("");
  const answers = new Set(puzzle.answers);
  if (dictionary?.raw !== raw) {
    const words = new Map<string, string[]>();
    for (let i = 0; i < raw.length; i += 5) {
      const word = raw.slice(i, i + 5).toUpperCase();
      const letters = [...word].sort().join("");
      if (!words.has(letters)) words.set(letters, []);
      words.get(letters)!.push(word);
    }
    dictionary = { raw, words };
  }
  for (const word of dictionary.words.get(key) ?? []) answers.add(word);
  let letters = puzzle.letters;
  for (let i = 0; answers.has(letters.join("")); i++)
    letters = shuffle([...key], `anagram:accepted:${key}:${i}`);
  return { ...puzzle, letters, answers: [...answers] };
}
// One validated dictionary edition at a time; replacing it drops the old index.
let dictionary: { raw: string; words: Map<string, string[]> } | undefined;

export function numberPuzzle(seed: string, round: number): NumberPuzzle {
  const deck = cachedRun(numberDeck, seed, () =>
    shuffle(numberDeck, `numbertarget:v1:${seed}`),
  );
  return deck[round % deck.length]!;
}

export {
  initialQuick,
  combine,
  termText,
  numberAnswer,
  stepQuick,
  restoreQuick,
} from "./quick-state.js";
