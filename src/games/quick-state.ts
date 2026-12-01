import type {
  NumberPuzzle,
  QuickPuzzle,
  QuickState,
  Term,
  Operator,
} from "./quick-puzzles.js";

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
