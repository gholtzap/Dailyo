import { button, required, element as el } from "../dom.js";
import { readJson, writeJson } from "../storage.js";
import { copyResults as copyText, SHARE_ORIGIN } from "../share.js";
import { watchDay } from "../daily/day-change.js";
import { practiceSeed, showStartupFailure } from "./game-shell.js";
import { loadBoardFactory } from "./board-loader.js";
import { boardGames, type BoardGame } from "./board-catalog.js";
import {
  restoreBoard,
  stepBoard,
  type BoardPuzzle,
  type BoardState,
  type BoardAction,
} from "./board-state.js";
import {
  dailyDate,
  inFeed,
  reportDaily,
  waitForFeedActivation,
  startPractice,
} from "../daily/bridge.js";
import { roundVerdict, type RoundTone } from "./round-verdict.js";
import { playGroupsMotion, snapshotTiles } from "./groups-motion.js";
import { crosswordKeyboard } from "./crossword-keyboard.js";
import { playCrosswordEntry } from "./crossword-motion.js";
import { playCrosswordFinish } from "./crossword-motion.js";
import { playSudokuFinish } from "./sudoku-motion.js";
import { playCrownsFinish } from "./crowns-motion.js";
import { playPathFinish } from "./path-motion.js";
import { playWordGrid, snapshotSwap } from "./word-grid-motion.js";
import { playBalanceFinish } from "./balance-motion.js";
import { popGuessLetter, revealGuess } from "./wordguess-motion.js";
import { balanceConflicts, formatSolveTime } from "./boards/balance.js";
import {
  scoreGuess,
  letterMarks,
  type LetterMark,
} from "./boards/wordguess.js";
import {
  hiveRank,
  hiveScore,
  rankThresholds,
  usesAllLetters,
} from "./boards/hive.js";
import { loadDataset } from "../data.js";
import "./help.js";
const game = document.body.dataset.game as BoardGame;
const info = boardGames.find((x) => x.id === game)!;
const quiz = required("#quiz");
const modeKey = `dailyo:${game}:v1:mode`;
function rememberedMode() {
  try {
    return localStorage.getItem(modeKey) === "practice";
  } catch {
    return false;
  }
}

let day = dailyDate(),
  mode: "daily" | "practice" =
    startPractice || (!inFeed && rememberedMode()) ? "practice" : "daily";
let makeBoard: (seed: string) => BoardPuzzle;
let seed = day;
let puzzle: BoardPuzzle;
let state: BoardState;
let gesture: { state: "idle" } | { state: "drawing"; pointer: number } = {
  state: "idle",
};
const slot = (m = mode) =>
  `dailyo:${game}:v1:${m === "daily" ? `daily:${day}` : "practice"}`;
const read = () =>
  readJson<{
    seed?: unknown;
    state?: unknown;
    draft?: unknown;
    timing?: unknown;
  }>(slot());
// Old saves have no complete timing history. Keep their outcomes without
// presenting a newly measured fragment as the full solve time.
let timingComplete = true;
let savedSnapshot: string | null = null;
let sudokuCell: number | null = null;
// Unsubmitted letters are saved with this puzzle; accepted guesses live in BoardState.
let draft = "";
// Set when a rejected guess should shake its row on the next draw.
let rejected = false;
// View-only submission lifecycle; accepted guesses remain owned by BoardState.
// Current   | Event/condition     | Next       | Effect
// typing    | submit             | checking   | Validate one attempt
// checking  | accepted           | revealing  | Save, flip, update keys, celebrate
// checking  | rejected/error     | typing     | Keep draft, show notice
// checking  | edit               | typing     | Invalidate pending check
// revealing | finished           | typing/end | Draw next row or final result
// any       | load puzzle        | typing     | Cancel old presentation
// checking/revealing + submit, or revealing + edit: ignore.
let guessTurn:
  | { phase: "typing" }
  | {
      phase: "checking" | "revealing";
      attempt: AbortController;
    } = { phase: "typing" };
function cancelGuessTurn() {
  if (guessTurn.phase !== "typing") guessTurn.attempt.abort();
  guessTurn = { phase: "typing" };
}
function showGuessTurn() {
  const section = quiz.querySelector<HTMLElement>(".wordguess");
  if (!section) return;
  section.dataset.phase = guessTurn.phase;
  section.setAttribute("aria-busy", String(guessTurn.phase !== "typing"));
}
// Letter hive: the outer letters' current order, the word last found, and
// whether the word on show was just rejected (the next letter starts anew).
let hiveOrder: string[] = [];
let hiveFound = "";
let hiveStale = false;
let hiveShuffled = false;
// Set when the accepted-guess list could not load for the last check.
let listFailed = false;
let wordList: Promise<Set<string>> | null = null;
// The accepted-guess list loads after the first paint; answers are bundled.
function loadWordList() {
  wordList ??= loadDataset<string>("/games/data/wordguess-guesses.json")
    .then(async (words) => {
      const { wordguessAnswers } =
        await import("./boards/wordguess-answers.js");
      const known = new Set(wordguessAnswers.map((w) => w.toUpperCase()));
      for (let i = 0; i + 5 <= words.length; i += 5)
        known.add(words.slice(i, i + 5));
      return known;
    })
    .catch((error) => {
      wordList = null;
      throw error;
    });
  return wordList;
}
// Selection belongs to this view; puzzle values and completion stay in BoardState.
let crosswordSelection = { clue: 0, cell: 0 };
const puzzleModes =
  game === "crossword" || game === "sudoku" || game === "balance"
    ? el("div", undefined, "puzzle-modes")
    : null;
if (puzzleModes) {
  const modes = required(".modes");
  modes.before(puzzleModes);
  puzzleModes.append(modes);
}
// Timed games count only while their board is on a visible page. The running
// stretch belongs to this view; it is added to BoardState before each move and
// whenever the clock stops, so saved progress keeps the time.
// State     Event                 Rule/effect
// Stopped   Visible playing board Start a stretch; repeated starts keep it.
// Running   Hide/leave/complete   Settle and stop; terminal ticks are ignored.
// Stopped   Return/reload         Resume from saved elapsed, excluding the gap.
let clockSince: number | null = null;
let clockTimer: ReturnType<typeof setInterval> | undefined;
function settleClock() {
  if (clockSince === null) return;
  const now = performance.now();
  state = stepBoard(puzzle, state, { type: "tick", ms: now - clockSince });
  clockSince = now;
}
function stopClock() {
  if (clockSince === null) return;
  settleClock();
  // A passive clock checkpoint must not resurrect a cleared save or overwrite
  // progress written by another tab since this board's last move.
  try {
    if (localStorage.getItem(slot()) === savedSnapshot) save();
  } catch {}
  clockSince = null;
  clearInterval(clockTimer);
  clockTimer = undefined;
}
function runClock() {
  if (
    !["balance", "wordguess", "groups"].includes(puzzle.kind) ||
    state.phase !== "playing" ||
    document.visibilityState !== "visible"
  )
    return stopClock();
  clockSince ??= performance.now();
  if (puzzle.kind === "balance") {
    clockTimer ??= setInterval(showClock, 250);
    showClock();
  }
}
function showClock() {
  const clock = document.querySelector<HTMLElement>("[data-clock]");
  const ms =
    state.elapsed + (clockSince === null ? 0 : performance.now() - clockSince);
  const text = formatSolveTime(ms);
  if (clock && clock.textContent !== text) clock.textContent = text;
}
function load() {
  cancelGuessTurn();
  sudokuCell = null;
  draft = "";
  hiveFound = "";
  hiveStale = false;
  listFailed = false;
  crosswordSelection = { clue: 0, cell: 0 };
  flagged.clear();
  const raw = read();
  timingComplete = raw === null || raw.timing === "complete";
  seed =
    mode === "daily"
      ? day
      : typeof raw?.seed === "string" &&
          /^practice:[\w-]{1,100}$/.test(raw.seed)
        ? raw.seed
        : practiceSeed();
  puzzle = makeBoard(seed);
  state = restoreBoard(puzzle, raw?.state);
  if (
    puzzle.kind === "wordguess" &&
    state.phase === "playing" &&
    raw?.seed === seed &&
    typeof raw.draft === "string" &&
    /^[A-Z]{0,5}$/.test(raw.draft)
  )
    draft = raw.draft;
  if (puzzle.kind === "hive") hiveOrder = [...puzzle.outer];
  save();
}
function save() {
  const saved =
    state.phase === "playing" || puzzle.kind === "groups"
      ? state
      : { ...state, history: [] };
  const record = {
    seed,
    state: saved,
    ...(puzzle.kind === "wordguess" || puzzle.kind === "groups"
      ? { timing: timingComplete ? "complete" : "partial" }
      : {}),
    ...(puzzle.kind === "wordguess" && state.phase === "playing"
      ? { draft }
      : {}),
  };
  if (writeJson(slot(), record)) savedSnapshot = JSON.stringify(record);
}
function result() {
  if (puzzle.kind === "hive")
    return hiveRank(puzzle, hiveScore(state.values)).name;
  return state.phase === "solved"
    ? "Solved"
    : state.phase === "failed"
      ? "Not solved"
      : "Answer shown";
}
// Tiles of the latest wrong Groups guess; they nudge once on the next draw.
let missed: number[] = [];
// The Groups tile or crown the player just placed; only it pops on the next draw.
let picked: number[] = [];
// Crossword or Sudoku squares the last Check found wrong. Each mark stays until that
// square changes; only a fresh Check shakes them.
const flagged = new Set<number>();
let shaken = false;
function trackChecks(action: BoardAction, next: BoardState) {
  if (puzzle.kind !== "crossword" && puzzle.kind !== "sudoku") return;
  const solution = puzzle.solution;
  if (action.type === "check") {
    flagged.clear();
    next.values.forEach((v, i) => {
      if (v && v !== solution[i]) flagged.add(i);
    });
    shaken = true;
  } else if (action.type === "input") flagged.delete(action.index);
  else flagged.clear();
}
function act(action: BoardAction, deferDraw = false) {
  settleClock();
  const next = stepBoard(puzzle, state, action);
  if (next === state) return;
  missed = next.mistakes > state.mistakes ? next.selected : [];
  const target = puzzle.kind === "wordgrid" ? puzzle.solution : null;
  picked = target
    ? next.values.flatMap((v, i) =>
        v === target[i] && state.values[i] !== v ? [i] : [],
      )
    : puzzle.kind === "crowns"
      ? next.values.flatMap((v, i) =>
          v === "C" && state.values[i] !== "C" ? [i] : [],
        )
      : puzzle.kind === "balance"
        ? next.values.flatMap((v, i) =>
            v && v !== state.values[i] && next.phase === "playing" ? [i] : [],
          )
        : next.selected.filter((i) => !state.selected.includes(i));
  const ended = state.phase === "playing" && next.phase !== "playing";
  const tiles = puzzle.kind === "groups" ? snapshotTiles(quiz) : null;
  const swap =
    puzzle.kind === "wordgrid" &&
    action.type === "cell" &&
    next.moves > state.moves &&
    state.selected.length
      ? snapshotSwap(quiz, state.selected[0]!, action.index)
      : null;
  const prior = state.values;
  trackChecks(action, next);
  state = next;
  if (action.type === "reset") crosswordSelection = { clue: 0, cell: 0 };
  save();
  if (deferDraw) return;
  draw();
  // The result is the focus target once the player's own move ends the game.
  if (ended)
    quiz
      .querySelector<HTMLElement>("#puzzle-title")
      ?.focus({ preventScroll: true });
  if (
    !ended &&
    puzzle.kind === "crossword" &&
    action.type === "input" &&
    action.value
  )
    playCrosswordEntry(quiz, prior, state.values, puzzle.clues, action.index);
  if (ended && puzzle.kind === "crossword")
    playCrosswordFinish(quiz, prior, state.phase === "solved");
  if (puzzle.kind === "wordgrid" && (swap || ended))
    playWordGrid(
      quiz,
      swap,
      !ended
        ? null
        : state.phase === "solved"
          ? "solved"
          : state.phase === "revealed"
            ? "revealed"
            : "ended",
      prior,
    );
  if (ended && puzzle.kind === "path")
    playPathFinish(quiz, state.phase === "solved");
  if (ended && puzzle.kind === "crowns")
    playCrownsFinish(quiz, state.phase === "solved");
  if (ended && puzzle.kind === "sudoku")
    playSudokuFinish(quiz, prior, state.phase === "solved");
  if (ended && puzzle.kind === "balance")
    playBalanceFinish(quiz, prior, state.phase === "solved");
  if (tiles)
    playGroupsMotion(
      quiz,
      tiles,
      !ended ? null : state.phase === "solved" ? "solved" : "ended",
    );
}
// The groups the player found themselves, as opposed to ones shown to them.
function groupsFound() {
  if (puzzle.kind !== "groups") return [];
  const current = puzzle;
  return current.groups.flatMap((group, id) =>
    state.history.some((guess) =>
      guess.every((i) => group.words.includes(current.items[Number(i)])),
    )
      ? [id]
      : [],
  );
}
function groupsVerdict() {
  const found = groupsFound().length;
  const tone: RoundTone =
    state.phase === "solved"
      ? "hit"
      : state.phase === "failed"
        ? "miss"
        : "plain";
  const detail =
    state.phase === "solved"
      ? state.mistakes === 0
        ? "No mistakes"
        : `${state.mistakes} ${state.mistakes === 1 ? "mistake" : "mistakes"}`
      : `${found} of 4 groups found`;
  // The detail takes the mistakes line, so the board stays where it was.
  const status = el("div", undefined, "puzzle-status");
  status.append(
    el(
      "p",
      detail +
        (state.phase === "solved" && timingComplete
          ? ` · ${formatSolveTime(state.elapsed)}`
          : ""),
      "puzzle-progress round-verdict-detail",
    ),
  );
  return [roundVerdict(result(), "", tone, "puzzle-title"), status];
}
// The finished board's verdict, then the line that held its progress, so
// the board stays where it was under the player's last move.
function resultRows(): HTMLElement[] {
  if (puzzle.kind === "groups") return groupsVerdict();
  if (puzzle.kind === "crossword") return [];
  const tone: RoundTone =
    state.phase === "solved"
      ? "hit"
      : state.phase === "failed"
        ? "miss"
        : "plain";
  const line = resultLine();
  return [
    roundVerdict(result(), "", tone, "puzzle-title"),
    ...(line ? [el("p", line, "puzzle-progress")] : []),
  ];
}
function resultLine() {
  if (puzzle.kind === "hive")
    return `${hiveScore(state.values)} of ${puzzle.maxScore} points · ${state.values.length} of ${puzzle.answers.length} words`;
  if (puzzle.kind === "wordguess")
    return state.phase === "solved"
      ? `${state.values.length} of ${puzzle.tries} tries${timingComplete ? ` · ${formatSolveTime(state.elapsed)}` : ""}`
      : `The word was ${puzzle.answer}`;
  if (state.phase === "revealed") return "";
  switch (puzzle.kind) {
    case "balance":
      return `Time ${formatSolveTime(state.elapsed)}`;
    case "sudoku":
      return "36 of 36 squares";
    case "crossword":
      return "21 of 21 letters";
    case "crowns":
      return "6 of 6 crowns";
    case "path":
      return `${puzzle.size ** 2} of ${puzzle.size ** 2} squares`;
    case "wordgrid": {
      const solution = puzzle.solution;
      const placed = state.values.filter(
        (v, i) => v !== "#" && v === solution[i],
      ).length;
      return state.phase === "solved"
        ? `${state.moves} of ${puzzle.maxMoves} swaps used`
        : `${placed} of 21 letters in place`;
    }
    default:
      return "";
  }
}
function drawSudoku() {
  if (puzzle.kind !== "sudoku") throw new Error("Wrong board");
  const section = el("div");
  const grid = el("div", undefined, "puzzle-grid columns-6 sudoku-grid");
  grid.classList.toggle("is-revealed", state.phase === "revealed");
  const shake = shaken;
  shaken = false;
  grid.setAttribute("role", "group");
  grid.setAttribute("aria-label", "Mini Sudoku board");
  puzzle.initial.forEach((given, i) => {
    const cell = el("input", undefined, "puzzle-input sudoku-cell");
    cell.type = "text";
    cell.value = state.values[i];
    // The number palette is the touch keyboard; physical keys still work.
    cell.inputMode = "none";
    cell.maxLength = 1;
    cell.autocomplete = "off";
    cell.oninput = () => {
      if (/^[1-6]?$/.test(cell.value))
        act({ type: "input", index: i, value: cell.value });
      else cell.value = state.values[i];
    };
    cell.dataset.cell = String(i);
    cell.disabled = Boolean(given) || state.phase !== "playing";
    cell.setAttribute(
      "aria-label",
      `Row ${Math.floor(i / 6) + 1}, column ${(i % 6) + 1}${given ? ", given" : ""}${state.values[i] ? `, ${state.values[i]}` : ", empty"}`,
    );
    cell.setAttribute(
      "aria-current",
      String(state.phase === "playing" && sudokuCell === i),
    );
    cell.classList.toggle("is-given", Boolean(given));
    cell.classList.toggle("box-right", i % 6 === 2);
    cell.classList.toggle("box-bottom", Math.floor(i / 6) % 2 === 1 && i < 30);
    cell.onfocus = () => {
      sudokuCell = i;
      grid
        .querySelectorAll("[data-cell]")
        .forEach((node) =>
          node.setAttribute("aria-current", String(node === cell)),
        );
      section
        .querySelectorAll<HTMLButtonElement>(".sudoku-palette button")
        .forEach((node) => (node.disabled = false));
    };
    if (flagged.has(i)) {
      cell.classList.add("is-wrong", ...(shake ? ["is-fresh"] : []));
      cell.setAttribute("aria-invalid", "true");
      cell.setAttribute(
        "aria-label",
        `${cell.getAttribute("aria-label")}, wrong`,
      );
    }
    const square = el("div", undefined, "puzzle-entry");
    square.append(cell);
    grid.append(square);
  });
  section.append(grid);
  if (state.phase === "playing") {
    const palette = el("div", undefined, "sudoku-palette");
    palette.setAttribute("role", "group");
    palette.setAttribute("aria-label", "Number palette");
    for (const digit of ["1", "2", "3", "4", "5", "6", ""]) {
      const key = button(digit || "Erase", () => {
        if (sudokuCell !== null)
          act({ type: "input", index: sudokuCell, value: digit });
      });
      key.dataset.digit = digit || "erase";
      key.setAttribute("aria-label", digit ? `Place ${digit}` : "Erase");
      key.disabled = sudokuCell === null;
      palette.append(key);
    }
    section.append(palette);
  }
  return section;
}
const sides = [
  { delta: 1, name: "right" },
  { delta: -1, name: "left" },
  { delta: 6, name: "below" },
  { delta: -6, name: "above" },
];
function drawBalance() {
  if (puzzle.kind !== "balance") throw new Error("Wrong board");
  const current = puzzle;
  const marks =
    state.phase === "playing"
      ? balanceConflicts(current, state.values)
      : { cells: [], edges: [] };
  const fresh = picked;
  picked = [];
  const grid = el("div", undefined, "puzzle-grid columns-6 balance-grid");
  grid.classList.toggle("is-revealed", state.phase === "revealed");
  grid.classList.toggle("is-solved", state.phase === "solved");
  grid.setAttribute("role", "group");
  grid.setAttribute("aria-label", "Balance board");
  const names: Record<string, string> = { D: "disc", R: "ring" };
  state.values.forEach((value, i) => {
    const given = Boolean(current.initial[i]);
    const wrong = marks.cells.includes(i);
    const square = el("div", undefined, "puzzle-entry");
    const cell = button(
      "",
      () => act({ type: "cell", index: i }),
      "puzzle-cell balance-cell",
    );
    cell.dataset.cell = String(i);
    cell.disabled = given || state.phase !== "playing";
    cell.classList.toggle("is-given", given);
    cell.classList.toggle("is-wrong", wrong);
    if (value) {
      const symbol = el("span", undefined, "balance-symbol");
      symbol.dataset.symbol = value;
      symbol.classList.toggle("is-fresh", fresh.includes(i));
      symbol.setAttribute("aria-hidden", "true");
      cell.append(symbol);
    }
    // Each marker's rule is part of both squares' names.
    const rules = sides.flatMap(({ delta, name }) => {
      const other = i + delta;
      const edge = current.edges.find(
        (e) => (e.a === i && e.b === other) || (e.b === i && e.a === other),
      );
      return edge ? [`${edge.same ? "same as" : "opposite to"} ${name}`] : [];
    });
    cell.setAttribute(
      "aria-label",
      [
        `Row ${Math.floor(i / 6) + 1}, column ${(i % 6) + 1}`,
        value ? names[value] : "empty",
        ...(given ? ["given"] : []),
        ...rules,
        ...(wrong ? ["breaks a rule"] : []),
      ].join(", "),
    );
    const tip = el("span", cell.getAttribute("aria-label")!, "puzzle-tooltip");
    tip.id = `balance-tip-${i}`;
    tip.setAttribute("role", "tooltip");
    tip.setAttribute("aria-hidden", "true");
    cell.setAttribute("aria-describedby", tip.id);
    square.append(cell, tip);
    current.edges.forEach((edge, n) => {
      if (edge.a !== i) return;
      const marker = el("span", undefined, "balance-marker");
      marker.dataset.rule = edge.same ? "same" : "opposite";
      marker.dataset.side = edge.b === i + 1 ? "right" : "down";
      marker.classList.toggle("is-wrong", marks.edges.includes(n));
      marker.setAttribute("aria-hidden", "true");
      square.append(marker);
    });
    grid.append(square);
  });
  return grid;
}
function drawGroups() {
  if (puzzle.kind !== "groups") throw new Error("Wrong board");
  // Closures below cannot see narrowing of the module-level puzzle.
  const current = puzzle;
  const section = el("div");
  const label = (word: string) => word[0] + word.slice(1).toLowerCase();
  const nudged = missed,
    fresh = picked;
  missed = [];
  picked = [];
  const grid = el("div", undefined, "puzzle-grid columns-4 groups-grid");
  grid.setAttribute("role", "group");
  grid.setAttribute("aria-label", "Groups board");
  // Each solved group takes the board row its four tiles left. A finished
  // game also lays out every group the player did not find.
  const found = new Set(groupsFound());
  const bars =
    state.phase === "playing"
      ? state.found
      : [
          ...state.found,
          ...current.groups.flatMap((_, id) =>
            state.found.includes(id) ? [] : [id],
          ),
        ];
  for (const id of bars) {
    const group = current.groups[id];
    const solved = el("div", undefined, "puzzle-found");
    solved.dataset.group = String(id);
    solved.dataset.outcome = found.has(id) ? "found" : "missed";
    const words = el("p");
    group.words.forEach((word, n) => {
      if (n) words.append(" · ");
      const piece = el("span", label(word), "puzzle-found-word");
      piece.dataset.tile = String(current.items.indexOf(word));
      words.append(piece);
    });
    solved.append(el("h3", group.name), words);
    grid.append(solved);
  }
  current.items.forEach((word, i) => {
    if (bars.some((g) => current.groups[g].words.includes(word))) return;
    const b = button(
      label(word),
      () => act({ type: "cell", index: i }),
      "puzzle-cell group-word",
    );
    b.lang = "en";
    b.dataset.cell = String(i);
    b.setAttribute("aria-pressed", String(state.selected.includes(i)));
    b.classList.toggle("is-picked", state.selected.includes(i));
    b.classList.toggle("is-missed", nudged.includes(i));
    b.classList.toggle("is-fresh", fresh.includes(i));
    b.disabled = state.phase !== "playing";
    grid.append(b);
  });
  section.append(grid);
  return section;
}
function currentCrosswordClue() {
  if (puzzle.kind !== "crossword") throw new Error("Wrong board");
  return puzzle.clues[crosswordSelection.clue];
}
function selectCrosswordCell(
  cell: number,
  direction = currentCrosswordClue().direction,
) {
  if (puzzle.kind !== "crossword" || state.phase !== "playing") return;
  const clue = puzzle.clues.findIndex(
    (c) => c.direction === direction && c.cells.includes(cell),
  );
  const next =
    clue < 0 ? puzzle.clues.findIndex((c) => c.cells.includes(cell)) : clue;
  if (next < 0) return;
  crosswordSelection = { clue: next, cell };
  updateCrosswordSelection();
}
// Typing advances within a clue, then to the next unfinished clue. Next always
// cycles; deletion clears the square, or steps back when it is already empty.
// These synchronous selection changes never validate a partially filled word.
function enterCrosswordKey(key: string) {
  if (puzzle.kind !== "crossword" || state.phase !== "playing") return;
  const current = puzzle;
  const clue = currentCrosswordClue();
  let cell = crosswordSelection.cell;
  const nextClue = () => {
    if (puzzle.kind !== "crossword") return;
    const start = crosswordSelection.clue;
    const candidates = Array.from(
      { length: current.clues.length },
      (_, i) => (start + i + 1) % current.clues.length,
    );
    const index =
      candidates.find((i) =>
        current.clues[i].cells.some((c) => !state.values[c]),
      ) ?? candidates[0];
    const next = current.clues[index];
    crosswordSelection = {
      clue: index,
      cell: next.cells.find((c) => !state.values[c]) ?? next.cells[0],
    };
  };
  if (key === "Enter") nextClue();
  else if (key === "Backspace") {
    if (!state.values[cell])
      cell = clue.cells[Math.max(0, clue.cells.indexOf(cell) - 1)];
    crosswordSelection.cell = cell;
    act({ type: "input", index: cell, value: "" });
  } else if (/^[a-zA-Z]$/.test(key)) {
    act({ type: "input", index: cell, value: key });
    if (state.phase !== "playing") return;
    const remaining =
      clue.cells
        .slice(clue.cells.indexOf(cell) + 1)
        .find((c) => !state.values[c]) ??
      clue.cells.find((c) => !state.values[c]);
    if (remaining !== undefined) crosswordSelection.cell = remaining;
    else nextClue();
  } else return;
  updateCrosswordSelection();
  quiz
    .querySelector<HTMLElement>(`[data-cell="${crosswordSelection.cell}"]`)
    ?.focus({ preventScroll: true });
}
function updateCrosswordSelection() {
  if (puzzle.kind !== "crossword" || state.phase !== "playing") return;
  const clue = currentCrosswordClue();
  quiz.querySelectorAll<HTMLElement>(".puzzle-input").forEach((input) => {
    const cell = Number(input.dataset.cell);
    input.classList.toggle("is-current-word", clue.cells.includes(cell));
    input.classList.toggle("is-current-cell", cell === crosswordSelection.cell);
  });
  quiz.querySelectorAll<HTMLElement>("[data-clue]").forEach((button) => {
    const index = Number(button.dataset.clue);
    button.setAttribute(
      "aria-pressed",
      String(index === crosswordSelection.clue),
    );
    const filled =
      puzzle.kind === "crossword" &&
      puzzle.clues[index].cells.every((i) => Boolean(state.values[i]));
    button.classList.toggle("is-filled", filled);
    button.setAttribute("aria-description", filled ? "Filled" : "Unfinished");
  });
  const active = quiz.querySelector("#crossword-active-clue");
  if (active) {
    const heading = active.querySelector("strong")!;
    const text = active.querySelector("span")!;
    const label = `${clue.number} ${clue.direction}`;
    if (heading.textContent !== label) heading.textContent = label;
    if (text.textContent !== clue.text) text.textContent = clue.text;
  }
}
function crosswordActiveClue() {
  const active = el("div", undefined, "crossword-active-clue");
  active.id = "crossword-active-clue";
  active.setAttribute("aria-live", "polite");
  const copy = el("div", undefined, "crossword-clue-copy");
  copy.append(el("strong"), el("span"));
  const expanded =
    quiz.querySelector(".crossword-clues")?.classList.contains("is-expanded") ??
    false;
  const toggle = button(
    "All clues",
    () => {
      const open =
        quiz
          .querySelector(".crossword-clues")
          ?.classList.toggle("is-expanded") ?? false;
      toggle.setAttribute("aria-expanded", String(open));
    },
    "secondary crossword-clues-toggle",
  );
  toggle.setAttribute("aria-expanded", String(expanded));
  toggle.setAttribute("aria-controls", "crossword-clue-list");
  active.append(copy, toggle);
  return active;
}
function drawCrossword() {
  if (puzzle.kind !== "crossword") throw new Error("Wrong board");
  // Closures below cannot see narrowing of the module-level puzzle.
  const current = puzzle;
  const grid = el("div", undefined, "puzzle-grid columns-5 crossword-grid");
  grid.classList.toggle("is-revealed", state.phase === "revealed");
  const shake = shaken;
  shaken = false;
  grid.setAttribute("role", "group");
  grid.setAttribute("aria-label", "Mini crossword board");
  grid.id = "crossword-board";
  current.solution.forEach((target, i) => {
    if (target === "#") {
      grid.append(el("div", undefined, "puzzle-block"));
      return;
    }
    const square = el("div", undefined, "puzzle-entry");
    const input = el("input", undefined, "puzzle-input");
    input.type = "text";
    input.maxLength = 1;
    input.inputMode = "none";
    input.autocomplete = "off";
    input.autocapitalize = "characters";
    input.spellcheck = false;
    input.dataset.cell = String(i);
    input.value = state.values[i];
    input.readOnly = state.phase !== "playing";
    if (!input.readOnly) {
      input.setAttribute("aria-describedby", "crossword-active-clue");
      input.onfocus = () => selectCrosswordCell(i);
    }
    if (flagged.has(i)) {
      input.classList.add("is-wrong", ...(shake ? ["is-fresh"] : []));
      input.setAttribute("aria-invalid", "true");
    }
    input.setAttribute(
      "aria-label",
      `Row ${Math.floor(i / 5) + 1}, column ${(i % 5) + 1}`,
    );
    input.oninput = () => {
      const value = input.value.slice(-1);
      if (!/^[a-zA-Z]?$/.test(value)) {
        input.value = state.values[i];
        return;
      }
      crosswordSelection.cell = i;
      if (value) enterCrosswordKey(value);
      else act({ type: "input", index: i, value: "" });
    };
    square.append(input);
    if (current.numbers[i])
      square.append(el("span", String(current.numbers[i]), "puzzle-number"));
    grid.append(square);
  });
  return grid;
}
function crosswordClues() {
  const section = el("div", undefined, "puzzle-clues");
  if (puzzle.kind !== "crossword") return section;
  for (const direction of ["Across", "Down"] as const) {
    const group = el("div");
    group.append(el("h3", direction));
    for (const [index, clue] of puzzle.clues.entries()) {
      if (clue.direction !== direction) continue;
      const label = `${clue.number}. ${clue.text}`;
      if (state.phase !== "playing") {
        group.append(el("p", label, "puzzle-clue"));
        continue;
      }
      const control = button(
        label,
        () => {
          selectCrosswordCell(clue.cells[0], direction);
          quiz
            .querySelector<HTMLElement>(`[data-cell="${clue.cells[0]}"]`)
            ?.focus();
        },
        "puzzle-clue",
      );
      control.dataset.clue = String(index);
      control.setAttribute("aria-controls", "crossword-board");
      group.append(control);
    }
    section.append(group);
  }
  return section;
}
function drawWordGrid() {
  if (puzzle.kind !== "wordgrid") throw new Error("Wrong board");
  const grid = el("div", undefined, "puzzle-grid columns-5 word-grid");
  grid.classList.toggle("is-revealed", state.phase === "revealed");
  grid.setAttribute("role", "group");
  grid.setAttribute("aria-label", "Word grid board");
  const fresh = picked;
  picked = [];
  puzzle.solution.forEach((target, i) => {
    if (target === "#") {
      const blank = el("div", undefined, "puzzle-block");
      blank.setAttribute("aria-hidden", "true");
      grid.append(blank);
      return;
    }
    const value = state.values[i];
    const b = button(
      value,
      () => act({ type: "cell", index: i }),
      "puzzle-cell",
    );
    b.dataset.cell = String(i);
    b.dataset.value = value;
    // Only a letter the player just placed counts as news; earlier ones
    // look the same but stay quiet when the board redraws.
    const right = value === target && state.phase !== "revealed";
    b.classList.toggle("letter-right", right && fresh.includes(i));
    b.classList.toggle("letter-set", right && !fresh.includes(i));
    b.classList.toggle("is-picked", state.selected.includes(i));
    b.disabled = state.phase !== "playing" || value === target;
    b.setAttribute(
      "aria-label",
      `${value}, row ${Math.floor(i / 5) + 1}, column ${(i % 5) + 1}${value === target ? ", correct position" : ""}`,
    );
    grid.append(b);
  });
  return grid;
}
const markLabels: Record<LetterMark, string> = {
  hit: "in the right spot",
  near: "in the word, elsewhere",
  miss: "not in the word",
};
// Playing + draft edit -> Playing: clear the prior notice, save the draft,
// repaint only the entry. Submitted moves still go through act()/draw();
// terminal boards reject draft edits in typeLetter()/typeHive().
function paintDraft() {
  const previous = state;
  state = stepBoard(puzzle, state, { type: "clear" });
  rejected = false;
  if (puzzle.kind === "wordguess" || state !== previous) save();
  if (puzzle.kind === "wordguess") {
    const row = quiz.querySelector<HTMLElement>(
      `.wordguess-row[data-row="${state.values.length}"]`,
    )!;
    row.classList.remove("is-missed");
    if (draft) {
      row.removeAttribute("aria-hidden");
      row.setAttribute("role", "group");
      row.setAttribute("aria-label", `Guess ${state.values.length + 1}`);
    } else {
      row.setAttribute("aria-hidden", "true");
      row.removeAttribute("role");
      row.removeAttribute("aria-label");
    }
    row.querySelectorAll<HTMLElement>(".wordguess-tile").forEach((tile, i) => {
      const letter = draft[i] ?? "";
      const added = Boolean(letter && tile.textContent !== letter);
      tile.textContent = letter;
      if (letter) {
        tile.dataset.mark = "typed";
        tile.removeAttribute("aria-hidden");
        tile.setAttribute("role", "img");
        tile.setAttribute("aria-label", letter);
      } else {
        delete tile.dataset.mark;
        tile.setAttribute("aria-hidden", "true");
        tile.removeAttribute("role");
        tile.removeAttribute("aria-label");
      }
      if (added) popGuessLetter(tile);
    });
    quiz.querySelector(".puzzle-feedback")!.textContent = "";
  } else if (puzzle.kind === "hive") {
    const center = puzzle.center;
    const entry = quiz.querySelector<HTMLElement>(".hive-entry")!;
    entry.classList.remove("is-missed", "is-stale");
    entry.replaceChildren(
      ...[...draft].map((letter) =>
        el("span", letter, letter === center ? "hive-entry-center" : undefined),
      ),
    );
    quiz
      .querySelectorAll(".is-fresh")
      .forEach((node) => node.classList.remove("is-fresh"));
    const feedback = quiz.querySelector<HTMLElement>(".hive-feedback")!;
    feedback.textContent = "";
    feedback.dataset.tone = "miss";
  }
}
function typeLetter(key: string) {
  if (
    puzzle.kind !== "wordguess" ||
    state.phase !== "playing" ||
    guessTurn.phase === "revealing"
  )
    return;
  const next =
    key === "Backspace"
      ? draft.slice(0, -1)
      : draft.length < 5
        ? draft + key.toUpperCase()
        : draft;
  if (next === draft) return;
  cancelGuessTurn();
  showGuessTurn();
  draft = next;
  listFailed = false;
  // Editing the word answers the last notice, so it goes with the change.
  paintDraft();
}
async function submitGuess() {
  if (
    puzzle.kind !== "wordguess" ||
    state.phase !== "playing" ||
    guessTurn.phase !== "typing"
  )
    return;
  const attempt = new AbortController();
  guessTurn = { phase: "checking", attempt };
  showGuessTurn();
  const word = draft,
    current = puzzle;
  let known = false;
  if (word.length === 5 && word !== current.answer)
    try {
      known = (await loadWordList()).has(word);
    } catch {
      if (attempt.signal.aborted) return;
      // The guess waits; it is neither accepted nor called unknown.
      listFailed = true;
      cancelGuessTurn();
      draw();
      return;
    }
  // A mode or day change while the list loaded makes this guess stale.
  if (attempt.signal.aborted || puzzle !== current || draft !== word) return;
  listFailed = false;
  const action: BoardAction = { type: "guess", word, known };
  const next = stepBoard(puzzle, state, action);
  if (next.values.length <= state.values.length) {
    cancelGuessTurn();
    rejected = true;
    if (next === state) draw();
    else act(action);
    return;
  }
  const row = quiz.querySelector<HTMLElement>(
    `.wordguess-row[data-row="${state.values.length}"]`,
  )!;
  guessTurn = { phase: "revealing", attempt };
  showGuessTurn();
  draft = "";
  // Commit before motion: reload can always restore this accepted guess.
  act(action, true);
  await revealGuess(
    row,
    scoreGuess(word, current.answer),
    markLabels,
    next.phase === "solved",
    attempt.signal,
    () => {
      const known = letterMarks(state.values, current.answer);
      quiz.querySelectorAll<HTMLElement>(".wordguess-key").forEach((key) => {
        const letter = key.dataset.key!;
        const mark = known[letter];
        if (!mark) return;
        key.dataset.mark = mark;
        key.setAttribute("aria-label", `${letter}, ${markLabels[mark]}`);
      });
    },
  );
  if (attempt.signal.aborted) return;
  cancelGuessTurn();
  draw();
  if (state.phase !== "playing")
    quiz
      .querySelector<HTMLElement>("#puzzle-title")
      ?.focus({ preventScroll: true });
}
function drawWordGuess() {
  if (puzzle.kind !== "wordguess") throw new Error("Wrong board");
  const current = puzzle;
  const section = el("div", undefined, "wordguess");
  section.dataset.phase = "typing";
  const board = el("div", undefined, "puzzle-grid wordguess-grid");
  board.setAttribute("role", "group");
  board.setAttribute("aria-label", "Word guess board");
  const shake = rejected;
  rejected = false;
  // A finished board keeps only the rows that were played.
  const rows = state.phase === "playing" ? current.tries : state.values.length;
  for (let row = 0; row < rows; row++) {
    const guess = state.values[row];
    const typing =
      !guess && row === state.values.length && state.phase === "playing";
    const word = guess ?? (typing ? draft : "");
    const marks = guess ? scoreGuess(guess, current.answer) : null;
    const line = el("div", undefined, "wordguess-row");
    line.dataset.row = String(row);
    if (word) {
      line.setAttribute("role", "group");
      line.setAttribute("aria-label", `Guess ${row + 1}`);
    } else line.setAttribute("aria-hidden", "true");
    line.classList.toggle("is-missed", typing && shake);
    for (let i = 0; i < 5; i++) {
      const letter = word[i] ?? "";
      const tile = el("span", letter, "wordguess-tile");
      if (marks) tile.dataset.mark = marks[i];
      else if (letter) tile.dataset.mark = "typed";
      if (letter) {
        tile.setAttribute("role", "img");
        tile.setAttribute(
          "aria-label",
          marks ? `${letter}, ${markLabels[marks[i]]}` : letter,
        );
      } else tile.setAttribute("aria-hidden", "true");
      line.append(tile);
    }
    board.append(line);
  }
  section.append(board);
  if (state.phase !== "playing") return section;
  const known = letterMarks(state.values, current.answer);
  const keys = el("div", undefined, "wordguess-keys");
  keys.setAttribute("role", "group");
  keys.setAttribute("aria-label", "Keyboard");
  for (const letters of [
    [..."QWERTYUIOP"],
    [..."ASDFGHJKL"],
    ["Enter", ..."ZXCVBNM", "Backspace"],
  ]) {
    const row = el("div", undefined, "wordguess-key-row");
    for (const name of letters) {
      const label = name === "Backspace" ? "Del" : name;
      const control = button(
        label,
        () => (name === "Enter" ? void submitGuess() : typeLetter(name)),
        "wordguess-key",
      );
      control.dataset.key = name;
      // A mouse press keeps focus where it was, so the physical Enter key
      // still submits instead of pressing the last letter again.
      control.onmousedown = (e) => e.preventDefault();
      const mark = known[name];
      if (mark) {
        control.dataset.mark = mark;
        control.setAttribute("aria-label", `${name}, ${markLabels[mark]}`);
      } else if (name === "Backspace")
        control.setAttribute("aria-label", "Del, delete letter");
      row.append(control);
    }
    keys.append(row);
  }
  section.append(keys);
  return section;
}
const capitalize = (word: string) => word[0] + word.slice(1).toLowerCase();
function typeHive(key: string) {
  if (puzzle.kind !== "hive" || state.phase !== "playing") return;
  // A rejected word stays on show until the next key replaces it.
  const base = hiveStale ? "" : draft;
  const next =
    key === "Backspace"
      ? base.slice(0, -1)
      : base.length < 19
        ? base + key.toUpperCase()
        : base;
  hiveStale = false;
  if (next === draft) return;
  draft = next;
  hiveFound = "";
  paintDraft();
}
function submitHive() {
  if (puzzle.kind !== "hive" || state.phase !== "playing" || hiveStale) return;
  if (!draft) return;
  const word = draft;
  const next = stepBoard(puzzle, state, { type: "word", word });
  if (next.values.length > state.values.length) {
    draft = "";
    hiveFound = word;
  } else {
    rejected = true;
    hiveStale = true;
  }
  if (next === state) draw();
  else act({ type: "word", word });
}
function shuffleHive() {
  if (puzzle.kind !== "hive" || state.phase !== "playing") return;
  const before = hiveOrder.join("");
  do
    for (let i = hiveOrder.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [hiveOrder[i], hiveOrder[j]] = [hiveOrder[j], hiveOrder[i]];
    }
  while (hiveOrder.join("") === before);
  hiveShuffled = true;
  draw();
}
function hiveMeter() {
  if (puzzle.kind !== "hive") throw new Error("Wrong board");
  const score = hiveScore(state.values);
  const rank = hiveRank(puzzle, score);
  const ranks = rankThresholds(puzzle);
  const next = ranks.find((r) => r.points > score);
  const meter = el("div", undefined, "hive-meter");
  meter.setAttribute("role", "meter");
  meter.setAttribute("aria-label", "Rank");
  meter.setAttribute("aria-valuemin", "0");
  meter.setAttribute("aria-valuemax", String(puzzle.maxScore));
  meter.setAttribute("aria-valuenow", String(score));
  meter.setAttribute(
    "aria-valuetext",
    `${rank.name}, ${score} of ${puzzle.maxScore} points`,
  );
  const line = el("div", undefined, "hive-meter-line");
  line.append(
    el("strong", rank.name, "hive-rank"),
    el(
      "span",
      next
        ? `${score} ${score === 1 ? "point" : "points"} · ${next.name} at ${next.points}`
        : `${score} points`,
      "hive-points",
    ),
  );
  // One step for each rank after the first, filled once it is reached.
  const track = el("div", undefined, "hive-track");
  track.setAttribute("aria-hidden", "true");
  for (const r of ranks.slice(1)) {
    const step = el("span", undefined, "hive-step");
    step.classList.toggle("is-reached", score >= r.points);
    track.append(step);
  }
  meter.append(line, track);
  return meter;
}
function hiveWordList(words: string[], label: string, outcome: string) {
  const group = el("section", undefined, "hive-words");
  group.dataset.outcome = outcome;
  const heading = el("h3", label);
  const list = el("ul");
  for (const word of [...words].sort()) {
    const item = el("li", capitalize(word));
    item.lang = "en";
    if (usesAllLetters(word)) {
      item.classList.add("is-all-letters");
      item.setAttribute("aria-label", `${capitalize(word)}, all seven letters`);
    }
    item.classList.toggle("is-fresh", word === hiveFound);
    list.append(item);
  }
  group.append(heading, list);
  return group;
}
function drawHive() {
  if (puzzle.kind !== "hive") throw new Error("Wrong board");
  const current = puzzle;
  const section = el("div", undefined, "hive");
  const found = state.values;
  if (state.phase !== "playing") {
    const missed = current.answers.filter((w) => !found.includes(w));
    if (found.length)
      section.append(hiveWordList(found, `Found ${found.length}`, "found"));
    if (missed.length)
      section.append(hiveWordList(missed, `Missed ${missed.length}`, "missed"));
    hiveFound = "";
    return section;
  }
  const shake = rejected;
  rejected = false;
  // An output echoes each letter to screen readers as it is typed.
  const entry = el("output", undefined, "hive-entry");
  entry.setAttribute("aria-label", "Your word");
  entry.classList.toggle("is-missed", shake);
  entry.classList.toggle("is-stale", hiveStale);
  for (const letter of draft)
    entry.append(
      el(
        "span",
        letter,
        letter === current.center ? "hive-entry-center" : undefined,
      ),
    );
  const status = el("div", undefined, "hive-status");
  const feedback = el("p", state.notice, "hive-feedback");
  feedback.setAttribute("role", "status");
  feedback.dataset.tone = /^(All seven letters )?\+/.test(state.notice)
    ? "hit"
    : "miss";
  status.append(feedback);
  const board = el("div", undefined, "puzzle-grid hive-board");
  board.setAttribute("role", "group");
  board.setAttribute("aria-label", "Letters");
  board.classList.toggle("is-shuffled", hiveShuffled);
  hiveShuffled = false;
  [current.center, ...hiveOrder].forEach((letter, slot) => {
    const place = el("div", undefined, "hive-slot");
    place.dataset.slot = String(slot);
    const cell = button(letter, () => typeHive(letter), "hive-cell");
    cell.dataset.key = letter;
    cell.setAttribute(
      "aria-label",
      slot === 0 ? `${letter}, center letter` : letter,
    );
    cell.onmousedown = (e) => e.preventDefault();
    place.append(cell);
    board.append(place);
  });
  const controls = el("div", undefined, "hive-controls");
  for (const [name, label, run, style] of [
    ["Backspace", "Delete", () => typeHive("Backspace"), "secondary"],
    ["Shuffle", "Shuffle", shuffleHive, "secondary"],
    ["Enter", "Enter", submitHive, "primary"],
  ] as const) {
    const control = button(label, run, style);
    control.dataset.key = name;
    control.onmousedown = (e) => e.preventDefault();
    controls.append(control);
  }
  section.append(hiveMeter(), entry, status, board, controls);
  section.append(
    hiveWordList(
      found,
      `${found.length} ${found.length === 1 ? "word" : "words"}`,
      "found",
    ),
  );
  hiveFound = "";
  return section;
}
function drawBoard() {
  if (puzzle.kind === "balance") return drawBalance();
  if (puzzle.kind === "hive") return drawHive();
  if (puzzle.kind === "wordguess") return drawWordGuess();
  if (puzzle.kind === "sudoku") return drawSudoku();
  if (puzzle.kind === "groups") return drawGroups();
  if (puzzle.kind === "crossword") return drawCrossword();
  if (puzzle.kind === "wordgrid") return drawWordGrid();
  const grid = el(
    "div",
    undefined,
    `puzzle-grid columns-${puzzle.size} ${puzzle.kind}-grid`,
  );
  grid.setAttribute("role", "group");
  grid.setAttribute("aria-label", `${info.name} board`);
  grid.classList.toggle("is-revealed", state.phase === "revealed");
  grid.classList.toggle("is-solved", state.phase === "solved");
  for (let i = 0; i < puzzle.size * puzzle.size; i++) {
    const checkpoint =
      puzzle.kind === "path" ? puzzle.checkpoints.indexOf(i) : -1;
    const position =
      puzzle.kind === "path"
        ? state.selected.indexOf(i)
        : state.values[i] === "C"
          ? 0
          : -1;
    const b = button(
      puzzle.kind === "crowns"
        ? ""
        : checkpoint >= 0
          ? String(checkpoint + 1)
          : "",
      // Pointer input acts on pointerdown; this handles keyboard activation.
      (e) => {
        if (e.detail === 0) act({ type: "cell", index: i });
      },
      "puzzle-cell",
    );
    b.dataset.cell = String(i);
    // Shown crowns sit on plain squares: no gold ring, nothing earned.
    b.classList.toggle(
      "is-picked",
      position >= 0 &&
        !(puzzle.kind === "crowns" && state.phase === "revealed"),
    );
    b.classList.toggle("is-fresh", picked.includes(i));
    if (puzzle.kind === "path" && position >= 0)
      b.dataset.step = String(position);
    b.classList.toggle(
      "is-tail",
      puzzle.kind === "path" &&
        state.phase === "playing" &&
        position === state.selected.length - 1 &&
        position >= 0,
    );
    const previous =
      puzzle.kind === "path" && position > 0
        ? state.selected[position - 1]
        : undefined;
    const next =
      puzzle.kind === "path" && position >= 0
        ? state.selected[position + 1]
        : undefined;
    for (const neighbor of [previous, next])
      if (neighbor !== undefined) {
        const delta = neighbor - i;
        b.classList.add(
          delta === 1
            ? "connect-right"
            : delta === -1
              ? "connect-left"
              : delta === puzzle.size
                ? "connect-down"
                : "connect-up",
        );
      }
    b.classList.toggle("is-checkpoint", checkpoint >= 0);
    b.setAttribute(
      "aria-label",
      `Row ${Math.floor(i / puzzle.size) + 1}, column ${(i % puzzle.size) + 1}${checkpoint >= 0 ? `, checkpoint ${checkpoint + 1}` : ""}${position >= 0 ? `, path step ${position + 1}` : ""}`,
    );
    if (puzzle.kind === "crowns") {
      const region = String.fromCharCode(65 + puzzle.regions[i]);
      b.classList.add(`region-${puzzle.regions[i]}`);
      b.append(el("span", region, "puzzle-region"));
      // A crown, or the small dot a player uses to rule a square out.
      if (state.values[i]) {
        const mark = el(
          "span",
          undefined,
          state.values[i] === "C" ? "crowns-crown" : "crowns-ruled-out",
        );
        mark.setAttribute("aria-hidden", "true");
        b.append(mark);
      }
      b.setAttribute(
        "aria-label",
        `${state.values[i] === "C" ? "C " : state.values[i] === "x" ? "No " : ""}${region}, row ${Math.floor(i / puzzle.size) + 1}, column ${(i % puzzle.size) + 1}, region ${region}, ${state.values[i] === "C" ? "Crown" : state.values[i] === "x" ? "No crown" : "empty"}`,
      );
    }
    // A Crowns square shows its region letter, and its name carries the
    // rest; it needs no tooltip over the board.
    if (puzzle.kind !== "crowns") {
      const tip = el("span", b.getAttribute("aria-label")!, "puzzle-tooltip");
      tip.id = `cell-tip-${i}`;
      tip.setAttribute("role", "tooltip");
      tip.setAttribute("aria-hidden", "true");
      b.setAttribute("aria-describedby", tip.id);
      b.append(tip);
    }
    b.setAttribute("aria-pressed", String(position >= 0));
    b.disabled = state.phase !== "playing";
    b.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary) return;
      e.preventDefault();
      gesture =
        puzzle.kind === "path"
          ? { state: "drawing", pointer: e.pointerId }
          : { state: "idle" };
      act({ type: "cell", index: i });
    };
    grid.append(b);
  }
  picked = [];
  return grid;
}
function draw() {
  const active = document.activeElement as HTMLElement | null;
  const focus = active?.dataset.cell;
  const digitFocus = active?.dataset.digit;
  const keyFocus = active?.dataset.key;
  const actionFocus = active?.closest(".rot-actions")
    ? active.textContent
    : null;
  document
    .querySelectorAll<HTMLButtonElement>(".modes button")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.id === mode)));
  const title = el(
    "h2",
    state.phase === "playing"
      ? puzzle.kind === "sudoku" || puzzle.kind === "balance"
        ? "Fill the grid"
        : puzzle.kind === "wordguess"
          ? "Guess the word"
          : puzzle.kind === "hive"
            ? "Make words"
            : puzzle.kind === "groups"
              ? "Find four groups of four"
              : puzzle.kind === "crossword"
                ? "Solve the crossword"
                : puzzle.kind === "wordgrid"
                  ? "Complete six words"
                  : puzzle.kind === "crowns"
                    ? "Place six crowns"
                    : "Connect the checkpoints"
      : result(),
  );
  title.id = "puzzle-title";
  title.tabIndex = -1;
  if ((puzzleModes || puzzle.kind === "wordguess") && state.phase === "playing")
    title.className = "screen-reader-only";
  const resultBelowBoard =
    (puzzle.kind === "sudoku" || puzzle.kind === "balance") &&
    state.phase !== "playing";
  const content: HTMLElement[] =
    state.phase === "playing" ? [title] : resultBelowBoard ? [] : resultRows();
  const progress =
    puzzle.kind !== "hive" &&
    (state.phase === "playing" ||
      (puzzle.kind === "crossword" && state.phase === "solved")) &&
    el(
      "p",
      puzzle.kind === "balance"
        ? ""
        : puzzle.kind === "sudoku"
          ? `${state.values.filter(Boolean).length} of 36 squares`
          : puzzle.kind === "groups"
            ? `${4 - state.mistakes} mistakes left`
            : puzzle.kind === "wordguess"
              ? `${puzzle.tries - state.values.length} ${puzzle.tries - state.values.length === 1 ? "try" : "tries"} left`
              : puzzle.kind === "crossword"
                ? `${state.values.filter((v) => v && v !== "#").length} of 21 letters`
                : puzzle.kind === "wordgrid"
                  ? `${puzzle.maxMoves - state.moves} swaps left`
                  : puzzle.kind === "crowns"
                    ? `${state.values.filter((v) => v === "C").length} of 6 crowns`
                    : `${state.selected.length} of ${puzzle.size * puzzle.size} squares`,
      "puzzle-progress",
    );
  if (progress && puzzle.kind === "balance") {
    const time = el("span", formatSolveTime(state.elapsed));
    time.dataset.clock = "";
    progress.setAttribute("role", "timer");
    progress.append(el("span", "Time ", "screen-reader-only"), time);
  }
  puzzleModes?.querySelector(".puzzle-progress")?.remove();
  if (progress && puzzleModes) puzzleModes.append(progress);
  if (progress && (puzzle.kind === "groups" || puzzle.kind === "wordguess")) {
    // The guess result shares the progress line so the board never moves.
    const status = el("div", undefined, "puzzle-status");
    const feedback = el(
      "p",
      state.notice ||
        (listFailed && puzzle.kind === "wordguess"
          ? "The word list could not load"
          : ""),
      "puzzle-feedback",
    );
    feedback.setAttribute("role", "status");
    status.append(progress, feedback);
    content.push(status);
  } else if (progress && !puzzleModes) content.push(progress);
  const crosswordLayout =
    puzzle.kind === "crossword"
      ? el("div", undefined, "crossword-layout")
      : null;
  const boardContent: HTMLElement[] = crosswordLayout ? [] : content;
  if (crosswordLayout) content.push(crosswordLayout);
  if (crosswordLayout) {
    if (state.phase === "playing") boardContent.push(crosswordActiveClue());
    else {
      const outcome = el("div", undefined, "crossword-result");
      outcome.append(
        roundVerdict(
          result(),
          "",
          state.phase === "solved" ? "hit" : "plain",
          "puzzle-title",
        ),
      );
      boardContent.push(outcome);
    }
  }
  boardContent.push(drawBoard());
  if (resultBelowBoard) {
    const outcome = el("div", undefined, "puzzle-result-below");
    outcome.append(...resultRows());
    boardContent.push(outcome);
  }
  if (crosswordLayout) {
    if (state.phase === "playing")
      boardContent.push(crosswordKeyboard(enterCrosswordKey));
    const drawer = el("div", undefined, "crossword-clues");
    const expanded =
      quiz
        .querySelector(".crossword-clues")
        ?.classList.contains("is-expanded") ?? false;
    drawer.classList.toggle(
      "is-expanded",
      expanded || state.phase !== "playing",
    );
    const clues = crosswordClues();
    clues.id = "crossword-clue-list";
    drawer.append(clues);
    boardContent.push(drawer);
  }
  if (
    state.notice &&
    puzzle.kind !== "groups" &&
    puzzle.kind !== "wordguess" &&
    puzzle.kind !== "hive"
  ) {
    const note = el("p", state.notice, "rot-feedback");
    note.setAttribute("role", "status");
    boardContent.push(note);
  }
  const actions = el("div", undefined, "rot-actions");
  if (state.phase === "playing") {
    if (puzzle.kind === "groups") {
      const submit = button(
        "Submit group",
        () => act({ type: "check" }),
        "primary",
      );
      submit.disabled = state.selected.length !== 4;
      actions.append(submit);
    }
    const undo =
      puzzle.kind === "wordguess" || puzzle.kind === "hive"
        ? null
        : puzzle.kind === "groups"
          ? button("Deselect all", () => act({ type: "clear" }))
          : button("Undo", () => act({ type: "undo" }));
    if (undo) {
      undo.disabled =
        puzzle.kind === "path" || puzzle.kind === "groups"
          ? state.selected.length === 0
          : state.history.length === 0;
      actions.append(undo);
    }
    if (puzzle.kind === "crossword" || puzzle.kind === "sudoku")
      actions.append(button("Check answers", () => act({ type: "check" })));
    const reset = button("Restart", () => act({ type: "reset" }));
    reset.disabled =
      puzzle.kind === "path" || puzzle.kind === "groups"
        ? state.selected.length === 0
        : !state.values.some(Boolean);
    if (
      puzzle.kind !== "groups" &&
      puzzle.kind !== "wordguess" &&
      puzzle.kind !== "hive"
    )
      actions.append(reset);
    if (puzzle.kind === "balance") {
      const { initial } = puzzle;
      reset.disabled = state.values.every((v, i) => v === initial[i]);
    }
    // Finishing Letter hive ends today's game, so it asks once more.
    const answer = el("details", undefined, "puzzle-assistance");
    answer.append(
      el(
        "summary",
        puzzle.kind === "hive" ? "Finish puzzle" : "Help with this puzzle",
      ),
      button(puzzle.kind === "hive" ? "Show missed words" : "Show answer", () =>
        act({ type: "reveal" }),
      ),
    );
    if (actions.childElementCount) boardContent.push(actions);
    content.push(answer);
  } else {
    if (mode === "daily")
      actions.append(
        button(
          "Play practice",
          () => selectMode("practice"),
          inFeed ? "secondary" : "primary",
        ),
      );
    else actions.append(button("New puzzle", newPuzzle, "primary"));
    actions.append(button("Copy results", copyResults));
    // A failed Groups or Word guess board already shows the answer.
    if (
      state.phase === "failed" &&
      puzzle.kind !== "groups" &&
      puzzle.kind !== "wordguess"
    )
      actions.append(button("Show answer", () => act({ type: "reveal" })));
    boardContent.push(actions);
  }
  crosswordLayout?.append(...boardContent);
  quiz.replaceChildren(...content);
  updateCrosswordSelection();
  if (focus && state.phase === "playing")
    quiz
      .querySelector<HTMLElement>(`[data-cell="${focus}"]`)
      ?.focus({ preventScroll: true });
  if (keyFocus && state.phase === "playing")
    quiz
      .querySelector<HTMLElement>(`[data-key="${keyFocus}"]`)
      ?.focus({ preventScroll: true });
  if (digitFocus && state.phase === "playing")
    quiz
      .querySelector<HTMLElement>(`[data-digit="${digitFocus}"]`)
      ?.focus({ preventScroll: true });
  // Keep keyboard focus on the action used, or on the board once it is unavailable.
  if (actionFocus && state.phase === "playing") {
    const same = [
      ...quiz.querySelectorAll<HTMLButtonElement>(".rot-actions button"),
    ].find((b) => b.textContent === actionFocus && !b.disabled);
    (
      same ?? quiz.querySelector<HTMLElement>(".puzzle-cell:not(:disabled)")
    )?.focus({ preventScroll: true });
  }
  if (mode === "daily")
    reportDaily(
      state.phase === "playing" ? "playing" : "complete",
      state.phase === "playing" ? undefined : sharedResult(),
      day,
    );
  runClock();
}
// Feed results describe the outcome, rather than a rank such as "Starting".
function sharedResult() {
  if (puzzle.kind === "hive") {
    const points = hiveScore(state.values);
    return `${points} ${points === 1 ? "point" : "points"}${state.phase === "solved" ? " · All words found" : ""}`;
  }
  if (puzzle.kind === "wordguess")
    return state.phase === "solved"
      ? `${state.values.length}/${puzzle.tries}${timingComplete ? ` · ${formatSolveTime(state.elapsed)}` : ""}`
      : state.phase === "revealed"
        ? "Answer revealed"
        : `Not solved · ${state.values.length}/${puzzle.tries}`;
  if (puzzle.kind === "groups") {
    if (state.phase !== "solved")
      return state.phase === "revealed" ? "Answer revealed" : "Not solved";
    const mistakes =
      state.mistakes === 0
        ? "No mistakes"
        : `${state.mistakes} ${state.mistakes === 1 ? "mistake" : "mistakes"}`;
    return `${timingComplete ? `Solved in ${formatSolveTime(state.elapsed)}` : "Solved"} · ${mistakes}`;
  }
  return puzzle.kind === "balance" && state.phase === "solved"
    ? `Solved in ${formatSolveTime(state.elapsed)}`
    : result();
}
function selectMode(next: "daily" | "practice") {
  // Practice has its own page and save; it cannot become a Daily feed round.
  if (inFeed && next === "practice") {
    window.top?.location.assign(`${location.pathname}?practice=1`);
    return;
  }
  stopClock();
  gesture = { state: "idle" };
  mode = next;
  if (!inFeed)
    try {
      localStorage.setItem(modeKey, mode);
    } catch {}
  load();
  draw();
}
function newPuzzle() {
  stopClock();
  try {
    localStorage.removeItem(slot());
  } catch {}
  load();
  draw();
}
function copyResults() {
  let status = quiz.querySelector<HTMLElement>("[data-copy-status]");
  if (!status) {
    status = el("p", undefined, "rot-feedback");
    status.dataset.copyStatus = "";
    status.setAttribute("role", "status");
    quiz.append(status);
  }
  // Word guess shares its tile colours, never the letters.
  const current = puzzle;
  const grid =
    current.kind === "wordguess"
      ? `\n${state.values
          .map((guess) =>
            scoreGuess(guess, current.answer)
              .map((m) => (m === "hit" ? "🟩" : m === "near" ? "🟧" : "⬛"))
              .join(""),
          )
          .join("\n")}`
      : "";
  void copyText(
    `dailyo · ${info.name} · ${mode === "daily" ? day : "Practice"}\n${sharedResult()}${grid}\n\n${SHARE_ORIGIN}/${game}/`,
    status,
  );
}
window.addEventListener("pointermove", (e) => {
  if (
    gesture.state !== "drawing" ||
    e.pointerId !== gesture.pointer ||
    state.phase !== "playing"
  )
    return;
  const target = document
    .elementFromPoint(e.clientX, e.clientY)
    ?.closest<HTMLElement>("[data-cell]");
  if (target && quiz.contains(target))
    act({ type: "cell", index: Number(target.dataset.cell) });
});
window.addEventListener("pointerup", () => {
  gesture = { state: "idle" };
});
window.addEventListener("pointercancel", () => {
  gesture = { state: "idle" };
});
window.addEventListener("blur", () => {
  gesture = { state: "idle" };
});
quiz.addEventListener("keydown", (e) => {
  const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-cell]");
  if (!cell) return;
  const i = Number(cell.dataset.cell);
  if (
    puzzle.kind === "crossword" &&
    state.phase === "playing" &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    (/^[a-zA-Z]$/.test(e.key) || e.key === "Backspace" || e.key === "Enter")
  ) {
    e.preventDefault();
    enterCrosswordKey(e.key);
    return;
  }
  const delta = {
    ArrowRight: 1,
    ArrowLeft: -1,
    ArrowDown: puzzle.size,
    ArrowUp: -puzzle.size,
  }[e.key];
  if (delta !== undefined) {
    e.preventDefault();
    let n = i + delta;
    if (puzzle.kind === "sudoku" || puzzle.kind === "balance") {
      while (
        n >= 0 &&
        n < puzzle.size * puzzle.size &&
        (Math.abs(delta) !== 1 ||
          Math.floor(n / puzzle.size) === Math.floor(i / puzzle.size)) &&
        quiz.querySelector<HTMLButtonElement | HTMLInputElement>(
          `[data-cell="${n}"]`,
        )?.disabled
      )
        n += delta;
    }
    if (
      n >= 0 &&
      n < puzzle.size * puzzle.size &&
      (Math.abs(delta) !== 1 ||
        Math.floor(n / puzzle.size) === Math.floor(i / puzzle.size))
    ) {
      if (puzzle.kind === "crossword")
        selectCrosswordCell(
          n,
          Math.abs(delta) === puzzle.size ? "Down" : "Across",
        );
      quiz.querySelector<HTMLElement>(`[data-cell="${n}"]`)?.focus();
    }
  }
  if (puzzle.kind === "balance") {
    const value =
      e.key === "1"
        ? "D"
        : e.key === "2"
          ? "R"
          : ["Backspace", "Delete", "0"].includes(e.key)
            ? ""
            : null;
    if (value !== null && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      act({ type: "input", index: i, value });
    }
    return;
  }
  if (puzzle.kind === "sudoku") {
    if (/^[1-6]$/.test(e.key) || e.key === "Backspace" || e.key === "Delete") {
      e.preventDefault();
      act({
        type: "input",
        index: i,
        value: /^[1-6]$/.test(e.key) ? e.key : "",
      });
    }
    return;
  }
  if (e.key === "Backspace" && e.target instanceof HTMLInputElement) {
    e.preventDefault();
    act({ type: "input", index: i, value: "" });
    return;
  }
  if (e.key === "Backspace") {
    e.preventDefault();
    act({ type: "undo" });
  }
});
// Letters, Backspace and Enter type into Letter hive the same way. Letters
// outside the puzzle do nothing.
document.addEventListener("keydown", (e) => {
  if (!puzzle) return;
  if (
    puzzle.kind !== "hive" ||
    state.phase !== "playing" ||
    e.defaultPrevented ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    document.querySelector("dialog[open]")
  )
    return;
  const target = e.target as HTMLElement;
  if (target.closest("input, textarea, select, [contenteditable]")) return;
  const letter = e.key.toUpperCase();
  if (e.key === "Enter") {
    if (target.closest("button, a, summary")) return;
    e.preventDefault();
    submitHive();
  } else if (e.key === "Backspace") {
    e.preventDefault();
    typeHive("Backspace");
  } else if (
    /^[a-zA-Z]$/.test(e.key) &&
    (letter === puzzle.center || hiveOrder.includes(letter))
  ) {
    e.preventDefault();
    typeHive(letter);
  }
});
// Letters, Backspace and Enter type into Word guess from anywhere on the page,
// except while a dialog or a text field is using those keys.
document.addEventListener("keydown", (e) => {
  if (!puzzle) return;
  if (
    puzzle.kind !== "wordguess" ||
    state.phase !== "playing" ||
    e.defaultPrevented ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    document.querySelector("dialog[open]")
  )
    return;
  const target = e.target as HTMLElement;
  if (target.closest("input, textarea, select, [contenteditable]")) return;
  if (e.key === "Enter") {
    // Focused controls keep their native activation, even with a draft.
    if (target.closest("button, a, summary")) return;
    e.preventDefault();
    void submitGuess();
  } else if (e.key === "Backspace" || /^[a-zA-Z]$/.test(e.key)) {
    e.preventDefault();
    typeLetter(e.key);
  }
});
function changeDay() {
  const next = dailyDate();
  if (next === day) return;
  if (mode === "daily") stopClock();
  day = next;
  if (mode === "daily") {
    load();
    draw();
  }
}
try {
  makeBoard = await loadBoardFactory(game);
  await waitForFeedActivation();
  load();
  watchDay(changeDay);
  // Install lifecycle listeners only after the initial board exists.
  document.addEventListener("visibilitychange", runClock);
  window.addEventListener("pagehide", stopClock);
  draw();
  required("#daily").onclick = () => selectMode("daily");
  required("#practice").onclick = () => selectMode("practice");
  // Fetch the accepted-guess list after the board is on screen.
  if (game === "wordguess")
    setTimeout(() => void loadWordList().catch(() => {}));
} catch {
  required(".modes").hidden = true;
  showStartupFailure(quiz);
}
