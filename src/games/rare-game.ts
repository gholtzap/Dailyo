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
import { showGameProgress } from "./help.js";

const quiz = required("#quiz");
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
    localStorage.setItem(slot(), JSON.stringify({ seed, state }));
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
        : `practice:${crypto.randomUUID()}`;
  deck = rareDeck(seed);
  state = restoreRare(deck, saved?.state, Date.now());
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
  state = next;
  save();
  if (event.type === "draft" && next.phase === "playing") {
    const notice = quiz.querySelector("#rare-notice");
    if (notice) notice.textContent = next.notice;
    quiz.querySelector("#rare-answer")?.removeAttribute("aria-invalid");
    return;
  }
  draw(focus);
}
const send = (type: "start" | "next" | "skip") =>
  act({ type, now: Date.now() });
const bands: Record<number, string> = {
  25: "Familiar",
  50: "Uncommon",
  75: "Obscure",
  100: "Deep cut",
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
    const cell = el(
      "li",
      result ? String(points) : String(i + 1),
      "score-step",
    );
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
  for (const answer of [...category.answers].sort(
    (a, b) => b.points - a.points || a.name.localeCompare(b.name),
  )) {
    const row = el("li");
    row.append(el("span", answer.name), el("span", `${answer.points} pts`));
    list.append(row);
  }
  const source = el("a", category.source.name);
  source.href = category.source.url;
  source.target = "_blank";
  source.rel = "noopener noreferrer";
  section.append(list, source);
  return section;
}
function draw(focus = false) {
  required("#daily").setAttribute("aria-pressed", String(mode === "daily"));
  required("#practice").setAttribute(
    "aria-pressed",
    String(mode === "practice"),
  );
  const results = state.phase === "ready" ? [] : state.results;
  const total = rareTotal(deck, results);
  showGameProgress(
    state.phase === "ready" || state.phase === "complete"
      ? undefined
      : el("span", `${total} pts`),
  );
  const content: HTMLElement[] = [];
  const title = el("h2");
  title.id = "rare-title";
  title.tabIndex = -1;
  if (state.phase === "ready") {
    title.textContent = "Less obvious answers score more";
    content.push(
      title,
      el(
        "p",
        `${rareRounds} prompts · ${rareSeconds} seconds each`,
        "rare-meta",
      ),
      button("Start game", () => send("start"), "primary"),
    );
  } else if (state.phase === "playing") {
    const category = deck[results.length];
    title.textContent = category.prompt;
    const timer = el("span", "", "rare-clock");
    timer.id = "rare-clock";
    timer.setAttribute("role", "timer");
    const head = el("div", undefined, "round-head");
    head.append(el("span", `${results.length + 1} of ${rareRounds}`), timer);
    const form = el("form", undefined, "rare-form");
    const label = el("label", "Your answer");
    label.htmlFor = "rare-answer";
    const input = el("input");
    input.id = "rare-answer";
    input.type = "text";
    input.maxLength = 120;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.value = state.draft;
    input.setAttribute("aria-describedby", "rare-notice");
    if (state.notice) input.setAttribute("aria-invalid", "true");
    input.oninput = () =>
      act({ type: "draft", value: input.value, now: Date.now() }, false);
    const notice = el("p", state.notice, "rare-notice");
    notice.id = "rare-notice";
    notice.setAttribute("role", "status");
    const submit = el("button", "Submit answer", "primary");
    submit.type = "submit";
    form.onsubmit = (event) => {
      event.preventDefault();
      act({ type: "submit", value: input.value, now: Date.now() });
    };
    form.append(label, input, notice, submit);
    content.push(
      head,
      title,
      scoreTrack(),
      form,
      button("Pass", () => send("skip")),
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
    const status = el(
      "p",
      answer ? `${answer.points} points · ${bands[answer.points]}` : "0 points",
      "rare-award",
    );
    status.classList.toggle("is-zero", !answer);
    status.setAttribute("role", "status");
    content.push(
      el("p", deck[index].prompt, "rare-meta"),
      title,
      status,
      scoreTrack(),
    );
    if (!answer && result.answer)
      content.push(el("p", `Your answer: ${result.answer}`, "rare-meta"));
    const alternatives = [...deck[index].answers]
      .sort((a, b) => b.points - a.points)
      .filter((a) => a.name !== answer?.name)
      .slice(0, 3);
    const examples = el("div", undefined, "rare-examples");
    examples.append(el("h3", "Other answers"));
    for (const item of alternatives) {
      const row = el("p");
      row.append(el("span", item.name), el("span", `${item.points} pts`));
      examples.append(row);
    }
    content.push(
      button(
        results.length === rareRounds ? "See results" : "Next prompt",
        () => send("next"),
        "primary",
      ),
      examples,
      review(index),
    );
  } else {
    title.textContent = `${total} / ${rareMaximum} points`;
    const recap = el("ol", undefined, "rare-recap");
    for (const [i, result] of results.entries()) {
      const row = el("li");
      const answer =
        result.reason === "answer"
          ? gradeRare(deck[i], result.answer)
          : undefined;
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
    const actions = el("div", undefined, "rot-actions standalone-only");
    actions.append(
      button(
        mode === "daily" ? "Play practice" : "New game",
        () => {
          if (mode === "daily") selectMode("practice");
          else {
            load(true);
            draw(true);
          }
        },
        "primary",
      ),
    );
    const copy = button("Copy results", () => {
      void copyResults(copy);
    });
    actions.append(copy);
    content.push(title, scoreTrack(), actions, recap);
  }
  quiz.replaceChildren(...content);
  updateClock();
  if (focus)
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
function updateClock() {
  if (state.phase !== "playing") return;
  const timer = document.querySelector("#rare-clock");
  if (timer)
    timer.textContent = `${Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000))} seconds`;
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
  const text = `dailyo · Rare answers · ${mode === "daily" ? day : "Practice"}\n${rareTotal(deck, state.results)} / ${rareMaximum} points\n${state.results.map((r, i) => `${i + 1}: ${r.reason === "answer" ? (gradeRare(deck[i], r.answer)?.points ?? 0) : 0}`).join(" · ")}\n${location.origin}/rare/`;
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
