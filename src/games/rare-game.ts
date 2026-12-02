import { element as el, required } from "../dom.js";
import {
  dailyDate,
  inFeed,
  reportDaily,
  startPractice,
  waitForFeedActivation,
} from "../daily/bridge.js";
import {
  rareDeck,
  newRarePracticeSeed,
  rareMaximum,
  rareRounds,
  rareSeconds,
  rareTotal,
  gradeRare,
  restoreRare,
  stepRare,
  type RareEvent,
  type RareState,
} from "./rare-state.js";
import "./help.js";
import { RareSea } from "./rare-sea.js";
import { reducedMotion } from "../design.js";
import {
  rareVocabularyPracticePrefix,
  rareVocabularyPracticeDeck,
  restoreVocabularyPracticeDeck,
  rememberVocabularyPractice,
} from "./rare-vocabulary.js";

import {
  rareCalendarPracticePrefix,
  rarePracticeDeck,
  restoreRarePracticeDeck,
  rememberRarePractice,
} from "./rare-calendar.js";
const practiceHistoryKey = "dailyo:rare:calendar1:recent";
const quiz = required("#quiz");
const stage = el("div", undefined, "rare-stage");
quiz.before(stage);
stage.append(quiz);
const sea = new RareSea(stage);
// Presentation transitions: render -> still/descending; a matching landing ->
// still. New renders invalidate old callbacks; Next is rejected during descent.
let presentation: { phase: "still" | "descending"; generation: number } = {
  phase: "still",
  generation: 0,
};
function beginPresentation(descending: boolean) {
  presentation = {
    phase: descending ? "descending" : "still",
    generation: presentation.generation + 1,
  };
  return presentation.generation;
}
function landPresentation(generation: number) {
  if (generation !== presentation.generation) return false;
  presentation = { phase: "still", generation };
  return true;
}
let soundOn = false;
const modeKey = "dailyo:rare:v1:mode";
const read = (key: string) => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};
let day = dailyDate();
let mode: "daily" | "practice" =
  startPractice || (!inFeed && read(modeKey) === "practice")
    ? "practice"
    : "daily";
let seed = day;
let deck = rareDeck(seed);
let state: RareState = { phase: "ready" };
const slot = () =>
  `dailyo:rare:v1:${mode === "daily" ? `daily:${day}` : "practice"}`;
function save() {
  try {
    localStorage.setItem(
      slot(),
      JSON.stringify({
        seed,
        state,
        ...(mode === "practice" &&
        (seed.startsWith(rareCalendarPracticePrefix) ||
          seed.startsWith(rareVocabularyPracticePrefix))
          ? { questions: deck.map((c) => c.id) }
          : {}),
      }),
    );
  } catch {}
}
function load(fresh = false) {
  const saved = fresh ? null : read(slot());
  seed =
    mode === "daily"
      ? day
      : typeof saved?.seed === "string" &&
          /^practice:[\w-]{1,100}$/.test(saved.seed)
        ? saved.seed
        : newRarePracticeSeed();
  const calendarPractice =
    mode === "practice" &&
    (seed.startsWith(rareCalendarPracticePrefix) ||
      seed.startsWith(rareVocabularyPracticePrefix));
  const vocabularyPractice = seed.startsWith(rareVocabularyPracticePrefix);
  const pinned = calendarPractice
    ? (vocabularyPractice
        ? restoreVocabularyPracticeDeck
        : restoreRarePracticeDeck)(saved?.questions)
    : undefined;
  deck = calendarPractice
    ? (pinned ??
      (vocabularyPractice ? rareVocabularyPracticeDeck : rarePracticeDeck)(
        seed,
        read(practiceHistoryKey),
      ))
    : rareDeck(seed);
  state = restoreRare(
    deck,
    calendarPractice && saved && !pinned ? undefined : saved?.state,
    Date.now(),
  );
  // Only validated, unstarted practice screens move to the current edition.
  // Issued questions, drafts and completed scores stay on their original bank.
  if (
    mode === "practice" &&
    state.phase === "ready" &&
    !seed.startsWith(rareVocabularyPracticePrefix)
  ) {
    seed = newRarePracticeSeed();
    deck = rareVocabularyPracticeDeck(seed, read(practiceHistoryKey));
  }
  save();
}
function button(label: string, action: () => void, kind = "secondary") {
  const b = el("button", label, kind);
  b.type = "button";
  b.onclick = action;
  return b;
}
function act(event: RareEvent, focus = true) {
  const next = stepRare(deck, state, event);
  if (next === state) return;
  const reveal = state.phase === "playing" && next.phase === "feedback";
  if (
    state.phase === "ready" &&
    next.phase === "playing" &&
    (deck[0]?.edition === "calendar1" || deck[0]?.edition === "vocabulary1")
  ) {
    try {
      localStorage.setItem(
        practiceHistoryKey,
        JSON.stringify(
          (deck[0]?.edition === "vocabulary1"
            ? rememberVocabularyPractice
            : rememberRarePractice)(read(practiceHistoryKey), deck),
        ),
      );
    } catch {}
  }
  state = next;
  save();
  if (event.type === "draft" && next.phase === "playing") {
    const notice = quiz.querySelector("#rare-notice");
    if (notice) notice.textContent = next.notice;
    quiz.querySelector("#rare-answer")?.removeAttribute("aria-invalid");
    return;
  }
  draw(focus, reveal);
}
const send = (type: "start" | "next" | "skip") => {
  if (presentation.phase === "descending") return;
  if (type === "start") sea.sound(soundOn);
  act({ type, now: Date.now() });
};
const bands: Record<number, string> = {
  25: "Familiar waters",
  50: "Offbeat",
  75: "Properly odd",
  100: "A rare treasure",
};
function scoreTrack() {
  const list = el("ol", undefined, "rare-track");
  list.setAttribute("aria-label", "Points by round");
  const results = state.phase === "ready" ? [] : state.results;
  for (let i = 0; i < rareRounds; i++) {
    const result = results[i];
    const points =
      result?.reason === "answer"
        ? (gradeRare(deck[i], result.answer)?.points ?? 0)
        : 0;
    const cell = el("li", undefined, "score-step");
    cell.classList.toggle("is-filled", Boolean(result));
    cell.classList.toggle(
      "is-current",
      state.phase === "playing" && i === results.length,
    );
    cell.setAttribute(
      "aria-label",
      `Round ${i + 1}${result ? `: ${points} points` : ": unanswered"}`,
    );
    list.append(cell);
  }
  return list;
}
function review(index: number) {
  const category = deck[index];
  const section = el("details", undefined, "rare-answers");
  section.append(
    el("summary", `All ${category.answers.length} accepted answers`),
  );
  const list = el("ul", undefined, "rare-answer-list");
  list.tabIndex = 0;
  list.setAttribute("aria-label", "Accepted answers");
  let populated = false;
  section.addEventListener("toggle", () => {
    if (!section.open || populated) return;
    populated = true;
    const rows = [...category.answers]
      .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
      .map((answer) => {
        const row = el("li");
        row.append(el("span", answer.name), el("span", `${answer.points} pts`));
        return row;
      });
    list.replaceChildren(...rows);
  });
  const source = el("a", category.source.name);
  source.href = category.source.url;
  source.target = "_blank";
  source.rel = "noopener noreferrer";
  section.append(list, source);
  return section;
}
function draw(focus = false, reveal = false) {
  const revealing =
    reveal &&
    state.phase === "feedback" &&
    state.results.at(-1)?.reason === "answer" &&
    !reducedMotion().matches;
  const generation = beginPresentation(revealing);
  required("#daily").setAttribute("aria-pressed", String(mode === "daily"));
  required("#practice").setAttribute(
    "aria-pressed",
    String(mode === "practice"),
  );
  const results = state.phase === "ready" ? [] : state.results;
  const total = rareTotal(deck, results);
  stage.dataset.phase = state.phase;
  stage.classList.toggle("is-diving", revealing);
  const hud = el("div", undefined, "rare-hud");
  const position = el("div", undefined, "rare-position");
  if (state.phase !== "ready" && state.phase !== "complete") {
    position.append(
      el(
        "span",
        `Question ${Math.min(7, results.length + (state.phase === "playing" ? 1 : 0))} of 7`,
      ),
    );
    position.append(scoreTrack());
  }
  const depth = el("div", undefined, "rare-depth");
  const depthValue = el("strong", `${total * 10}m`);
  depthValue.id = "rare-depth";
  depth.append(el("span", "Depth"), depthValue);
  hud.append(position, depth);
  const title = el("h2");
  title.id = "rare-title";
  title.tabIndex = -1;
  const content: HTMLElement[] = state.phase === "complete" ? [] : [hud];
  const question = el("div", undefined, "rare-question");
  const dock = el("div", undefined, "rare-dock");
  const sound = button(
    soundOn ? "Sound on" : "Sound off",
    () => {
      soundOn = !soundOn;
      sea.sound(soundOn);
      sound.textContent = soundOn ? "Sound on" : "Sound off";
      sound.setAttribute("aria-pressed", String(soundOn));
    },
    "rare-quiet",
  );
  sound.setAttribute("aria-pressed", String(soundOn));
  sound.classList.add("rare-sound");
  content.push(sound);
  if (state.phase === "ready") {
    title.textContent = "Oddfish";
    question.classList.add("rare-welcome");
    question.append(title, el("p", "Stranger answers go deeper."));
    dock.append(
      el(
        "p",
        `${rareRounds} questions · ${rareSeconds} seconds each`,
        "rare-meta",
      ),
      button("Start dive", () => send("start"), "primary rare-cast"),
    );
  } else if (state.phase === "playing") {
    const category = deck[results.length];
    title.textContent = category.prompt;
    const timer = el("span", "", "rare-clock");
    timer.id = "rare-clock";
    timer.setAttribute("role", "timer");
    question.append(timer, title);
    const form = el("form", undefined, "rare-form");
    const label = el("label", "Your answer", "screen-reader-only");
    label.htmlFor = "rare-answer";
    const input = el("input");
    input.id = "rare-answer";
    input.className = "rare-ocean-input";
    input.type = "text";
    input.maxLength = 120;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.value = state.draft;
    input.placeholder = "Your answer…";
    input.setAttribute("aria-describedby", "rare-notice");
    if (state.notice) input.setAttribute("aria-invalid", "true");
    input.oninput = () =>
      act({ type: "draft", value: input.value, now: Date.now() }, false);
    const submit = el("button", "Send answer", "primary rare-cast");
    submit.type = "submit";
    form.onsubmit = (event) => {
      event.preventDefault();
      sea.cast();
      act({ type: "submit", value: input.value, now: Date.now() });
    };
    const notice = el("p", state.notice, "rare-notice");
    notice.id = "rare-notice";
    notice.setAttribute("role", "status");
    form.append(label, input, submit);
    dock.append(
      notice,
      form,
      button("Pass", () => send("skip"), "rare-quiet"),
    );
  } else if (state.phase === "feedback") {
    const index = results.length - 1,
      result = results[index];
    const answer =
      result.reason === "answer"
        ? gradeRare(deck[index], result.answer)
        : undefined;
    title.textContent =
      answer?.name ?? (result.reason === "skip" ? "Passed" : "Time’s up");
    const band = el(
      "p",
      answer ? bands[answer.points] : "Empty net",
      "rare-band",
    );
    question.append(band, title);
    const status = el(
      "p",
      answer
        ? `+${answer.points} points · ${answer.points * 10}m deeper`
        : "0 points",
      "rare-award",
    );
    status.classList.toggle("is-zero", !answer);
    status.setAttribute("role", "status");
    const reaction = answer
      ? {
          25: "A familiar fish. There are stranger ones below.",
          50: "A little off the beaten current.",
          75: "Now that’s a lovely oddity.",
          100: "The captain didn’t see that one coming.",
        }[answer.points]
      : "Even the captain draws a blank sometimes.";
    question.append(status, el("p", reaction, "rare-reaction"));
    question.inert = revealing;
    if (!answer && result.answer)
      question.append(el("p", `Your answer: ${result.answer}`, "rare-meta"));
    const next = button(
      results.length === rareRounds ? "Surface" : "Dive deeper",
      () => send("next"),
      "primary rare-cast",
    );
    next.disabled = revealing;
    dock.append(next);
  } else {
    question.classList.add("rare-finish");
    title.textContent = `${(total * 10).toLocaleString()}m deep`;
    question.append(
      el("p", "Expedition complete", "rare-band"),
      title,
      el("p", `${total} / ${rareMaximum} points`, "rare-final-score"),
    );
    dock.append(
      button(
        mode === "daily" ? "Dive again" : "New dive",
        () => {
          if (mode === "daily") selectMode("practice");
          else {
            load(true);
            draw(true);
          }
        },
        "primary rare-cast",
      ),
    );
    const copy = button(
      "Copy results",
      () => {
        void copyResults(copy);
      },
      "rare-quiet",
    );
    dock.append(copy);
  }
  content.push(question, dock);
  quiz.replaceChildren(...content);
  const answer = results.at(-1);
  const points =
    answer?.reason === "answer"
      ? (gradeRare(deck[results.length - 1], answer.answer)?.points ?? 0)
      : 0;
  sea.set(
    { phase: state.phase, depth: total * 10, answer: answer?.answer, points },
    revealing,
    () => {
      if (!landPresentation(generation)) return;
      stage.classList.remove("is-diving");
      question.inert = false;
      const next = dock.querySelector<HTMLButtonElement>(".primary");
      if (next) next.disabled = false;
      if (reveal && focus && !document.querySelector("dialog[open]"))
        title.focus({ preventScroll: true });
    },
  );
  renderLog();
  updateClock();
  if (focus && presentation.phase !== "descending")
    (quiz.querySelector<HTMLElement>("#rare-answer") ?? title).focus({
      preventScroll: true,
    });
  reportDaily(
    state.phase === "complete" ? "complete" : "playing",
    state.phase === "complete" ? `${total}/${rareMaximum}` : undefined,
    day,
    slot(),
  );
}
function renderLog() {
  document.querySelector(".rare-log")?.remove();
  if (state.phase !== "complete") return;
  const log = el("section", undefined, "rare-log");
  log.setAttribute("aria-label", "Dive log");
  log.append(el("h2", "Dive log"));
  const graph = el("div", undefined, "rare-log-graph");
  graph.setAttribute("aria-label", "Points by question");
  for (const [i, result] of state.results.entries()) {
    const answer =
      result.reason === "answer"
        ? gradeRare(deck[i], result.answer)
        : undefined;
    const mark = el("div", undefined, "rare-log-column");
    mark.dataset.points = String(answer?.points ?? 0);
    mark.append(
      el("span", String(answer?.points ?? 0)),
      el("i"),
      el("span", String(i + 1)),
    );
    graph.append(mark);
  }
  const recap = el("ol", undefined, "rare-recap");
  for (const [i, result] of state.results.entries()) {
    const answer =
      result.reason === "answer"
        ? gradeRare(deck[i], result.answer)
        : undefined;
    const row = el("li");
    row.append(
      el("p", deck[i].prompt, "rare-meta"),
      el(
        "h3",
        `${answer?.name ?? (result.reason === "skip" ? "Passed" : "Time’s up")} · ${answer?.points ?? 0} pts`,
      ),
      review(i),
    );
    recap.append(row);
  }
  log.append(graph, recap);
  stage.after(log);
}
function updateClock() {
  if (state.phase !== "playing") return;
  const timer = document.querySelector("#rare-clock");
  if (timer) {
    const seconds = Math.max(
      0,
      Math.ceil((state.deadline - Date.now()) / 1000),
    );
    timer.textContent = `${seconds} seconds`;
    timer.classList.toggle("is-urgent", seconds <= 5);
  }
}
function selectMode(next: "daily" | "practice") {
  if (next === mode) return;
  mode = next;
  day = dailyDate();
  if (!inFeed)
    try {
      localStorage.setItem(modeKey, JSON.stringify(mode));
    } catch {}
  load();
  draw(true);
}
async function copyResults(button: HTMLButtonElement) {
  if (state.phase !== "complete") return;
  const text = `dailyo · Oddfish · ${mode === "daily" ? day : "Practice"}\n${rareTotal(deck, state.results)} / ${rareMaximum} points · ${rareTotal(deck, state.results) * 10}m deep\n${state.results.map((r, i) => `${i + 1}: ${r.reason === "answer" ? (gradeRare(deck[i], r.answer)?.points ?? 0) : 0}`).join(" · ")}\n${location.origin}/rare/`;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copied";
  } catch {
    let field = quiz.querySelector<HTMLTextAreaElement>("textarea");
    if (!field) {
      field = el("textarea");
      field.readOnly = true;
      field.setAttribute("aria-label", "Results to copy");
      quiz.append(field);
    }
    field.value = text;
    field.focus();
    field.select();
  }
}
function tick() {
  const today = dailyDate();
  if (today !== day) {
    day = today;
    if (mode === "daily") {
      load();
      draw();
    }
  }
  act({ type: "tick", now: Date.now() }, quiz.contains(document.activeElement));
  updateClock();
}
await waitForFeedActivation();
load();
draw();
required("#daily").onclick = () => selectMode("daily");
required("#practice").onclick = () => selectMode("practice");
setInterval(tick, 200);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) tick();
});
