import { loadDataset, loadRushPuzzle } from "../data.js";
import { button, element as el, required } from "../dom.js";
import { readJson, writeJson } from "../storage.js";
import { copyResults, SHARE_ORIGIN } from "../share.js";
import { watchDay } from "../daily/day-change.js";
import { designDuration, designValue } from "../design.js";
import { gameName } from "../game-names.js";
import type { JsonValue } from "../types.js";
import { showGameProgress } from "./help.js";
import { practiceSeed, showStartupFailure } from "./game-shell.js";
import { turnQuestion } from "./question-turn.js";
import {
  playRoundVerdict,
  revealMotionAllowed,
  roundVerdict,
} from "./round-verdict.js";
import type { RoundTone } from "./round-verdict.js";
import {
  dailyDate,
  inFeed,
  onRushTimeout,
  readRushDraft,
  reportDaily,
  reportRush,
  rushFeedback,
  rushRound,
  rushSeed,
  saveRushDraft,
  startPractice,
  waitForFeedActivation,
} from "../daily/bridge.js";
import { showRank } from "../daily/rank.js";
import {
  parseDifficulty,
  practiceSettings,
  practiceSlot,
} from "./difficulty.js";
import type { PracticeDifficulty } from "./difficulty.js";
import {
  colorOf,
  fileOf,
  findMove,
  inCheck,
  legalMoves,
  parseFen,
  play,
  rankOf,
  san,
  squareName,
  toUci,
  typeOf,
} from "./chess-rules.js";
import type { Move, PieceType, Position } from "./chess-rules.js";
import {
  chessOutcome,
  chessPuzzleId,
  chessSet,
  emptyChessAnswer,
  gradeChess,
  PRACTICE_RANGES,
  startPosition,
  validChessAnswer,
} from "./chess-puzzles.js";
import type {
  ChessAnswer,
  ChessData,
  ChessOutcome,
  ChessPuzzle,
} from "./chess-puzzles.js";

const game = "chessrot";
const quiz = required("#quiz");
const controls = [
  ...document.querySelectorAll<HTMLButtonElement>(".modes button"),
];
const isRush = rushRound !== null;
const storageKey = (slot: string) => `dailyo:${game}:v1:${slot}`;
const read = (slot: string) => readJson<JsonValue>(storageKey(slot));
const write = (
  slot: string,
  value:
    | { seed: string; answers: ChessAnswer[] }
    | "daily"
    | "practice"
    | PracticeDifficulty,
) => writeJson(storageKey(slot), value);
const PIECE_NAMES: Record<PieceType, string> = {
  p: "pawn",
  n: "knight",
  b: "bishop",
  r: "rook",
  q: "queen",
  k: "king",
};
const pieceImage = (piece: string) =>
  `/games/media/chess/${colorOf(piece)}${piece.toUpperCase()}.svg`;
/** Time between moves when the solution plays back. */
const REVIEW_STEP_MS = 900;
const sideName = (position: Position) =>
  position.turn === "w" ? "White" : "Black";

interface Session {
  seed: string;
  puzzles: ChessPuzzle[];
  answers: ChessAnswer[];
  index: number;
}
let data: ChessData;
let rushPuzzles: ChessPuzzle[] | undefined;
let day = dailyDate();
let dailySaved = true;
let mode: "daily" | "practice" =
  startPractice || (!inFeed && read("mode") === "practice")
    ? "practice"
    : "daily";
const sessions = {} as Record<"daily" | "practice", Session>;
let loadPractice: () => Session;
let difficulty = parseDifficulty(read("difficulty"));
let settings: ReturnType<typeof practiceSettings> | undefined;
let focusNext = false;

const outcomeOf = (puzzle: ChessPuzzle, answer: ChessAnswer) =>
  chessOutcome(puzzle, answer) ?? "playing";
const finished = (puzzle: ChessPuzzle, answer: ChessAnswer) =>
  outcomeOf(puzzle, answer) !== "playing";

function mount(
  seed: string,
  saved?: JsonValue | null,
  level?: PracticeDifficulty,
): Session {
  const puzzles =
    rushPuzzles ??
    chessSet(
      data,
      seed,
      rushRound !== null
        ? { rush: rushRound }
        : level
          ? { difficulty: level }
          : {},
    );
  const session: Session = {
    seed,
    puzzles,
    answers: puzzles.map(emptyChessAnswer),
    index: 0,
  };
  if (saved && typeof saved === "object" && !Array.isArray(saved)) {
    const candidate = saved as { seed?: unknown; answers?: JsonValue };
    const answers = candidate.answers;
    if (
      candidate.seed === seed &&
      Array.isArray(answers) &&
      answers.length === puzzles.length &&
      answers.every((answer, i) => validChessAnswer(puzzles[i]!, answer))
    ) {
      const valid = answers as unknown as ChessAnswer[];
      let first = valid.findIndex((a, i) => !finished(puzzles[i]!, a));
      if (first < 0) first = puzzles.length;
      // Saved progress is finished puzzles followed by at most one in progress.
      if (valid.slice(first + 1).every((a) => !a.moves.length && !a.revealed)) {
        session.answers = valid;
        session.index = first;
      }
    }
  }
  return session;
}
function save() {
  if (isRush) return;
  const saved = write(
    mode === "daily" ? `daily:${day}` : practiceSlot(difficulty),
    { seed: sessions[mode].seed, answers: sessions[mode].answers },
  );
  if (mode === "daily") dailySaved = saved;
}
function resetDay() {
  if (isRush || dailyDate() === day) return false;
  day = dailyDate();
  sessions.daily = mount(day, read(`daily:${day}`));
  return true;
}
function selectMode(next: "daily" | "practice") {
  if (next === "practice") sessions.practice ??= loadPractice();
  mode = next;
  resetDay();
  write("mode", mode);
  draw();
}
function current() {
  const s = sessions[mode];
  return { s, puzzle: s.puzzles[s.index]!, answer: s.answers[s.index]! };
}

/** One step of a line: the position after a move and the move that led there. */
interface Frame {
  position: Position;
  move?: Move;
}
/** Plays UCI moves from a position, keeping every intermediate frame. */
function line(start: Position, moves: string[]): Frame[] {
  const frames: Frame[] = [{ position: start }];
  for (const uci of moves) {
    const position = frames.at(-1)!.position;
    const move = findMove(position, uci);
    if (!move) break;
    frames.push({ position: play(position, move), move });
  }
  return frames;
}
/** The opponent's move that opened the puzzle, highlighted as the last move. */
const setupMove = (puzzle: ChessPuzzle) =>
  findMove(parseFen(puzzle.fen), puzzle.setup);
/** The player's moves, each correct one followed by the opponent's reply. */
function playedLine(puzzle: ChessPuzzle, answer: ChessAnswer) {
  const moves: string[] = [];
  answer.moves.forEach((uci, i) => {
    moves.push(uci);
    const reply = puzzle.solution[i * 2 + 1];
    if (uci === puzzle.solution[i * 2] && reply) moves.push(reply);
  });
  return line(startPosition(puzzle), moves);
}
function notation(frames: Frame[]) {
  const parts: string[] = [];
  for (let i = 1; i < frames.length; i++) {
    const before = frames[i - 1]!.position;
    const text = san(before, frames[i]!.move!);
    if (before.turn === "w") parts.push(`${before.fullmove}. ${text}`);
    else if (i === 1) parts.push(`${before.fullmove}… ${text}`);
    else parts.push(text);
  }
  return parts.join(" ");
}

// The board. Squares are buttons in visual order; the player's side is at the bottom.
interface Marks {
  last?: Move;
  tone?: "wrong" | "solved";
  selected?: number;
  targets?: Move[];
}
interface Board {
  element: HTMLElement;
  squares: Map<number, HTMLElement>;
  paint(position: Position, marks?: Marks): void;
  slide(move: Move): void;
}
function createBoard(flip: boolean, interactive: boolean): Board {
  const element = el("div", undefined, "chess-board");
  const squares = new Map<number, HTMLElement>();
  // An interactive board is an ARIA grid: rows of focusable squares.
  for (let row = 0; row < 8; row++) {
    const line = el("div", undefined, "chess-row");
    if (interactive) line.setAttribute("role", "row");
    for (let column = 0; column < 8; column++) {
      const rank = flip ? row : 7 - row;
      const file = flip ? 7 - column : column;
      const square = rank * 8 + file;
      const node = el("div", undefined, "chess-square");
      if (interactive) node.setAttribute("role", "gridcell");
      if ((row === 0 || row === 7) && (column === 0 || column === 7))
        node.dataset.corner = `${row ? "bottom" : "top"}-${column ? "right" : "left"}`;
      node.dataset.square = squareName(square);
      node.dataset.shade = (rank + file) % 2 ? "light" : "dark";
      squares.set(square, node);
      line.append(node);
    }
    element.append(line);
  }
  // Coordinates sit on their own layer; each square's name already carries them.
  const coordinates = el("div", undefined, "chess-coords");
  coordinates.setAttribute("aria-hidden", "true");
  for (let index = 0; index < 8; index++) {
    const rank = el("span", String(flip ? index + 1 : 8 - index), "chess-rank");
    rank.style.gridArea = `${index + 1} / 1`;
    const file = el("span", "abcdefgh"[flip ? 7 - index : index], "chess-file");
    file.style.gridArea = `8 / ${index + 1}`;
    coordinates.append(rank, file);
  }
  element.append(coordinates);
  function paint(position: Position, marks: Marks = {}) {
    if (marks.tone) element.dataset.tone = marks.tone;
    else delete element.dataset.tone;
    const check = inCheck(position)
      ? position.board.indexOf(position.turn === "w" ? "K" : "k")
      : -1;
    for (const [square, node] of squares) {
      const piece = position.board[square]!;
      let image = node.querySelector<HTMLImageElement>(".chess-piece");
      if (piece) {
        if (!image) {
          image = el("img", undefined, "chess-piece");
          image.decoding = "sync";
          image.alt = "";
          image.draggable = false;
          node.prepend(image);
        }
        const source = pieceImage(piece);
        if (image.getAttribute("src") !== source) image.src = source;
        image.style.removeProperty("translate");
        image.classList.remove("chess-is-dragging");
      } else image?.remove();
      const target = marks.targets?.find((move) => move.to === square);
      node.classList.toggle(
        "chess-is-last",
        !!marks.last &&
          (marks.last.from === square || marks.last.to === square),
      );
      node.classList.toggle(
        "chess-is-wrong",
        marks.tone === "wrong" && marks.last?.to === square,
      );
      node.classList.toggle("chess-is-selected", marks.selected === square);
      node.classList.toggle("chess-is-target", !!target && !target.captured);
      node.classList.toggle("chess-is-capture", !!target?.captured);
      node.classList.toggle("chess-is-check", square === check);
      node.classList.toggle(
        "chess-is-own",
        interactive && !!piece && colorOf(piece) === position.turn,
      );
      const name = piece
        ? `${squareName(square)}, ${colorOf(piece) === "w" ? "white" : "black"} ${PIECE_NAMES[typeOf(piece)]}`
        : squareName(square);
      if (interactive) {
        node.setAttribute("aria-label", target ? `${name}, legal move` : name);
        node.setAttribute("aria-selected", String(marks.selected === square));
      }
    }
  }
  function slide(move: Move) {
    if (!revealMotionAllowed()) return;
    const pairs: [number, number][] = [[move.from, move.to]];
    if (move.castle)
      pairs.push(
        move.castle === "k"
          ? [move.from + 3, move.from + 1]
          : [move.from - 4, move.from - 1],
      );
    for (const [from, to] of pairs) {
      const start = squares.get(from)!.getBoundingClientRect();
      const end = squares.get(to)!.getBoundingClientRect();
      squares
        .get(to)!
        .querySelector(".chess-piece")
        ?.animate(
          [
            {
              translate: `${start.left - end.left}px ${start.top - end.top}px`,
            },
            { translate: "0 0" },
          ],
          {
            duration: designDuration("--duration-connect"),
            easing: designValue("--ease-standard"),
          },
        );
    }
  }
  element.setAttribute("role", interactive ? "grid" : "img");
  return { element, squares, paint, slide };
}

/**
 * The live puzzle. Interaction moves through explicit states:
 *
 * | State     | Event                                   | Next      |
 * | --------- | --------------------------------------- | --------- |
 * | ready     | select own piece                        | ready (selected) |
 * | ready     | move with one legal form                | replying, or the result |
 * | ready     | pawn move with several promotions       | promoting |
 * | promoting | choose a piece                          | replying, or the result |
 * | promoting | cancel                                  | ready     |
 * | replying  | the opponent's reply lands              | ready     |
 * | any       | Rush timeout or Show answer             | the result |
 *
 * Input in `replying` is ignored. A reply timer belongs to one puzzle view;
 * redrawing the quiz invalidates it.
 */
type Interaction =
  | { kind: "ready"; selected: number | null }
  | { kind: "promoting"; from: number; to: number }
  | { kind: "replying" };
let view = 0;

function drawPuzzle() {
  const { s, puzzle, answer } = current();
  const thisView = ++view;
  const start = startPosition(puzzle);
  const flip = start.turn === "b";
  const board = createBoard(flip, true);
  board.element.setAttribute("aria-label", "Chessboard");
  let interaction: Interaction = { kind: "ready", selected: null };
  let frames = playedLine(puzzle, answer);
  let position = frames.at(-1)!.position;
  let legalPosition: Position | undefined;
  let availableMoves: Move[];
  const movesForPosition = () => {
    if (legalPosition !== position) {
      availableMoves = legalMoves(position);
      legalPosition = position;
    }
    return availableMoves;
  };
  let last = frames.at(-1)!.move ?? setupMove(puzzle);
  let focus = last?.to ?? 0;
  const heading = el(
    "h2",
    isRush ? `${sideName(start)} mates in one` : `${sideName(start)} to move`,
  );
  heading.id = "question-title";
  heading.tabIndex = -1;
  const status = el("p", "", "chess-status");
  status.id = "chess-status";
  status.setAttribute("role", "status");
  showGameProgress(
    isRush
      ? undefined
      : el("p", `${s.index + 1} of ${s.puzzles.length}`, "rot-counter"),
  );
  const picker = el("div", undefined, "chess-promotion");
  picker.hidden = true;
  picker.setAttribute("role", "group");
  picker.setAttribute("aria-label", "Promote to");
  const boardArea = el("div", undefined, "chess-board-area");
  boardArea.append(board.element, picker);
  const panel = el("div", undefined, "chess-panel");
  panel.append(status);
  if (!isRush) {
    const actions = el("div", undefined, "rot-actions chess-actions");
    actions.append(
      button(
        "Show answer",
        () => commit({ ...current().answer, revealed: true }),
        "secondary reveal-answer",
      ),
    );
    panel.append(actions);
  }
  const layout = el("div", undefined, "chess-play");
  layout.append(heading, boardArea, panel);
  quiz.append(layout);

  function paint() {
    const selected = interaction.kind === "ready" ? interaction.selected : null;
    board.paint(position, {
      last,
      selected: selected ?? undefined,
      targets:
        selected === null
          ? undefined
          : movesForPosition().filter((move) => move.from === selected),
    });
    for (const [square, node] of board.squares)
      node.tabIndex = square === focus ? 0 : -1;
  }
  paint();

  const own = (square: number) => {
    const piece = position.board[square];
    return !!piece && colorOf(piece) === position.turn;
  };
  function select(square: number | null) {
    if (interaction.kind !== "ready") return;
    interaction = { kind: "ready", selected: square };
    paint();
  }
  function attempt(from: number, to: number, dragged: boolean) {
    if (interaction.kind !== "ready") return false;
    const options = movesForPosition().filter(
      (move) => move.from === from && move.to === to,
    );
    if (!options.length) return false;
    if (options.length > 1) {
      interaction = { kind: "promoting", from, to };
      showPicker(options);
      return true;
    }
    move(options[0]!, dragged);
    return true;
  }
  function showPicker(options: Move[]) {
    const choices = el("div", undefined, "chess-promotion-choices");
    for (const option of options) {
      const piece =
        position.turn === "w"
          ? option.promotion!.toUpperCase()
          : option.promotion!;
      const choice = button(
        "",
        () => {
          picker.hidden = true;
          interaction = { kind: "ready", selected: null };
          move(option, false);
        },
        "chess-promotion-choice",
      );
      const image = el("img");
      image.src = pieceImage(piece);
      image.alt = "";
      const name = PIECE_NAMES[option.promotion!];
      choice.append(image, el("span", name[0]!.toUpperCase() + name.slice(1)));
      choices.append(choice);
    }
    picker.replaceChildren(
      choices,
      button("Cancel", cancelPromotion, "secondary chess-promotion-cancel"),
    );
    picker.hidden = false;
    picker.querySelector("button")?.focus();
  }
  function cancelPromotion() {
    picker.hidden = true;
    interaction = { kind: "ready", selected: null };
    paint();
    board.squares.get(focus)?.focus();
  }
  picker.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelPromotion();
    }
  });
  function move(chosen: Move, dragged: boolean) {
    const next = {
      ...current().answer,
      moves: [...current().answer.moves, toUci(chosen)],
    };
    const outcome = chessOutcome(puzzle, next);
    if (outcome === undefined) return;
    if (outcome !== "playing") {
      commit(next, dragged ? undefined : chosen);
      return;
    }
    // A correct move with more to find: the opponent replies after a beat.
    store(next);
    position = play(position, chosen);
    last = chosen;
    focus = chosen.to;
    interaction = { kind: "replying" };
    paint();
    if (!dragged) board.slide(chosen);
    status.textContent = "Correct. Find the next move.";
    const reply = findMove(
      position,
      puzzle.solution[next.moves.length * 2 - 1]!,
    )!;
    const land = () => {
      if (view !== thisView) return;
      position = play(position, reply);
      last = reply;
      interaction = { kind: "ready", selected: null };
      paint();
      board.slide(reply);
    };
    if (revealMotionAllowed())
      setTimeout(land, designDuration("--duration-reveal"));
    else land();
  }

  // Taps and keyboard activation share the click path; drags use pointers.
  let drag:
    | {
        from: number;
        x: number;
        y: number;
        moved: boolean;
        pointer: number;
      }
    | undefined;
  let suppressClick = false;
  let selectedOnPress = false;
  const squareAt = (x: number, y: number) => {
    const node = document
      .elementFromPoint(x, y)
      ?.closest<HTMLElement>(".chess-square");
    if (!node || !board.element.contains(node)) return null;
    return [...board.squares].find(([, value]) => value === node)?.[0] ?? null;
  };
  board.element.addEventListener("pointerdown", (event) => {
    selectedOnPress = false;
    const square = squareAt(event.clientX, event.clientY);
    if (square === null || interaction.kind !== "ready" || !own(square)) return;
    selectedOnPress = interaction.selected !== square;
    if (selectedOnPress) select(square);
    drag = {
      from: square,
      x: event.clientX,
      y: event.clientY,
      moved: false,
      pointer: event.pointerId,
    };
  });
  board.element.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const dx = event.clientX - drag.x,
      dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    // Capture only once a drag starts, so a tap still clicks its own square.
    if (!drag.moved) board.element.setPointerCapture(event.pointerId);
    drag.moved = true;
    const image = board.squares
      .get(drag.from)
      ?.querySelector<HTMLImageElement>(".chess-piece");
    if (image) {
      image.classList.add("chess-is-dragging");
      image.style.translate = `${dx}px ${dy}px`;
    }
  });
  const endDrag = (event: PointerEvent, cancelled: boolean) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const { from, moved } = drag;
    drag = undefined;
    if (board.element.hasPointerCapture(event.pointerId))
      board.element.releasePointerCapture(event.pointerId);
    if (!moved) return;
    suppressClick = !cancelled;
    const to = cancelled ? null : squareAt(event.clientX, event.clientY);
    if (to !== null && to !== from && attempt(from, to, true)) return;
    paint();
  };
  board.element.addEventListener("pointerup", (event) => endDrag(event, false));
  board.element.addEventListener("pointercancel", (event) =>
    endDrag(event, true),
  );
  board.element.addEventListener("click", (event) => {
    // A finished drag already moved or snapped back its piece.
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    const node = (event.target as Element).closest<HTMLElement>(
      ".chess-square",
    );
    if (!node) return;
    activate([...board.squares].find(([, value]) => value === node)![0]);
  });
  function activate(square: number) {
    focus = square;
    if (interaction.kind !== "ready") return;
    if (selectedOnPress) {
      selectedOnPress = false;
      paint();
      return;
    }
    const selected = interaction.selected;
    if (
      selected !== null &&
      selected !== square &&
      attempt(selected, square, false)
    )
      return;
    select(own(square) && selected !== square ? square : null);
  }
  board.element.addEventListener("keydown", (event) => {
    const steps: Record<string, [number, number]> = {
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    };
    const delta = steps[event.key];
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      selectedOnPress = false;
      activate(focus);
      return;
    }
    if (!delta) {
      if (event.key === "Escape" && interaction.kind === "ready") select(null);
      return;
    }
    event.preventDefault();
    const sign = flip ? -1 : 1;
    const file = fileOf(focus) + delta[0] * sign,
      rank = rankOf(focus) + delta[1] * sign;
    if (file < 0 || file > 7 || rank < 0 || rank > 7) return;
    focus = rank * 8 + file;
    paint();
    board.squares.get(focus)?.focus();
  });
}

function store(answer: ChessAnswer) {
  const { s } = current();
  s.answers[s.index] = answer;
  save();
}
/** Records a finished puzzle and shows its result. */
function commit(answer: ChessAnswer, played?: Move) {
  if (resetDay() && mode === "daily") {
    draw();
    return;
  }
  const { puzzle, answer: before } = current();
  if (finished(puzzle, before)) return;
  const outcome = chessOutcome(puzzle, answer);
  if (outcome === undefined || outcome === "playing") return;
  quiz.style.minHeight = `${Math.ceil(quiz.getBoundingClientRect().height)}px`;
  store(answer);
  draw(played);
  quiz
    .querySelector<HTMLElement>("#chess-feedback")
    ?.focus({ preventScroll: true });
  if (revealMotionAllowed()) playRoundVerdict(quiz, 0);
  if (isRush && outcome !== "revealed")
    reportRush("answered", outcome === "solved");
}

function verdictText(outcome: ChessOutcome) {
  if (isRush) return rushFeedback(outcome === "solved");
  return outcome === "solved"
    ? "Solved"
    : outcome === "failed"
      ? "Missed"
      : "Answer revealed";
}
function toneOf(outcome: ChessOutcome): RoundTone {
  return outcome === "solved" ? "hit" : outcome === "failed" ? "miss" : "plain";
}
function source(puzzle: ChessPuzzle) {
  const details = el("details", undefined, "visual-source");
  details.append(el("summary", "Source"));
  const link = el("a", `Lichess puzzle ${puzzle.id} · CC0`);
  link.href = `https://lichess.org/training/${puzzle.id}`;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  details.append(link);
  return details;
}
/** The solution line, plus the player's own moves when they differ. */
function explanation(puzzle: ChessPuzzle, answer: ChessAnswer) {
  const start = startPosition(puzzle);
  const solution = line(start, puzzle.solution);
  const list = el("dl", undefined, "chess-lines");
  const add = (label: string, text: string) => {
    const row = el("div");
    row.append(el("dt", label), el("dd", text));
    list.append(row);
  };
  add("Solution", notation(solution));
  const played = playedLine(puzzle, answer);
  const own = notation(played);
  if (answer.moves.length && !notation(solution).startsWith(own))
    add("You played", own);
  return list;
}

/** Plays the result: the player's last move, then the full solution. */
function drawFinished(played?: Move) {
  const { s, puzzle, answer } = current();
  const thisView = ++view;
  const outcome = outcomeOf(puzzle, answer);
  const start = startPosition(puzzle);
  const board = createBoard(start.turn === "b", false);
  const solution = line(start, puzzle.solution);
  const mine = playedLine(puzzle, answer);
  board.element.setAttribute(
    "aria-label",
    outcome === "failed" ? "Your move, then the solution" : "Solution",
  );
  const heading = el(
    "h2",
    isRush ? `${sideName(start)} mates in one` : `${sideName(start)} to move`,
  );
  heading.id = "question-title";
  heading.tabIndex = -1;
  showGameProgress(
    isRush
      ? undefined
      : el("p", `${s.index + 1} of ${s.puzzles.length}`, "rot-counter"),
  );
  const panel = el("div", undefined, "chess-panel");
  panel.append(
    roundVerdict(
      verdictText(outcome),
      isRush ? "" : `Rated ${puzzle.rating}`,
      toneOf(outcome),
      "chess-feedback",
    ),
    explanation(puzzle, answer),
  );
  if (!isRush) {
    const actions = el("div", undefined, "rot-actions chess-actions");
    actions.append(
      button("Replay", () => playback(true), "secondary chess-replay"),
    );
    panel.append(actions);
  }
  panel.append(source(puzzle));
  if (!isRush)
    panel.append(
      button(
        s.index === s.puzzles.length - 1 ? "See results" : "Next",
        () => {
          if (s.puzzles[s.index] !== puzzle) return;
          s.index++;
          save();
          focusNext = true;
          turnQuestion(draw);
        },
        "primary visual-next chess-next",
      ),
    );
  const area = el("div", undefined, "chess-board-area");
  area.append(board.element);
  const layout = el("div", undefined, "chess-play");
  layout.append(heading, area, panel);
  quiz.append(layout);

  const final = (frames: Frame[]) => frames.at(-1)!;
  const solved = outcome === "solved";
  // Solved: the board stays on the player's own winning line.
  const ending = solved ? mine : solution;
  board.paint(final(ending).position, {
    last: final(ending).move,
    tone: solved ? "solved" : undefined,
  });
  function playback(fromStart: boolean) {
    const steps: { frame: Frame; tone?: "wrong"; slide: boolean }[] = [];
    if (!fromStart && outcome === "failed")
      steps.push({ frame: final(mine), tone: "wrong", slide: false });
    steps.push({
      frame: { position: start, move: setupMove(puzzle) },
      slide: false,
    });
    for (const frame of ending.slice(1)) steps.push({ frame, slide: true });
    const token = ++view;
    const show = (index: number) => {
      const step = steps[index];
      if (view !== token || !step) return;
      board.paint(step.frame.position, {
        last: step.frame.move,
        tone: step.tone,
      });
      if (step.slide && step.frame.move) board.slide(step.frame.move);
      setTimeout(() => show(index + 1), REVIEW_STEP_MS);
    };
    show(0);
  }
  if (revealMotionAllowed()) {
    if (played && outcome !== "revealed") {
      board.paint(final(mine).position, {
        last: played,
        tone: outcome === "failed" ? "wrong" : undefined,
      });
      board.slide(played);
    }
    // Solved lines stay put; a miss or a revealed answer plays the solution.
    if (!solved && view === thisView) playback(false);
  } else if (outcome === "failed") {
    board.paint(final(solution).position, { last: final(solution).move });
  }
}

function drawResults() {
  showGameProgress();
  const s = sessions[mode];
  const score = gradeChess(s.puzzles, s.answers as unknown as JsonValue[]) ?? 0;
  const total = `${score} out of ${s.puzzles.length}`;
  const title = el("h2", total);
  title.id = "question-title";
  title.tabIndex = -1;
  quiz.append(title);
  const reviewTitle = el("h3", "Review answers");
  const review = el("ol", undefined, "visual-recap chess-recap");
  for (const [i, puzzle] of s.puzzles.entries()) {
    const answer = s.answers[i]!;
    const outcome = outcomeOf(puzzle, answer);
    const li = el("li"),
      details = el("details"),
      summary = el("summary");
    summary.append(
      el("span", `Puzzle ${i + 1} · rated ${puzzle.rating}`),
      el(
        "span",
        outcome === "solved"
          ? "Solved"
          : outcome === "failed"
            ? "Missed"
            : "Answer shown",
      ),
    );
    const content = el("div", undefined, "visual-reveal chess-review");
    const start = startPosition(puzzle);
    const board = createBoard(start.turn === "b", false);
    board.element.setAttribute(
      "aria-label",
      `Starting position, ${sideName(start)} to move`,
    );
    board.paint(start, { last: setupMove(puzzle) });
    content.append(board.element, explanation(puzzle, answer), source(puzzle));
    details.append(summary, content);
    li.append(details);
    review.append(li);
  }
  quiz.append(reviewTitle, review);
  if (mode === "daily") {
    const rank = el("div", undefined, "daily-rank");
    void showRank(
      rank,
      {
        game,
        day,
        puzzle: chessPuzzleId(s.puzzles),
        answers: s.answers.map((a) => ({
          moves: [...a.moves],
          revealed: a.revealed,
        })),
      },
      score,
    );
    quiz.append(rank);
  }
  if (!inFeed) {
    const actions = el("div", undefined, "rot-actions");
    const status = el("div");
    status.setAttribute("role", "status");
    const marks = s.puzzles
      .map((puzzle, i) =>
        outcomeOf(puzzle, s.answers[i]!) === "solved" ? "🟩" : "⬛",
      )
      .join("");
    if (mode === "daily")
      actions.append(
        button(
          "Copy results",
          () =>
            void copyResults(
              `${gameName(game)} ${day}\n${total}\n${marks}\n${SHARE_ORIGIN}/${game}/`,
              status,
            ),
        ),
      );
    actions.append(
      button(
        mode === "daily" ? "Play practice" : "New set",
        () => {
          if (mode === "practice") {
            sessions.practice = mount(practiceSeed(), undefined, difficulty);
            save();
            focusNext = true;
            draw();
          } else selectMode("practice");
        },
        "primary",
      ),
    );
    quiz.insertBefore(actions, reviewTitle);
    quiz.insertBefore(status, reviewTitle);
  }
  reportDaily("complete", total, day, storageKey(`daily:${day}`), dailySaved);
}

let rendered: ChessPuzzle | undefined;
function draw(played?: Move) {
  view++;
  const s = sessions[mode];
  const puzzle = s.puzzles[s.index];
  if (puzzle !== rendered) quiz.style.removeProperty("min-height");
  rendered = puzzle;
  settings?.sync(difficulty, mode === "practice");
  controls.forEach((control) =>
    control.setAttribute("aria-pressed", String(control.id === mode)),
  );
  quiz.replaceChildren();
  if (s.index >= s.puzzles.length) drawResults();
  else {
    if (finished(puzzle!, s.answers[s.index]!)) drawFinished(played);
    else drawPuzzle();
    reportDaily(
      "playing",
      undefined,
      day,
      storageKey(`daily:${day}`),
      dailySaved && s.puzzles.some((p, i) => !finished(p, s.answers[i]!)),
    );
  }
  if (focusNext) {
    quiz.querySelector<HTMLElement>("#question-title")?.focus();
    focusNext = false;
  }
}

// Every piece, including promotion choices, is ready before it is needed.
const pieces = Promise.all(
  [..."KQRBNPkqrbnp"].map((piece) => {
    const image = new Image();
    image.src = pieceImage(piece);
    return image.decode().catch(() => undefined);
  }),
);
async function start() {
  data = await loadDataset<ChessData>(`/games/data/${game}.json`, "chess");
  if (isRush) {
    rushPuzzles = await loadRushPuzzle<ChessPuzzle[]>(
      game,
      rushSeed(game),
      rushRound!,
    );
    const saved = readRushDraft<{ seed: string; answers: ChessAnswer[] }>();
    mode = "daily";
    sessions.daily = mount(rushSeed(game), saved as JsonValue | null);
    if (sessions.daily.index !== 0) sessions.daily = mount(rushSeed(game));
    saveRushDraft(() => ({
      seed: sessions.daily.seed,
      answers: sessions.daily.answers,
    }));
    onRushTimeout(() => {
      const { puzzle, answer } = current();
      if (!finished(puzzle, answer)) commit({ ...answer, revealed: true });
      else draw();
    });
    draw();
    // The clock starts once every piece has decoded.
    await pieces;
    reportRush("ready");
    return;
  }
  await waitForFeedActivation();
  day = dailyDate();
  loadPractice = () => {
    const saved = read(practiceSlot(difficulty));
    const seed =
      saved &&
      typeof saved === "object" &&
      "seed" in saved &&
      typeof saved.seed === "string" &&
      saved.seed.startsWith("practice:") &&
      saved.seed.length < 100
        ? saved.seed
        : practiceSeed();
    return mount(seed, saved, difficulty);
  };
  sessions.daily = mount(day, read(`daily:${day}`));
  if (mode === "practice") sessions.practice = loadPractice();
  if (!inFeed) {
    const range = (level: PracticeDifficulty) =>
      `Puzzles rated ${PRACTICE_RANGES[level][0]} to ${PRACTICE_RANGES[level][1]}.`;
    settings = practiceSettings(
      { easy: range("easy"), standard: range("standard"), hard: range("hard") },
      (next) => {
        if (next === difficulty) return;
        save();
        difficulty = next;
        write("difficulty", difficulty);
        sessions.practice = loadPractice();
        save();
        draw();
      },
    );
    quiz.before(settings.element);
  }
  for (const control of controls)
    control.onclick = () =>
      selectMode(control.id === "practice" ? "practice" : "daily");
  watchDay(() => {
    if (resetDay() && mode === "daily") draw();
  });
  draw();
}
void start().catch(() => showStartupFailure(quiz));
