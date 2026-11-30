import { shuffle } from "../daily/puzzles.js";
import { wordguessAnswers } from "./boards/wordguess-answers.js";
import { hiveWords } from "./boards/hive-data.js";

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

const groups = new Map<string, string[]>();
for (const word of new Set(
  [...wordguessAnswers, ...hiveWords].map((w) => w.toUpperCase()),
)) {
  if (!/^[A-Z]{5,6}$/.test(word) || new Set(word).size < 3) continue;
  const key = [...word].sort().join("");
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key)!.push(word);
}
/** Existing reviewed SCOWL/ENABLE words; every listed anagram is accepted. */
export const anagramDeck: AnagramPuzzle[] = [...groups]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([key, words]) => {
    const answers = words.sort();
    let letters = [...key];
    for (let i = 0; i < 100; i++) {
      letters = shuffle([...key], `anagram:letters:v1:${key}:${i}`);
      if (!answers.includes(letters.join(""))) break;
    }
    return { kind: "anagram", letters, answers };
  });
export function anagramPuzzle(seed: string, round: number): AnagramPuzzle {
  const size = round < 2 || round % 2 === 1 ? 5 : 6;
  const index =
    round < 2 ? round : size === 5 ? (round + 1) / 2 : round / 2 - 1;
  const deck = shuffle(
    anagramDeck.filter((p) => p.letters.length === size),
    `anagram:v1:${seed}:${size}`,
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
  const key = [...puzzle.letters].sort().join("");
  const answers = new Set(puzzle.answers);
  for (let i = 0; i < raw.length; i += 5) {
    const word = raw.slice(i, i + 5).toUpperCase();
    if ([...word].sort().join("") === key) answers.add(word);
  }
  let letters = puzzle.letters;
  for (let i = 0; answers.has(letters.join("")); i++)
    letters = shuffle([...key], `anagram:accepted:${key}:${i}`);
  return { ...puzzle, letters, answers: [...answers] };
}

/** Small numbers and a solution requiring at most one multiplication. */
export const numberDeck: NumberPuzzle[] = [];
for (let a = 1; a <= 9; a++)
  for (let b = a; b <= 9; b++)
    for (let c = b; c <= 9; c++)
      for (let d = c; d <= 9; d++) {
        const numbers = [a, b, c, d];
        let solution: NumberStep[] | undefined;
        find: for (let i = 0; i < 4; i++)
          for (let j = 0; j < 4; j++)
            for (let k = 0; k < 4; k++)
              for (let l = 0; l < 4; l++) {
                if (new Set([i, j, k, l]).size !== 4) continue;
                const [w, x, y, z] = [i, j, k, l].map((n) => numbers[n]!);
                const [wi, xi, yi, zi] = [i, j, k, l].map((n) => 1 << n);
                if (w + x + y + z === 24)
                  solution = [
                    [wi, "+", xi],
                    [wi | xi, "+", yi],
                    [wi | xi | yi, "+", zi],
                  ];
                else if ((w + x) * (y + z) === 24)
                  solution = [
                    [wi, "+", xi],
                    [yi, "+", zi],
                    [wi | xi, "*", yi | zi],
                  ];
                else if (w * x + y + z === 24)
                  solution = [
                    [wi, "*", xi],
                    [yi, "+", zi],
                    [wi | xi, "+", yi | zi],
                  ];
                else if ((w + x) * y + z === 24)
                  solution = [
                    [wi, "+", xi],
                    [wi | xi, "*", yi],
                    [wi | xi | yi, "+", zi],
                  ];
                if (solution) break find;
              }
        if (solution)
          numberDeck.push({ kind: "numbertarget", numbers, solution });
      }
export function numberPuzzle(seed: string, round: number): NumberPuzzle {
  const deck = shuffle(numberDeck, `numbertarget:v1:${seed}`);
  return deck[round % deck.length]!;
}

const openingTerms = (p: NumberPuzzle): Term[] =>
  p.numbers.map((n, i) => ({ id: 1 << i, n, d: 1, expression: String(n) }));
export function initialQuick(p: QuickPuzzle): QuickState {
  return p.kind === "anagram"
    ? { kind: "spelling", chosen: [], notice: "" }
    : {
        kind: "calculating",
        terms: openingTerms(p),
        selected: null,
        operator: null,
        history: [],
      };
}
function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : Math.abs(a);
}
export function combine(
  a: Term,
  operator: Operator,
  b: Term,
): Term | undefined {
  if (a.id & b.id || (operator === "/" && b.n === 0)) return;
  const [n, d] =
    operator === "+"
      ? [a.n * b.d + b.n * a.d, a.d * b.d]
      : operator === "-"
        ? [a.n * b.d - b.n * a.d, a.d * b.d]
        : operator === "*"
          ? [a.n * b.n, a.d * b.d]
          : [a.n * b.d, a.d * b.n];
  const divisor = gcd(n, d) * (d < 0 ? -1 : 1);
  if (!divisor || !Number.isSafeInteger(n) || !Number.isSafeInteger(d)) return;
  const symbol = { "+": "+", "-": "−", "*": "×", "/": "÷" }[operator];
  return {
    id: a.id | b.id,
    n: n / divisor,
    d: d / divisor,
    expression: `(${a.expression} ${symbol} ${b.expression})`,
  };
}
export const termText = (term: Term) =>
  term.d === 1 ? String(term.n) : `${term.n}/${term.d}`;
export function numberAnswer(p: NumberPuzzle): string {
  let terms = openingTerms(p);
  for (const [a, operator, b] of p.solution) {
    const next = combine(
      terms.find((t) => t.id === a)!,
      operator,
      terms.find((t) => t.id === b)!,
    )!;
    terms = [...terms.filter((t) => t.id !== a && t.id !== b), next];
  }
  return `${terms[0]!.expression} = 24`;
}

/** Invalid events and terminal edits are no-ops. Only this function changes a round. */
export function stepQuick(
  p: QuickPuzzle,
  s: QuickState,
  event: unknown,
): QuickState {
  if (
    s.kind === "answered" ||
    !event ||
    typeof event !== "object" ||
    Array.isArray(event)
  )
    return s;
  const e = event as Record<string, unknown>;
  if (e.type === "reveal")
    return {
      kind: "answered",
      correct: false,
      answer: p.kind === "anagram" ? p.answers[0]! : numberAnswer(p),
    };
  if (p.kind === "anagram" && s.kind === "spelling") {
    if (e.type === "clear")
      return s.chosen.length || s.notice ? { ...s, chosen: [], notice: "" } : s;
    if (e.type === "undo")
      return s.chosen.length
        ? { ...s, chosen: s.chosen.slice(0, -1), notice: "" }
        : s;
    if (
      e.type === "letter" &&
      Number.isInteger(e.index) &&
      typeof e.index === "number" &&
      e.index >= 0 &&
      e.index < p.letters.length &&
      !s.chosen.includes(e.index)
    )
      return { ...s, chosen: [...s.chosen, e.index], notice: "" };
    if (e.type === "submit") {
      const word = s.chosen.map((i) => p.letters[i]).join("");
      if (p.answers.includes(word))
        return { kind: "answered", correct: true, answer: word };
      const notice =
        s.chosen.length < p.letters.length
          ? "Use every letter"
          : "Try another word";
      return s.notice === notice ? s : { ...s, notice };
    }
  }
  if (p.kind === "numbertarget" && s.kind === "calculating") {
    if (e.type === "clear")
      return s.history.length || s.selected !== null ? initialQuick(p) : s;
    if (e.type === "undo")
      return s.history.length
        ? {
            ...s,
            terms: s.history.at(-1)!,
            history: s.history.slice(0, -1),
            selected: null,
            operator: null,
          }
        : s.selected !== null
          ? { ...s, selected: null, operator: null }
          : s;
    if (
      e.type === "operator" &&
      s.selected !== null &&
      ["+", "-", "*", "/"].includes(String(e.operator))
    )
      return s.operator === e.operator
        ? s
        : { ...s, operator: e.operator as Operator };
    if (
      e.type === "choose" &&
      typeof e.id === "number" &&
      s.terms.some((t) => t.id === e.id)
    ) {
      if (s.selected === e.id) return { ...s, selected: null, operator: null };
      if (s.selected === null || s.operator === null)
        return { ...s, selected: e.id, operator: null };
      const next = combine(
        s.terms.find((t) => t.id === s.selected)!,
        s.operator,
        s.terms.find((t) => t.id === e.id)!,
      );
      if (!next) return s;
      const terms = [
        ...s.terms.filter((t) => t.id !== s.selected && t.id !== e.id),
        next,
      ];
      if (terms.length === 1 && next.n === 24 * next.d)
        return {
          kind: "answered",
          correct: true,
          answer: `${next.expression} = 24`,
        };
      return {
        kind: "calculating",
        terms,
        history: [...s.history, s.terms],
        selected: null,
        operator: null,
      };
    }
  }
  return s;
}

/** Saved drafts are replayed through the same rules, never trusted as state. */
export function restoreQuick(
  p: QuickPuzzle,
  events: unknown,
): QuickState | undefined {
  if (!Array.isArray(events) || events.length > 512) return;
  let state = initialQuick(p);
  for (const event of events) {
    const next = stepQuick(p, state, event);
    if (next === state) return;
    state = next;
  }
  return state;
}
