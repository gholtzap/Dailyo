import { loadDataset, loadRushPuzzle } from "../data.js";
import { priceControl } from "./price-control.js";
import { turnQuestion } from "./question-turn.js";
import {
  money,
  NEAR_PRICE_ERROR,
  playPriceReveal,
  priceDistance,
  priceRuler,
} from "./price-ruler.js";
import { playRoundVerdict, roundVerdict } from "./round-verdict.js";
import { photoAnswerTag, playPhotoReveal } from "./photo-reveal.js";
import { cardsInPlace, orderReveal, playOrderReveal } from "./order-reveal.js";
import type { RoundTone } from "./round-verdict.js";
import { RUSH_PRICE_TOLERANCE } from "./game-rules.js";
import { gameName } from "../game-names.js";
import type { JsonValue, Mode } from "../types.js";
import { showGameProgress } from "./help.js";
import { button, element as el, required } from "../dom.js";
import { readJson, writeJson } from "../storage.js";
import { copyResults, SHARE_ORIGIN } from "../share.js";
import { watchDay } from "../daily/day-change.js";
import { practiceSeed, showStartupFailure } from "./game-shell.js";
import {
  dailyDate,
  inFeed,
  reportDaily,
  waitForFeedActivation,
  rushRound,
  reportRush,
  onRushTimeout,
  rushSeed,
  startPractice,
  readRushDraft,
  saveRushDraft,
  rushFeedback,
} from "../daily/bridge.js";
import { showRank } from "../daily/rank.js";
import {
  parseDifficulty,
  practiceSettings,
  practiceSlot,
} from "./difficulty.js";
import type { PracticeDifficulty } from "./difficulty.js";
import {
  isVisualGame,
  visualSet,
  visualPuzzle,
  emptyAnswer,
  validAnswer,
  answered,
  answerPoints,
  MAX_PRICE_CENTS,
  gradeVisual,
  priceError,
  rushCorrect,
  photoScale,
  photoPoints,
} from "./visual-puzzles.js";
import type {
  VisualGame,
  VisualItem,
  VisualQuestion,
  VisualAnswer,
} from "./visual-puzzles.js";

const gameId = document.body.dataset.game ?? "";
if (!isVisualGame(gameId)) throw new Error("Unknown game");
const game: VisualGame = gameId;
const quiz = required("#quiz");
const controls = [
  ...document.querySelectorAll<HTMLButtonElement>(".modes button"),
];
const photoGame = game !== "orderrot" && game !== "pricerot";
// Photo games whose result keeps the guesses on screen and stamps the answer on.
const photoResult = (
  ["skyrot", "skylinerot", "zoomrot"] as VisualGame[]
).includes(game);
const isRush = rushRound !== null;
const storageKey = (slot: string) => `dailyo:${game}:v1:${slot}`;
const read = (slot: string) => readJson<JsonValue>(storageKey(slot));
const write = (
  slot: string,
  value: { seed: string; answers: VisualAnswer[] } | Mode | PracticeDifficulty,
) => writeJson(storageKey(slot), value);
interface Session {
  seed: string;
  questions: VisualQuestion[];
  answers: VisualAnswer[];
  index: number;
}
let rows: VisualItem[] = [];
let rushQuestions: VisualQuestion[] | undefined;
let day = dailyDate();
let dailySaved = true;
let mode: "daily" | "practice" =
  startPractice || (!inFeed && read("mode") === "practice")
    ? "practice"
    : "daily";
const sessions = {} as Record<"daily" | "practice", Session>;
let loadPractice: () => Session;
let draft: string[] = [];
let priceDraft: number | undefined;
let imageFailed = false;
let focusNext = false;
let renderedQuestion: VisualQuestion | undefined;
let difficulty = parseDifficulty(read("difficulty"));
let settings: ReturnType<typeof practiceSettings> | undefined;
function mount(
  seed: string,
  saved?: JsonValue,
  level: PracticeDifficulty = "standard",
): Session {
  const questions =
    rushQuestions ?? visualSet(game, rows, seed, isRush, rushRound ?? 0, level);
  const session: Session = {
    seed,
    questions,
    answers: questions.map(emptyAnswer),
    index: 0,
  };
  if (saved && typeof saved === "object") {
    const candidate = saved as Partial<Session>;
    if (
      candidate.seed === seed &&
      Array.isArray(candidate.answers) &&
      candidate.answers.length === questions.length &&
      candidate.answers.every((a, i) => validAnswer(game, questions[i]!, a))
    ) {
      const answers = candidate.answers;
      let first = answers.findIndex(
        (a, i) => !answered(game, questions[i]!, a),
      );
      if (first < 0) first = questions.length;
      // Saved progress must be a consecutive prefix followed by at most one partial answer.
      if (
        answers
          .slice(first + 1)
          .every((a) => JSON.stringify(a) === JSON.stringify(emptyAnswer()))
      ) {
        session.answers = answers;
        session.index = first;
      }
    }
  }
  return session;
}
function save() {
  if (!isRush) {
    const saved = write(
      mode === "daily" ? `daily:${day}` : practiceSlot(difficulty),
      {
        seed: sessions[mode].seed,
        answers: sessions[mode].answers,
      },
    );
    if (mode === "daily") dailySaved = saved;
  }
}
// A new question or set starts without the previous guess in progress.
function clearDraft() {
  draft = [];
  priceDraft = undefined;
  imageFailed = false;
}
function resetDay() {
  if (isRush || dailyDate() === day) return false;
  day = dailyDate();
  sessions.daily = mount(day, read(`daily:${day}`));
  clearDraft();
  return true;
}
function selectMode(next: "daily" | "practice") {
  if (next === "practice") sessions.practice ??= loadPractice();
  mode = next;
  resetDay();
  write("mode", mode);
  clearDraft();
  draw();
}
function current() {
  const s = sessions[mode];
  return { s, q: s.questions[s.index]!, a: s.answers[s.index]! };
}
function commit(answer: VisualAnswer) {
  if (resetDay() && mode === "daily") {
    draw();
    return;
  }
  const { s, q, a } = current();
  if (!q || answered(game, q, a) || !validAnswer(game, q, answer)) return;
  // Keep this question's footprint when feedback replaces its answer controls.
  // Releasing it belongs to the next question or a mode/difficulty change.
  quiz.style.minHeight = `${Math.ceil(quiz.getBoundingClientRect().height)}px`;
  s.answers[s.index] = answer;
  save();
  // The view the player last saw, so the reveal can pull back from it.
  const lens =
    quiz.querySelector<HTMLImageElement>(".visual-viewport img")?.style
      .transform ?? "";
  draw();
  quiz
    .querySelector<HTMLElement>("#visual-feedback")
    ?.focus({ preventScroll: true });
  if (game === "pricerot") playPriceReveal(quiz);
  if (photoResult && answered(game, q, answer)) playPhotoReveal(quiz, lens);
  if (game === "orderrot") {
    const landed = playOrderReveal(quiz);
    if (landed !== undefined) playRoundVerdict(quiz, landed);
  }
  if (answered(game, q, answer) && isRush)
    reportRush("answered", rushCorrect(game, q, answer));
}
function source(item: VisualItem) {
  if (game === "pricerot") {
    const details = el("details", undefined, "visual-source");
    const link = el("a", item.retailer);
    link.href = item.source;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    const date = el("time", item.captured);
    date.dateTime = item.captured!;
    date.title = "Price recorded";
    details.append(el("summary", "Source"), link, el("span", " · "), date);
    if (item.imageSource?.startsWith("https://")) {
      const photo = el("a", "Product photo");
      photo.href = item.imageSourcePage ?? item.imageSource;
      photo.target = "_blank";
      photo.rel = "noopener noreferrer";
      details.append(el("br"), photo);
      if (item.imageSourcePage && item.credit)
        details.append(el("p", item.credit.replace(/^Price: [^;]+; /, "")));
    }
    return details;
  }
  const details = el("details", undefined, "visual-source");
  details.append(el("summary", "Source"));
  const link = el(
    "a",
    item.credit
      ? `${item.credit} · ${item.license ?? "Source"}`
      : new URL(item.source).hostname.replace(/^www\./, ""),
  );
  link.href = item.source;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  details.append(link);
  if (item.imageSource?.startsWith("https://")) {
    const photo = el("a", "Product photo");
    photo.href = item.imageSourcePage ?? item.imageSource;
    photo.target = "_blank";
    photo.rel = "noopener noreferrer";
    details.append(el("span", " · "), photo);
  }
  if (item.licenseUrl?.startsWith("https://")) {
    const license = el("a", "License terms");
    license.href = item.licenseUrl;
    license.target = "_blank";
    license.rel = "noopener noreferrer";
    details.append(el("span", " · "), license);
  }
  return details;
}
function media(q: VisualQuestion, a: VisualAnswer, complete: boolean) {
  const figure = el("figure", undefined, "visual-figure");
  const viewport = el("div", undefined, "visual-viewport");
  const image = el("img");
  image.src = q.item.image!;
  // Alt text describes the task without disclosing the answer before submission.
  image.alt = complete
    ? q.item.name
    : game === "skyrot"
      ? "Overhead photograph of the mystery city"
      : game === "skylinerot"
        ? "Skyline photograph of the mystery city"
        : game === "pricerot"
          ? q.item.name
          : "Cropped photograph of the mystery object";
  image.draggable = false;
  const levelDifficulty =
    mode === "practice" && !isRush ? difficulty : "standard";
  const focus =
    levelDifficulty === "hard"
      ? (q.item.detailFocus ?? q.item.focus)
      : q.item.focus;
  if (focus) image.style.transformOrigin = `${focus[0]}% ${focus[1]}%`;
  const level = complete ? 2 : a.hint;
  if (photoGame) {
    viewport.dataset.zoom = String(level);
    image.style.transform = `scale(${photoScale(game, levelDifficulty, level)})`;
  }
  viewport.dataset.kind = game;
  image.onerror = () => {
    imageFailed = true;
    if (game === "pricerot") {
      quiz.replaceChildren(
        el("p", "The product image could not load."),
        button("Reload puzzle", () => location.reload()),
      );
      if (isRush) reportRush("error");
      else reportDaily("error");
      return;
    }
    viewport.replaceChildren(el("div", undefined, "visual-image-error"));
    viewport.firstElementChild!.append(
      el("p", "The image could not load."),
      button("Reload puzzle", () => location.reload()),
    );
    for (const node of quiz.querySelectorAll<HTMLButtonElement>(
      ".visual-choice, .visual-hint",
    ))
      node.disabled = true;
    if (isRush) reportRush("error");
    else reportDaily("error");
  };
  viewport.append(image);
  figure.append(viewport);
  if (complete && photoResult) viewport.append(photoAnswerTag(q.item.name));
  else if (complete && photoGame) figure.append(el("figcaption", q.item.name));
  else if (
    photoGame &&
    !isRush &&
    (game !== "skylinerot" || levelDifficulty === "hard")
  )
    figure.append(
      el(
        "figcaption",
        `View ${a.hint + 1} of 3 · ${photoPoints(Math.max(a.hint, a.guesses.length))} points available`,
      ),
    );
  return figure;
}
function formatOrderValue(value: number, unit?: string) {
  const precision =
    value !== 0 && Math.abs(value) < 0.001
      ? { maximumSignificantDigits: 3 }
      : { maximumFractionDigits: 3 };
  const number = value.toLocaleString("en-US", {
    ...precision,
    useGrouping: unit !== "CE" && unit !== "year",
  });
  return !unit || unit === "year" ? number : `${number} ${unit}`;
}
function reveal(q: VisualQuestion, a: VisualAnswer, review = false) {
  const content = el("div", undefined, "visual-reveal");
  const points = answerPoints(game, q, a);
  if (game === "pricerot") return priceReveal(content, q, a, points, review);
  if (game === "orderrot") return orderResult(content, q, a, points, review);
  if (photoResult && !review) return photoReveal(content, q, a, points);
  if (!review) {
    const feedback = el(
      "h3",
      isRush
        ? rushFeedback(rushCorrect(game, q, a))
        : a.skipped
          ? "Answer revealed"
          : `${points} / 100 points`,
    );
    feedback.id = "visual-feedback";
    feedback.tabIndex = -1;
    const status = el("div");
    status.setAttribute("role", "status");
    status.append(feedback);
    content.append(status);
  }
  if (review) {
    const image = el("img", undefined, "review-photo");
    image.src = q.item.image!;
    image.alt = q.item.name;
    image.loading = "lazy";
    image.onerror = () =>
      image.replaceWith(el("p", "The photograph could not load."));
    const guesses = a.guesses
      .map((id) => q.options.find((option) => option.id === id)?.name)
      .filter(Boolean);
    content.append(image);
    if (guesses.length)
      content.append(
        el(
          "p",
          `Your ${guesses.length === 1 ? "guess" : "guesses"}: ${guesses.join(", ")}`,
        ),
      );
  }
  if (q.item.explanation) content.append(el("p", q.item.explanation));
  content.append(source(q.item));
  return content;
}
// The verdict and distance are the result; the ruler shows the same thing.
function priceReveal(
  content: HTMLElement,
  q: VisualQuestion,
  a: VisualAnswer,
  points: number,
  review: boolean,
) {
  const actual = q.item.cents!,
    guess = a.price;
  const error = guess === null ? 0 : priceError(guess, actual);
  const correct = rushCorrect(game, q, a);
  const tone: RoundTone =
    guess === null
      ? "plain"
      : isRush
        ? correct
          ? "hit"
          : "miss"
        : points >= 65
          ? "hit"
          : points > 0
            ? "near"
            : "miss";
  if (!review) {
    let verdict = isRush
      ? rushFeedback(correct)
      : a.skipped
        ? "Answer revealed"
        : `${points} / 100 points`;
    if (isRush && guess !== null) {
      const high = guess > actual;
      if (verdict === "Missed")
        verdict =
          error <= NEAR_PRICE_ERROR
            ? `Just ${high ? "over" : "under"}`
            : `Too ${high ? "high" : "low"}`;
      else if (verdict === "Correct" && guess === actual) verdict = "Exact";
    }
    content.append(
      roundVerdict(
        verdict,
        guess !== null && guess !== actual ? priceDistance(actual, guess) : "",
        tone,
      ),
    );
  }
  const comparison = el("dl", undefined, "price-comparison screen-reader-only");
  const real = el("div");
  real.append(el("dt", "Price"), el("dd", money(actual), "price-actual"));
  comparison.append(real);
  if (guess !== null) {
    const mine = el("div");
    mine.append(
      el("dt", "Your guess"),
      el("dd", money(guess)),
      el(
        "dd",
        guess === actual
          ? "Exact"
          : `${Math.round(error * 100)}% ${guess < actual ? "low" : "high"}`,
        "price-error",
      ),
    );
    comparison.append(mine);
  }
  content.append(
    comparison,
    priceRuler({
      actual,
      guess,
      tolerance: isRush ? RUSH_PRICE_TOLERANCE : undefined,
      tone,
    }),
    source(q.item),
  );
  return content;
}
// Photo games: the guesses stay on the tiles, and the answer is on the photo.
function photoReveal(
  content: HTMLElement,
  q: VisualQuestion,
  a: VisualAnswer,
  points: number,
) {
  const correct = rushCorrect(game, q, a);
  const found = a.guesses.indexOf(q.item.id);
  const tone: RoundTone = isRush
    ? correct
      ? "hit"
      : a.guesses.length
        ? "miss"
        : "plain"
    : a.skipped && !a.guesses.length
      ? "plain"
      : points >= 65
        ? "hit"
        : points > 0
          ? "near"
          : "miss";
  content.append(
    roundVerdict(
      isRush
        ? rushFeedback(correct)
        : a.skipped
          ? "Answer revealed"
          : `${points} / 100 points`,
      found >= 0 ? `${["First", "Second", "Third"][found]} guess` : "",
      tone,
    ),
  );
  const choices = el("div", undefined, "choices visual-choices");
  for (const option of q.options) {
    const node = button(option.name, () => {}, "choice visual-choice");
    node.disabled = true;
    const answer = option.id === q.item.id,
      picked = a.guesses.includes(option.id);
    // A shown answer with no guess is not a win, so it never celebrates.
    const state = answer
      ? a.guesses.length
        ? "correct"
        : "is-answer"
      : picked
        ? "wrong"
        : "";
    if (state) {
      node.classList.add(state);
      const mark = el("span", answer ? "✓" : "×", "choice-mark");
      mark.setAttribute("aria-hidden", "true");
      if (state !== "is-answer") node.append(mark);
    }
    choices.append(node);
  }
  content.append(choices);
  if (q.item.explanation) content.append(el("p", q.item.explanation));
  content.append(source(q.item));
  return content;
}
// Ordering: the cards themselves, now in the right order, are the answer.
function orderResult(
  content: HTMLElement,
  q: VisualQuestion,
  a: VisualAnswer,
  points: number,
  review: boolean,
) {
  const correct = rushCorrect(game, q, a);
  const submitted = a.order.length > 0 && !a.skipped;
  if (!review)
    content.append(
      roundVerdict(
        isRush
          ? rushFeedback(correct)
          : a.skipped
            ? "Answer revealed"
            : `${points} / 100 points`,
        submitted
          ? `${cardsInPlace(q.tiles, a.order)} of ${q.tiles.length} in place`
          : "",
        !submitted ? "plain" : (isRush ? correct : points > 0) ? "hit" : "miss",
      ),
    );
  content.append(
    orderReveal(q.tiles, submitted ? a.order : [], (item) => {
      const numeric = item.name.match(/^([\d.,]+)\s+(.+)$/);
      const sameValue =
        numeric &&
        Number(numeric[1]!.replaceAll(",", "")) === item.value &&
        numeric[2] === q.item.unit;
      return sameValue
        ? ""
        : formatOrderValue(item.value, q.item.unit);
    }),
  );
  if (q.item.explanation) content.append(el("p", q.item.explanation));
  content.append(source(q.item));
  return content;
}
function drawQuestion() {
  const { s, q, a } = current(),
    complete = answered(game, q, a);
  const heading = el(
    "h2",
    game === "pricerot" || game === "orderrot"
      ? q.item.name
      : game === "zoomrot"
        ? "What is this object?"
        : "Which city is this?",
  );
  heading.id = "question-title";
  heading.tabIndex = -1;
  showGameProgress(
    isRush
      ? undefined
      : el("p", `${s.index + 1} of ${s.questions.length}`, "rot-counter"),
  );
  if (photoGame) {
    const prompt = media(q, a, complete);
    prompt.id = "question-title";
    prompt.tabIndex = -1;
    prompt.setAttribute("role", "group");
    prompt.setAttribute("aria-label", heading.textContent!);
    quiz.append(prompt);
  } else if (game === "pricerot") {
    const product = el("section", undefined, "price-product");
    const description = el("div", undefined, "price-description");
    description.append(
      heading,
      el("p", q.item.retailer, "price-retailer"),
      el("p", q.item.size, "price-size"),
    );
    product.append(description);
    if (q.item.image) product.append(media(q, a, complete));
    quiz.append(product);
  } else {
    quiz.append(heading);
    if (q.item.image) quiz.append(media(q, a, complete));
  }
  if (complete) {
    quiz.append(reveal(q, a));
    if (!isRush)
      quiz.append(
        button(
          s.index === s.questions.length - 1 ? "See results" : "Next",
          () => {
            if (s.questions[s.index] !== q) return;
            s.index++;
            clearDraft();
            save();
            focusNext = true;
            turnQuestion(draw);
          },
          "primary visual-next",
        ),
      );
    return;
  }
  if (photoGame) {
    const choices = el("div", undefined, "choices visual-choices");
    for (const option of q.options) {
      const tried = a.guesses.includes(option.id);
      const node = button(
        option.name,
        () => {
          const guesses = [...a.guesses, option.id];
          commit({
            ...a,
            guesses,
            hint: Math.min(
              2,
              Math.max(
                a.hint,
                guesses.length - Number(option.id === q.item.id),
              ),
            ),
            skipped: isRush && option.id !== q.item.id,
          });
        },
        `choice visual-choice${tried ? " wrong" : ""}`,
      );
      node.disabled = tried || imageFailed;
      choices.append(node);
    }
    const remaining = 3 - a.guesses.length;
    const feedback = el(
      "p",
      a.guesses.length
        ? `${remaining} ${remaining === 1 ? "guess" : "guesses"} left.`
        : a.hint
          ? "3 guesses left."
          : "",
      "rot-feedback visual-attempt-feedback",
    );
    feedback.id = "visual-feedback";
    feedback.tabIndex = -1;
    feedback.setAttribute("role", "status");
    quiz.append(feedback, choices);
    if (
      !isRush &&
      (game !== "skylinerot" ||
        (mode === "practice" && difficulty === "hard")) &&
      a.hint < 2
    ) {
      const hint = button(
        "Reveal a wider view",
        () => commit({ ...a, hint: a.hint + 1 }),
        "secondary visual-hint",
      );
      const cost = el(
        "span",
        `${photoPoints(a.hint)} → ${photoPoints(a.hint + 1)} points`,
        "visual-hint-cost",
      );
      hint.append(cost);
      quiz.append(hint);
    }
  } else if (game === "pricerot") {
    quiz.append(
      priceControl(
        (price) => commit({ ...a, price }),
        priceDraft,
        (price) => {
          priceDraft = price;
        },
      ),
    );
  } else {
    if (!draft.length) draft = q.tiles.map((x) => x.id);
    if (!/\bfirst\b/i.test(q.item.name))
      quiz.append(el("p", "Lowest first", "visual-note"));
    const list = el("ol", undefined, "visual-order");
    for (const [index, id] of draft.entries()) {
      const tile = q.tiles.find((x) => x.id === id)!;
      const row = el("li");
      row.append(el("span", tile.name));
      for (const [direction, offset] of [
        ["up", -1],
        ["down", 1],
      ] as const) {
        const move = button(direction === "up" ? "Up" : "Down", () => {
          [draft[index], draft[index + offset]] = [
            draft[index + offset]!,
            draft[index]!,
          ];
          draw();
          const moved = quiz.querySelector<HTMLButtonElement>(
            `[data-move="${id}-${direction}"]`,
          );
          const fallback = quiz.querySelector<HTMLButtonElement>(
            `[data-move="${id}-${direction === "up" ? "down" : "up"}"]`,
          );
          (moved?.disabled ? fallback : moved)?.focus();
        });
        move.setAttribute("aria-label", `Move ${tile.name} ${direction}`);
        move.dataset.move = `${id}-${direction}`;
        move.disabled = index + offset < 0 || index + offset >= draft.length;
        row.append(move);
      }
      list.append(row);
    }
    quiz.append(
      list,
      button(
        "Check order",
        () => commit({ ...a, order: [...draft] }),
        "primary",
      ),
    );
  }
  const actions = el("div", undefined, "rot-actions visual-reveal-actions");
  if (!isRush)
    actions.append(
      button(
        "Show answer",
        () => commit({ ...a, skipped: true }),
        "secondary reveal-answer",
      ),
    );
  if (imageFailed)
    actions.append(button("Reload puzzle", () => location.reload()));
  quiz.append(actions);
}
function drawResults() {
  showGameProgress();
  const s = sessions[mode];
  const score = gradeVisual(game, s.questions, s.answers) ?? 0;
  const total = `${score} / ${s.questions.length * 100} points`;
  const title = el("h2", total);
  title.id = "question-title";
  title.tabIndex = -1;
  const dots = s.answers
    .map((a, i) => {
      const points = answerPoints(game, s.questions[i]!, a);
      return points >= 65 ? "🟩" : points > 0 ? "🟨" : "⬛";
    })
    .join("");
  quiz.append(title);
  const review = el("ol", undefined, "visual-recap");
  for (const [i, q] of s.questions.entries()) {
    const li = el("li"),
      details = el("details"),
      summary = el("summary");
    summary.append(
      el("span", q.item.name),
      el(
        "span",
        s.answers[i]!.skipped
          ? "Answer shown"
          : `${answerPoints(game, q, s.answers[i]!)} / 100`,
      ),
    );
    details.append(summary, reveal(q, s.answers[i]!, true));
    li.append(details);
    review.append(li);
  }
  const reviewTitle = el("h3", "Review answers");
  quiz.append(reviewTitle, review);
  if (mode === "daily") {
    const rank = el("div", undefined, "daily-rank");
    void showRank(
      rank,
      {
        game,
        day,
        puzzle: visualPuzzle(s.questions),
        answers: s.answers.map((a) => ({ ...a })),
      },
      score,
    );
    quiz.append(rank);
  }
  if (!inFeed) {
    const actions = el("div", undefined, "rot-actions");
    const status = el("div");
    status.setAttribute("role", "status");
    if (mode === "daily")
      actions.append(
        button(
          "Copy results",
          () =>
            void copyResults(
              `${gameName(game)} ${day}\n${total}\n${dots}\n${SHARE_ORIGIN}/${game}/`,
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
            clearDraft();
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
function draw() {
  const question = sessions[mode].questions[sessions[mode].index];
  if (question !== renderedQuestion) quiz.style.removeProperty("min-height");
  renderedQuestion = question;
  settings?.sync(difficulty, mode === "practice");
  controls.forEach((control) =>
    control.setAttribute("aria-pressed", String(control.id === mode)),
  );
  quiz.replaceChildren();
  const complete = sessions[mode].index >= sessions[mode].questions.length;
  if (complete) drawResults();
  else {
    drawQuestion();
    reportDaily(
      "playing",
      undefined,
      day,
      storageKey(`daily:${day}`),
      dailySaved &&
        sessions[mode].questions.some(
          (question, i) => !answered(game, question, sessions[mode].answers[i]),
        ),
    );
  }
  if (focusNext) {
    quiz.querySelector<HTMLElement>("#question-title")?.focus();
    focusNext = false;
  }
}
async function start() {
  rows = await loadDataset<VisualItem[]>(`/games/data/${game}.json`, "visual");
  if (isRush) {
    rushQuestions = await loadRushPuzzle<VisualQuestion[]>(
      game,
      rushSeed(game),
      rushRound!,
    );
    const saved = readRushDraft<{
      seed: string;
      answers: VisualAnswer[];
      draft: string[];
      priceDraft?: number;
    }>();
    mode = "daily";
    sessions.daily = mount(rushSeed(game), saved as JsonValue);
    if (sessions.daily.index !== 0) sessions.daily = mount(rushSeed(game));
    const tiles = sessions.daily.questions[0].tiles;
    if (
      tiles &&
      Array.isArray(saved?.draft) &&
      saved.draft.length === tiles.length &&
      new Set(saved.draft).size === tiles.length &&
      saved.draft.every((id) => tiles.some((t) => t.id === id))
    )
      draft = saved.draft;
    if (Number.isSafeInteger(saved?.priceDraft) && saved!.priceDraft! >= 0)
      // An out-of-range draft resumes at the top of the picker.
      priceDraft = Math.min(saved!.priceDraft!, MAX_PRICE_CENTS);
    saveRushDraft(() => ({
      seed: sessions.daily.seed,
      answers: sessions.daily.answers,
      draft,
      priceDraft,
    }));
    onRushTimeout(() => {
      const { q, a } = current();
      if (q && !answered(game, q, a))
        sessions.daily.answers[0] = { ...a, skipped: true };
      draw();
    });
    draw();
    // The parent must not start the timer until the puzzle image has decoded.
    const img = quiz.querySelector("img");
    if (img) await img.decode();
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
  if (photoGame && !inFeed) {
    settings = practiceSettings(
      {
        easy: "Wider views.",
        standard: "",
        hard: "Tighter details. More similar answer choices.",
      },
      (next) => {
        if (next === difficulty) return;
        save();
        difficulty = next;
        write("difficulty", difficulty);
        sessions.practice = loadPractice();
        clearDraft();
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
