import { loadDataset } from "../data.js";
import { gameName } from "../game-names.js";
import type { Mode, ExtraGame, JsonValue } from "../types.js";
import { button, element as el, required } from "../dom.js";
import { readJson, writeJson } from "../storage.js";
import { copyResults, SHARE_ORIGIN } from "../share.js";
import { watchDay } from "../daily/day-change.js";
import {
  practiceNonce,
  practiceSeed,
  showStartupFailure,
} from "./game-shell.js";
import type {
  ExtraData,
  ExtraSession,
  ExtraMove,
  ExtraSave,
} from "./extra-types.js";
import "./help.js";
import {
  dailyDate,
  inFeed,
  reportDaily,
  waitForFeedActivation,
  rushRound,
  reportRush,
  rushFeedback,
  onRushTimeout,
  rushSeed,
  startPractice,
  readRushDraft,
  saveRushDraft,
} from "../daily/bridge.js";
import { showRank } from "../daily/rank.js";
import { playRoundVerdict, roundVerdict } from "./round-verdict.js";
import { ladderClimb, playLadderClimb } from "./ladder-reveal.js";
import { clueAnswer, cluePips, playClueReveal } from "./clue-reveal.js";
import {
  extraPuzzle,
  extraScoreLabel,
  initialExtra,
  moveLimit,
  replayExtra,
  stepExtra,
  undoLadder,
  nextPracticePuzzle,
} from "./extra-puzzles.js";

const game = document.body.dataset.game as ExtraGame;
const quiz = required("#quiz");
const controls = [
  ...document.querySelectorAll<HTMLButtonElement>(".modes button"),
];
const key = (slot: string) => `dailyo:${game}:v1:${slot}`;
const read = <T>(slot: string) => readJson<T>(key(slot));
const write = (slot: string, value: object | Mode) =>
  writeJson(key(slot), value);
const ladder = game === "ladderrot";
const clue = game === "cluerot";
const sessions = {} as Record<Mode, ExtraSession>;
let dailySaved = true;
let mode: Mode =
  startPractice || (!inFeed && read("mode") === "practice")
    ? "practice"
    : "daily";
let day: string, data: ExtraData;

function list(items: string[], label: string, className: string) {
  const node = el("ol", undefined, className);
  node.setAttribute("aria-label", label);
  for (const item of items) node.append(el("li", item));
  return node;
}

function mount(slot: string, token: string): ExtraSession {
  const puzzle = extraPuzzle(game, data, token);
  const saved = read<ExtraSave>(slot);
  const state =
    saved?.token === token &&
    saved.puzzle === puzzle.id &&
    replayExtra(game, puzzle, saved.moves);
  return {
    slot,
    token,
    puzzle,
    state: state || initialExtra(game, puzzle),
    cycle: state ? (saved?.cycle ?? null) : null,
  };
}

function save(session: ExtraSession) {
  const saved = write(session.slot!, {
    token: session.token,
    puzzle: session.puzzle.id,
    moves: session.state.moves,
    cycle: session.cycle,
  });
  if (session.slot?.startsWith("daily:")) dailySaved = saved;
}

function resetDay() {
  const next = dailyDate();
  if (next === day) return false;
  day = next;
  sessions.daily = mount(`daily:${day}`, day);
  return true;
}

function loadPractice() {
  const saved = read<ExtraSave>("practice");
  const token =
    typeof saved?.token === "string" &&
    saved.token.startsWith("practice:") &&
    saved.token.length < 100
      ? saved.token
      : practiceSeed();
  const session = mount("practice", token);
  save(session);
  return session;
}

function selectMode(next: Mode) {
  if (next === "practice") sessions.practice ??= loadPractice();
  mode = next;
  resetDay();
  write("mode", mode);
  draw();
}

function move(value: ExtraMove) {
  if (rushRound === null && resetDay() && mode === "daily") {
    draw();
    return true;
  }
  const session = sessions[mode];
  let next = stepExtra(game, session.puzzle, session.state, value);
  if (next === session.state) return false;
  if (rushRound !== null && clue && value !== "" && next.phase !== "complete") {
    next = stepExtra(game, session.puzzle, session.state, null);
  }
  session.state = next;
  if (rushRound === null) save(session);
  else if (next.phase === "complete") {
    reportRush("answered", next.score !== null);
  }
  draw();
  if (next.phase === "complete") {
    quiz
      .querySelector<HTMLElement>("#extra-title")!
      .focus({ preventScroll: inFeed });
    // The result plays out once, right after the move that ended the puzzle.
    const landed = ladder ? playLadderClimb(quiz) : playClueReveal(quiz);
    if (landed !== undefined) playRoundVerdict(quiz, landed);
  } else quiz.querySelector("input")?.focus();
  return true;
}

function undo() {
  if (resetDay() && mode === "daily") {
    draw();
    return;
  }
  const session = sessions[mode];
  session.state = undoLadder(session.state);
  save(session);
  draw();
  quiz.querySelector("input")?.focus();
}

function form(
  labelText: string,
  submit: string,
  parse: (input: HTMLInputElement) => ExtraMove,
  feedback: HTMLElement,
  invalid: string,
  currentWord?: string,
) {
  const form = el("form", undefined, "extra-form");
  const label = el("label", labelText);
  const input = el("input", undefined, "country-search");
  input.id = "extra-input";
  input.type = "text";
  input.required = true;
  input.autocomplete = "off";
  label.htmlFor = input.id;
  input.spellcheck = false;
  input.maxLength = ladder ? 4 : 80;
  if (currentWord) {
    input.value = currentWord.toUpperCase();
    input.autocapitalize = "characters";
    const selectLetter = (index: number) => {
      const start = Math.max(0, Math.min(input.value.length - 1, index));
      input.setSelectionRange(start, start + 1);
    };
    selectLetter(0);
    input.onpointerup = () => {
      if (input.selectionStart === input.selectionEnd)
        selectLetter(input.selectionStart ?? 0);
    };
    input.onkeydown = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
        return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        selectLetter(
          (input.selectionStart ?? 0) + (event.key === "ArrowRight" ? 1 : -1),
        );
      }
    };
    input.oninput = () => {
      const start = input.selectionStart,
        end = input.selectionEnd;
      input.value = input.value.toUpperCase();
      input.setSelectionRange(start, end);
    };
  }
  const check = el("button", submit, "primary");
  check.type = "submit";
  form.append(label, input, check);
  form.onsubmit = (event) => {
    event.preventDefault();
    // An empty move reveals the next clue, which only its own button may do.
    const value = parse(input);
    if (value === "" || !move(value)) feedback.textContent = invalid;
  };
  return form;
}

function drawPlaying({ puzzle, state }: ExtraSession): HTMLElement[] {
  const feedback = el("p", undefined, "rot-feedback");
  feedback.setAttribute("role", "status");
  const actions = el("div", undefined, "rot-actions");
  if (puzzle.game === "ladderrot") {
    const heading = el(
      "h2",
      `${puzzle.start.toUpperCase()} to ${puzzle.goal.toUpperCase()}`,
    );
    const chain = list(
      state.path.map((word) => word.toUpperCase()),
      "Your word ladder",
      "rot-chain ladder-chain",
    );
    const text = el(
      "p",
      `${state.moves.length} ${state.moves.length === 1 ? "move" : "moves"} · ${puzzle.solution.length - 1} minimum`,
      "extra-metric",
    );
    if (state.path.length > 1 && rushRound === null)
      actions.append(button("Undo last word", undo));
    actions.append(
      button("Show solution", () => move(null), "secondary reveal-answer"),
    );
    return [
      heading,
      text,
      chain,
      form(
        "Next word",
        "Add word",
        (input) => input.value.trim().toLowerCase(),
        feedback,
        "Enter a new four-letter word that changes exactly one letter.",
        state.path.at(-1) ?? puzzle.start,
      ),
      feedback,
      actions,
    ];
  }
  const heading = el("h2", `Clue ${state.clue + 1} of ${puzzle.clues.length}`);
  const clues = list(
    puzzle.clues.slice(0, state.clue + 1),
    "Revealed clues",
    "clue-list",
  );
  if (state.moves.at(-1)) feedback.textContent = "Missed";
  if (state.clue < puzzle.clues.length - 1)
    actions.append(button("Next clue", () => move("")));
  actions.append(
    button("Show answer", () => move(null), "secondary reveal-answer"),
  );
  return [
    heading,
    clues,
    form(
      "Your guess",
      "Guess",
      (input) => input.value.trim(),
      feedback,
      "Enter a guess.",
    ),
    feedback,
    actions,
  ];
}

function result({ puzzle, state }: ExtraSession): HTMLElement[] {
  const label = extraScoreLabel(game, state.score);
  const content: HTMLElement[] = [];
  if (puzzle.game === "ladderrot") {
    const minimum = puzzle.solution.length - 1;
    const solved = state.score !== null;
    content.push(
      el("h2", `${puzzle.start.toUpperCase()} to ${puzzle.goal.toUpperCase()}`),
      roundVerdict(
        rushRound !== null ? rushFeedback(solved) : label,
        !solved
          ? `${minimum} moves`
          : state.score === minimum
            ? "Fewest possible"
            : `Fewest possible: ${minimum}`,
        solved ? "hit" : "plain",
        "extra-title",
      ),
    );
    if (solved) {
      content.push(ladderClimb(state.path, "Your word ladder", "solved"));
      const review = el("details", undefined, "solution-review");
      review.append(
        el("summary", "See a shortest solution"),
        list(
          puzzle.solution.map((word) => word.toUpperCase()),
          "Shortest solution",
          "rot-chain ladder-chain",
        ),
      );
      content.push(review);
    } else
      content.push(ladderClimb(puzzle.solution, "Shortest solution", "shown"));
  } else {
    const solved = state.score !== null;
    const read = state.clue + 1;
    // Rush ends on a wrong guess or a timeout; only the clock says Time's up.
    const said = rushRound !== null ? rushFeedback(solved) : label;
    const verdict = roundVerdict(
      said,
      "",
      solved ? "hit" : said === "Missed" ? "miss" : "plain",
      "extra-title",
    );
    verdict.append(cluePips(puzzle.clues.length, read, solved));
    content.push(
      verdict,
      clueAnswer(puzzle.answer, solved),
      list(puzzle.clues.slice(0, read), "Clues", "clue-list"),
    );
  }

  if (
    rushRound === null &&
    mode === "daily" &&
    state.score !== null &&
    day === dailyDate()
  ) {
    const rank = el("div", undefined, "daily-rank");
    showRank(
      rank,
      { game, day, puzzle: puzzle.id, answers: state.moves },
      state.score,
    );
    content.push(rank);
  }
  if (inFeed) return content;
  const actions = el("div", undefined, "rot-actions");
  if (mode === "practice") {
    actions.append(
      button(
        "New puzzle",
        () => {
          const next = nextPracticePuzzle(
            data,
            practiceNonce(),
            sessions.practice.puzzle.id,
            sessions.practice.cycle ?? null,
          );
          sessions.practice = {
            ...mount("practice", next.token),
            cycle: next.cycle,
          };
          save(sessions.practice);
          draw();
          quiz.querySelector("h2")!.focus();
        },
        "primary",
      ),
    );
  } else {
    const status = el("p", undefined, "rot-feedback");
    status.setAttribute("role", "status");
    actions.append(
      button(
        "Copy results",
        () =>
          void copyResults(
            `${gameName(game)} ${day}\n${label}\n${SHARE_ORIGIN}/${game}/`,
            status,
          ),
      ),
      button("Play practice", () => selectMode("practice"), "primary"),
    );
    content.push(actions, status);
    return content;
  }
  content.push(actions);
  return content;
}

function draw() {
  for (const control of controls)
    control.setAttribute("aria-pressed", String(control.id === mode));
  const session = sessions[mode];
  const complete = session.state.phase === "complete";
  const content = complete ? result(session) : drawPlaying(session);
  // The title is the puzzle's heading, or the verdict once it has one.
  const title =
    content
      .map((node) =>
        node.id === "extra-title"
          ? node
          : node.querySelector<HTMLElement>("#extra-title"),
      )
      .find((node) => node !== null) ?? content[0];
  title.id = "extra-title";
  title.tabIndex = -1;
  if (!complete && ladder && session.state.moves.length) {
    const actions = el("div", undefined, "rot-actions");
    actions.append(
      button("Restart puzzle", () => {
        session.state = initialExtra(game, session.puzzle);
        if (rushRound === null) save(session);
        draw();
        quiz.querySelector("h2")!.focus();
      }),
    );
    if (session.state.moves.length >= moveLimit)
      actions.prepend(el("p", "Move limit reached. Restart to try again."));
    content.push(actions);
  }
  quiz.replaceChildren(...content);
  reportDaily(
    complete ? "complete" : "playing",
    complete ? extraScoreLabel(game, session.state.score) : undefined,
    day,
    key(`daily:${day}`),
    dailySaved,
  );
}

async function start() {
  data = await loadDataset<ExtraData>(`/games/data/${game}.json`, "extra");
  if (rushRound !== null) {
    const puzzle = extraPuzzle(game, data, `${rushSeed(game)}:${rushRound}`);
    const session = {
      puzzle,
      state:
        replayExtra(game, puzzle, readRushDraft<JsonValue>()) ||
        initialExtra(game, puzzle),
    };
    sessions.daily = session;
    saveRushDraft(() => session.state.moves);
    onRushTimeout(() => {
      if (session.state.phase !== "playing") return;
      session.state = { ...session.state, phase: "complete", score: null };
      draw();
    });
    draw();
    reportRush("ready");
    return;
  }
  await waitForFeedActivation();
  if (mode === "practice") sessions.practice = loadPractice();
  resetDay();
  for (const control of controls)
    control.onclick = () => selectMode(control.id as Mode);
  watchDay(() => {
    if (resetDay() && mode === "daily") draw();
  });
  draw();
}

start().catch(() => showStartupFailure(quiz));
