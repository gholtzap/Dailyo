import {
  makeBalance,
  balanceSolved,
  type BalancePuzzle,
} from "./boards/balance.js";
import {
  makeSudoku,
  sudokuSolved,
  type SudokuPuzzle,
} from "./boards/sudoku.js";
import { makeGroups, type GroupsPuzzle } from "./boards/groups.js";
import { makeWordGuess, type WordGuessPuzzle } from "./boards/wordguess.js";
import {
  makeHive,
  rejectWord,
  wordScore,
  usesAllLetters,
  type HivePuzzle,
} from "./boards/hive.js";
import { makeCrossword, type CrosswordPuzzle } from "./boards/crossword.js";
import { makeWordGrid, type WordGridPuzzle } from "./boards/word-grid.js";
import { makeCrowns, crownsSolved, type CrownPuzzle } from "./boards/crowns.js";
import {
  makePath,
  pathStep,
  pathSolved,
  type PathPuzzle,
} from "./boards/path.js";
import type { BoardGame } from "./board-catalog.js";
export type BoardPuzzle =
  | PathPuzzle
  | CrownPuzzle
  | WordGridPuzzle
  | CrosswordPuzzle
  | GroupsPuzzle
  | SudokuPuzzle
  | WordGuessPuzzle
  | BalancePuzzle
  | HivePuzzle;
export interface BoardState {
  phase: "playing" | "solved" | "revealed" | "failed";
  values: string[];
  history: string[][];
  selected: number[];
  found: number[];
  moves: number;
  mistakes: number;
  notice: string;
  // Milliseconds spent on the board while it was open; only Balance keeps time.
  elapsed: number;
}
export type BoardAction =
  | { type: "cell"; index: number }
  | { type: "input"; index: number; value: string }
  | { type: "undo" }
  | { type: "clear" }
  | { type: "reset" }
  | { type: "reveal" }
  | { type: "check" }
  // Adds time the board was open and playing.
  | { type: "tick"; ms: number }
  // `known` says whether the word list accepts the word; the caller owns the list.
  | { type: "guess"; word: string; known: boolean }
  // A Letter hive word; the puzzle carries its own word list.
  | { type: "word"; word: string };
export function makeBoard(game: BoardGame, seed: string): BoardPuzzle {
  switch (game) {
    case "balance":
      return makeBalance(seed);
    case "sudoku":
      return makeSudoku(seed);
    case "wordguess":
      return makeWordGuess(seed);
    case "hive":
      return makeHive(seed);
    case "groups":
      return makeGroups(seed);
    case "crossword":
      return makeCrossword(seed);
    case "wordgrid":
      return makeWordGrid(seed);
    case "crowns":
      return makeCrowns(seed);
    case "path":
      return makePath(seed);
  }
}
export function initialBoard(p: BoardPuzzle): BoardState {
  return {
    phase: "playing",
    values:
      p.kind === "wordgrid" || p.kind === "sudoku" || p.kind === "balance"
        ? [...p.initial]
        : p.kind === "crossword"
          ? p.solution.map((v) => (v === "#" ? "#" : ""))
          : p.kind === "wordguess" || p.kind === "hive"
            ? []
            : Array(p.size * p.size).fill(""),
    history: [],
    selected: [],
    found: [],
    moves: 0,
    mistakes: 0,
    notice: "",
    elapsed: 0,
  };
}
// Undo restores the previous grid; history only holds grids, never selections.
function undo(s: BoardState, extra: Partial<BoardState> = {}): BoardState {
  const prior = s.history.at(-1);
  return prior
    ? {
        ...s,
        values: prior,
        history: s.history.slice(0, -1),
        notice: "",
        ...extra,
      }
    : s;
}
// Sudoku and the crossword are both fill-in grids: each square takes one
// typed entry, fixed squares never change, and Check counts wrong squares.
type FillPuzzle = SudokuPuzzle | CrosswordPuzzle;
function fillRules(p: FillPuzzle) {
  return p.kind === "sudoku"
    ? {
        entry: /^([1-6]?)$/,
        normalize: (value: string) => value,
        locked: (index: number) => Boolean(p.initial[index]),
        savedCell: (c: unknown, i: number) =>
          typeof c === "string" &&
          /^[1-6]?$/.test(c) &&
          (!p.initial[i] || c === p.initial[i]),
        solved: sudokuSolved,
      }
    : {
        entry: /^([a-zA-Z]?)$/,
        normalize: (value: string) => value.toUpperCase(),
        locked: (index: number) => p.solution[index] === "#",
        savedCell: (c: unknown, i: number) =>
          p.solution[i] === "#"
            ? c === "#"
            : typeof c === "string" && /^[A-Z]?$/.test(c),
        solved: (values: string[]) =>
          values.every((v, i) => v === p.solution[i]),
      };
}
function stepFill(p: FillPuzzle, s: BoardState, a: BoardAction): BoardState {
  const rules = fillRules(p);
  if (a.type === "reveal")
    return {
      ...s,
      phase: s.phase === "solved" ? "solved" : "revealed",
      values: [...p.solution],
      notice: "",
    };
  if (s.phase !== "playing") return s;
  if (a.type === "undo") return undo(s);
  if (a.type === "check") {
    // Wrong letters and empty squares are different news.
    const wrong = s.values.filter((v, i) => v && v !== p.solution[i]).length;
    const empty = s.values.filter((v) => !v).length;
    const squares = (n: number) => `${n} ${n === 1 ? "square" : "squares"}`;
    return {
      ...s,
      notice: wrong
        ? `${squares(wrong)} ${wrong === 1 ? "is" : "are"} wrong.${empty ? ` ${empty} still empty.` : ""}`
        : `No mistakes so far. ${squares(empty)} to go.`,
    };
  }
  if (
    a.type !== "input" ||
    !Number.isInteger(a.index) ||
    a.index < 0 ||
    a.index >= p.size * p.size ||
    rules.locked(a.index) ||
    !rules.entry.test(a.value)
  )
    return s;
  const values = [...s.values];
  values[a.index] = rules.normalize(a.value);
  if (values[a.index] === s.values[a.index]) return s;
  return {
    ...s,
    values,
    history: [...s.history, s.values].slice(-200),
    moves: s.moves + 1,
    notice: "",
    phase: rules.solved(values) ? "solved" : "playing",
  };
}
function restoreFill(
  p: FillPuzzle,
  saved: Partial<BoardState>,
  blank: BoardState,
): BoardState {
  const rules = fillRules(p);
  const valid = (v: unknown): v is string[] =>
    Array.isArray(v) &&
    v.length === p.size * p.size &&
    v.every(rules.savedCell);
  if (!valid(saved.values)) return blank;
  if (saved.phase === "revealed")
    return stepBoard(p, blank, { type: "reveal" });
  return {
    ...blank,
    values: saved.values,
    phase: rules.solved(saved.values) ? "solved" : "playing",
    history: Array.isArray(saved.history)
      ? saved.history.filter(valid).slice(-200)
      : [],
  };
}
// Playing + edit -> Playing, or Solved once every square is filled and keeps
// every rule. Tapping cycles empty, disc, ring; typed input sets one directly.
// Restart clears the squares but keeps the clock. Show answer is terminal and
// never counts as solved.
function stepBalance(
  p: BalancePuzzle,
  s: BoardState,
  a: BoardAction,
): BoardState {
  if (a.type === "reveal" && s.phase === "playing")
    return { ...s, phase: "revealed", values: [...p.solution], notice: "" };
  if (s.phase !== "playing") return s;
  if (a.type === "tick")
    return Number.isFinite(a.ms) && a.ms > 0
      ? { ...s, elapsed: s.elapsed + Math.round(a.ms) }
      : s;
  if (a.type === "undo") return undo(s);
  if (a.type === "reset")
    return s.values.some((v, i) => v !== p.initial[i])
      ? { ...initialBoard(p), elapsed: s.elapsed }
      : s;
  if (a.type !== "cell" && a.type !== "input") return s;
  if (
    !Number.isInteger(a.index) ||
    a.index < 0 ||
    a.index >= p.size * p.size ||
    p.initial[a.index]
  )
    return s;
  const current = s.values[a.index];
  const value =
    a.type === "cell"
      ? current === ""
        ? "D"
        : current === "D"
          ? "R"
          : ""
      : a.value.toUpperCase();
  if (!/^[DR]?$/.test(value) || value === current) return s;
  const values = [...s.values];
  values[a.index] = value;
  return {
    ...s,
    values,
    history: [...s.history, s.values].slice(-200),
    moves: s.moves + 1,
    notice: "",
    phase: balanceSolved(p, values) ? "solved" : "playing",
  };
}
function restoreBalance(
  p: BalancePuzzle,
  saved: Partial<BoardState>,
  blank: BoardState,
): BoardState {
  const valid = (v: unknown): v is string[] =>
    Array.isArray(v) &&
    v.length === p.size * p.size &&
    v.every(
      (c, i) =>
        typeof c === "string" &&
        /^[DR]?$/.test(c) &&
        (!p.initial[i] || c === p.initial[i]),
    );
  const elapsed =
    typeof saved.elapsed === "number" &&
    Number.isFinite(saved.elapsed) &&
    saved.elapsed >= 0
      ? Math.round(saved.elapsed)
      : 0;
  const timed = { ...blank, elapsed };
  if (saved.phase === "revealed")
    return stepBoard(p, timed, { type: "reveal" });
  if (!valid(saved.values)) return timed;
  return {
    ...timed,
    values: saved.values,
    phase: balanceSolved(p, saved.values) ? "solved" : "playing",
    history: Array.isArray(saved.history)
      ? saved.history.filter(valid).slice(-200)
      : [],
  };
}
// Playing + accepted guess -> Playing, Solved on the answer, Failed after the
// last try. Short, unknown and repeated words only set a notice. Accepted
// guesses are the whole record, so Reset is not offered.
function stepWordGuess(
  p: WordGuessPuzzle,
  s: BoardState,
  a: BoardAction,
): BoardState {
  if (a.type === "reveal" && s.phase === "playing")
    return { ...s, phase: "revealed", notice: "" };
  if (s.phase !== "playing") return s;
  if (a.type === "clear") return s.notice ? { ...s, notice: "" } : s;
  if (a.type !== "guess") return s;
  const word = a.word.toUpperCase();
  const notice = !/^[A-Z]{5}$/.test(word)
    ? "Not enough letters"
    : !a.known && word !== p.answer
      ? "Not in the word list"
      : s.values.includes(word)
        ? "Already tried"
        : "";
  if (notice) return s.notice === notice ? s : { ...s, notice };
  const values = [...s.values, word];
  return {
    ...s,
    values,
    moves: values.length,
    notice: "",
    phase:
      word === p.answer
        ? "solved"
        : values.length >= p.tries
          ? "failed"
          : "playing",
  };
}
// Playing + new word -> Playing, or Solved once every word is found. Reveal
// is how the player finishes early; it lists the words they missed. Found
// words are the whole record, so Reset is not offered.
function stepHive(p: HivePuzzle, s: BoardState, a: BoardAction): BoardState {
  if (a.type === "reveal" && s.phase === "playing")
    return { ...s, phase: "revealed", notice: "" };
  if (s.phase !== "playing") return s;
  if (a.type === "clear") return s.notice ? { ...s, notice: "" } : s;
  if (a.type !== "word") return s;
  const word = a.word.toUpperCase();
  const notice = rejectWord(p, s.values, word);
  if (notice) return s.notice === notice ? s : { ...s, notice };
  const values = [...s.values, word];
  const points = wordScore(word);
  return {
    ...s,
    values,
    moves: values.length,
    notice: `${usesAllLetters(word) ? "All seven letters " : ""}+${points}`,
    phase: values.length === p.answers.length ? "solved" : "playing",
  };
}
// Playing + legal edit -> Playing/Solved. Terminal puzzles reject edits; Reset
// starts the same puzzle again. Reveal is terminal and never counts as solved.
export function stepBoard(
  p: BoardPuzzle,
  s: BoardState,
  a: BoardAction,
): BoardState {
  if (p.kind === "wordguess") return stepWordGuess(p, s, a);
  if (p.kind === "balance") return stepBalance(p, s, a);
  if (p.kind === "hive") return stepHive(p, s, a);
  if (a.type === "reset") return initialBoard(p);
  if (p.kind === "sudoku" || p.kind === "crossword") return stepFill(p, s, a);
  if (p.kind === "groups") {
    // Shown groups follow the ones the player found, in the order found.
    if (a.type === "reveal" && s.phase !== "solved")
      return {
        ...s,
        phase: "revealed",
        found: [
          ...s.found,
          ...p.groups.flatMap((_, id) => (s.found.includes(id) ? [] : [id])),
        ],
        selected: [],
        notice: "",
      };
    if (s.phase !== "playing") return s;
    if (a.type === "undo")
      return { ...s, selected: s.selected.slice(0, -1), notice: "" };
    if (a.type === "clear") return { ...s, selected: [], notice: "" };
    if (a.type === "cell") {
      if (
        !Number.isInteger(a.index) ||
        a.index < 0 ||
        a.index >= 16 ||
        s.found.some((g) => p.groups[g].words.includes(p.items[a.index]))
      )
        return s;
      return {
        ...s,
        selected: s.selected.includes(a.index)
          ? s.selected.filter((i) => i !== a.index)
          : s.selected.length < 4
            ? [...s.selected, a.index]
            : s.selected,
        notice: "",
      };
    }
    if (a.type !== "check" || s.selected.length !== 4) return s;
    const guess = [...s.selected].sort((a, b) => a - b).map(String);
    if (s.history.some((prior) => prior.join(",") === guess.join(",")))
      return { ...s, notice: "Already tried" };
    const group = p.groups.findIndex((g) =>
      s.selected.every((i) => g.words.includes(p.items[i])),
    );
    const history = [...s.history, guess];
    if (group >= 0) {
      const found = [...s.found, group];
      return {
        ...s,
        found,
        history,
        selected: [],
        notice: "",
        phase: found.length === 4 ? "solved" : "playing",
      };
    }
    const mistakes = s.mistakes + 1;
    const near = p.groups.some(
      (g) =>
        s.selected.filter((i) => g.words.includes(p.items[i])).length === 3,
    );
    return {
      ...s,
      history,
      mistakes,
      notice: near ? "One away" : "Not a group",
      // A lost board drops the last guess so the answer reads cleanly.
      selected: mistakes >= 4 ? [] : s.selected,
      phase: mistakes >= 4 ? "failed" : "playing",
    };
  }
  if (p.kind === "wordgrid") {
    if (a.type === "reveal" && s.phase !== "solved")
      return {
        ...s,
        phase: "revealed",
        values: [...p.solution],
        selected: [],
        notice: "",
      };
    if (s.phase !== "playing") return s;
    if (a.type === "undo")
      return undo(s, { moves: Math.max(0, s.moves - 1), selected: [] });
    if (
      a.type !== "cell" ||
      !Number.isInteger(a.index) ||
      a.index < 0 ||
      a.index >= 25 ||
      s.values[a.index] === "#" ||
      s.values[a.index] === p.solution[a.index]
    )
      return s;
    if (s.selected.length === 0) return { ...s, selected: [a.index] };
    const from = s.selected[0];
    if (from === a.index) return { ...s, selected: [] };
    const values = [...s.values];
    [values[from], values[a.index]] = [values[a.index], values[from]];
    const moves = s.moves + 1;
    return {
      ...s,
      values,
      moves,
      selected: [],
      history: [...s.history, s.values],
      phase: values.every((v, i) => v === p.solution[i])
        ? "solved"
        : moves >= p.maxMoves
          ? "failed"
          : "playing",
    };
  }
  if (s.phase !== "playing") return s;
  if (p.kind === "crowns") {
    if (a.type === "reveal")
      return {
        ...s,
        phase: "revealed",
        values: s.values.map((_, i) => (p.solution.includes(i) ? "C" : "")),
        notice: "",
      };
    if (a.type === "undo") return undo(s);
    if (a.type === "check")
      return {
        ...s,
        notice:
          "Use one crown in each row, column and region. Crowns cannot touch, even diagonally.",
      };
    if (
      a.type !== "cell" ||
      !Number.isInteger(a.index) ||
      a.index < 0 ||
      a.index >= s.values.length
    )
      return s;
    const values = [...s.values];
    values[a.index] =
      values[a.index] === "" ? "C" : values[a.index] === "C" ? "x" : "";
    return {
      ...s,
      values,
      history: [...s.history, s.values].slice(-200),
      moves: s.moves + 1,
      notice: "",
      phase: crownsSolved(
        p,
        values.flatMap((v, i) => (v === "C" ? [i] : [])),
      )
        ? "solved"
        : "playing",
    };
  }
  if (a.type === "reveal")
    return { ...s, phase: "revealed", selected: p.solution, notice: "" };
  if (a.type === "undo")
    return { ...s, selected: s.selected.slice(0, -1), notice: "" };
  if (a.type === "cell") {
    const selected = pathStep(p, s.selected, a.index);
    if (selected === s.selected) return s;
    return {
      ...s,
      selected,
      moves: s.moves + 1,
      notice: "",
      phase: pathSolved(p, selected) ? "solved" : "playing",
    };
  }
  return s;
}
export function restoreBoard(p: BoardPuzzle, raw: unknown): BoardState {
  const blank = initialBoard(p);
  if (!raw || typeof raw !== "object") return blank;
  const saved = raw as Partial<BoardState>;
  if (p.kind === "wordguess") {
    // Replaying keeps the phase rules in one place. Saved guesses were already
    // accepted, so the word list is not needed to restore them.
    if (!Array.isArray(saved.values) || saved.values.length > p.tries)
      return blank;
    let restored = blank;
    for (const word of saved.values) {
      const next =
        typeof word === "string"
          ? stepBoard(p, restored, { type: "guess", word, known: true })
          : restored;
      if (next.values.length === restored.values.length) return blank;
      restored = next;
    }
    return saved.phase === "revealed"
      ? stepBoard(p, restored, { type: "reveal" })
      : restored;
  }
  if (p.kind === "hive") {
    // Replaying keeps the scoring rules in one place; any word the puzzle
    // would not accept discards the save.
    if (!Array.isArray(saved.values) || saved.values.length > p.answers.length)
      return blank;
    let restored = blank;
    for (const word of saved.values) {
      const next =
        typeof word === "string"
          ? stepBoard(p, restored, { type: "word", word })
          : restored;
      if (next.values.length === restored.values.length) return blank;
      restored = next;
    }
    restored = { ...restored, notice: "" };
    return saved.phase === "revealed"
      ? stepBoard(p, restored, { type: "reveal" })
      : restored;
  }
  if (p.kind === "sudoku" || p.kind === "crossword")
    return restoreFill(p, saved, blank);
  if (p.kind === "balance") return restoreBalance(p, saved, blank);

  if (p.kind === "groups") {
    if (!Array.isArray(saved.history) || saved.history.length > 8) return blank;
    let restored = blank;
    for (const guess of saved.history) {
      if (
        !Array.isArray(guess) ||
        guess.length !== 4 ||
        new Set(guess).size !== 4 ||
        !guess.every(
          (v) => typeof v === "string" && /^(?:[0-9]|1[0-5])$/.test(v),
        )
      )
        return blank;
      restored = { ...restored, selected: [] };
      for (const v of guess)
        restored = stepBoard(p, restored, { type: "cell", index: Number(v) });
      restored = stepBoard(p, restored, { type: "check" });
    }
    if (saved.phase === "revealed")
      return stepBoard(p, restored, { type: "reveal" });
    if (
      restored.phase === "playing" &&
      Array.isArray(saved.selected) &&
      saved.selected.length <= 4
    )
      for (const i of saved.selected)
        if (typeof i === "number")
          restored = stepBoard(p, restored, { type: "cell", index: i });
    return restored;
  }

  if (p.kind === "wordgrid") {
    const valid = (v: unknown): v is string[] =>
      Array.isArray(v) &&
      v.length === 25 &&
      v.every(
        (c, i) =>
          typeof c === "string" &&
          (p.solution[i] === "#" ? c === "#" : /^[A-Z]$/.test(c)),
      ) &&
      [...v].sort().join("") === [...p.initial].sort().join("");
    if (
      !valid(saved.values) ||
      !Number.isInteger(saved.moves) ||
      saved.moves! < 0 ||
      saved.moves! > p.maxMoves
    )
      return blank;
    if (saved.phase === "revealed")
      return stepBoard(p, blank, { type: "reveal" });
    const values = saved.values;
    const phase = values.every((v, i) => v === p.solution[i])
      ? "solved"
      : saved.moves === p.maxMoves
        ? "failed"
        : "playing";
    return {
      ...blank,
      values,
      moves: saved.moves!,
      phase,
      history: Array.isArray(saved.history)
        ? saved.history.filter(valid).slice(-15)
        : [],
    };
  }
  if (p.kind === "crowns") {
    if (
      !Array.isArray(saved.values) ||
      saved.values.length !== p.size * p.size ||
      !saved.values.every((v) => ["", "C", "x"].includes(v))
    )
      return blank;
    const history = Array.isArray(saved.history)
      ? saved.history
          .filter(
            (row) =>
              Array.isArray(row) &&
              row.length === saved.values!.length &&
              row.every((v) => ["", "C", "x"].includes(v)),
          )
          .slice(-200)
      : [];
    const phase = crownsSolved(
      p,
      saved.values.flatMap((v, i) => (v === "C" ? [i] : [])),
    )
      ? "solved"
      : saved.phase === "revealed"
        ? "revealed"
        : "playing";
    if (phase === "revealed") return stepBoard(p, blank, { type: "reveal" });
    return { ...blank, values: saved.values, history, phase };
  }
  if (!Array.isArray(saved.selected) || saved.selected.length > p.size * p.size)
    return blank;
  let s = blank;
  for (const index of saved.selected) {
    if (typeof index !== "number") return blank;
    const next = stepBoard(p, s, { type: "cell", index });
    if (next === s) return blank;
    s = next;
  }
  if (saved.phase === "revealed") s = stepBoard(p, blank, { type: "reveal" });
  return s;
}
