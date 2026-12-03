import { setActionLabel } from "../action-control.js";
import { enableDatasetCache } from "../data.js";
import {
  readProgress,
  readStreak,
  recordStreak,
  saveProgress,
  unchanged,
  type DailyProgress,
} from "./progress.js";
import { sizeFeedFrame } from "./frame-size.js";
import { watchDay } from "./day-change.js";
import { writeClipboard } from "../share.js";
import { gameName } from "../game-names.js";
import { required } from "../dom.js";
import { designDuration, designValue } from "../design.js";
import { revealMotionAllowed } from "../games/round-verdict.js";
import { handOver } from "./frame-transition.js";
import {
  feedCatalog,
  lineupGames,
  lineupLink,
  readLineup,
  saveLineup,
} from "./lineup.js";
import { decodeLineup, encodeLineup } from "./lineup-code.js";
import { openLineupEditor } from "./lineup-editor.js";
import type { DailyMessage } from "../types.js";
import { dailyDate } from "./bridge.js";
import { recapResult } from "./recap-result.js";

enableDatasetCache();

function linkedLineup() {
  const ids = decodeLineup(location.hash.slice(1));
  return ids?.every((id) => feedCatalog.some((game) => game.id === id))
    ? ids
    : null;
}
// A shared lineup is local to this URL until the player explicitly saves it.
let games = lineupGames(linkedLineup() ?? readLineup());
const $ = required;
const gamePanel = $("#feed-game"),
  recap = $("#feed-recap"),
  progress = $("#feed-progress");
const actions = $(".feed-actions"),
  skip = $("#feed-skip"),
  retry = $("#feed-retry"),
  undo = $("#feed-undo");
const continueArea = $("#feed-continue"),
  next = $("#feed-next"),
  replay = $("#feed-replay");
const copyStatus = $("#feed-copy-status"),
  copyText = $("#feed-copy-text");
const recapDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
});
const version = document.body.dataset.feedVersion ?? "";
let day = dailyDate(),
  skipped = readSkips(),
  results = new Map<string, string>();
let savedProgress: DailyProgress = readProgress(day, version);
// When the player last pressed or tapped, so only their own action plays motion.
let lastInput = -Infinity;
for (const type of ["pointerdown", "keydown"] as const)
  addEventListener(type, () => (lastInput = performance.now()), {
    capture: true,
    passive: true,
  });
type Phase = "loading" | "playing" | "complete" | "error" | "recap";
// Loading restores completed games; a newly completed game waits for Next.
let index = -1,
  phase: Phase = "loading",
  focusOnReady = false;
// The finished game stays on screen, inert, until the next one is ready.
let departing: HTMLIFrameElement | null = null;
function dropDeparting() {
  departing?.remove();
  departing = null;
}
let frame: HTMLIFrameElement | null = null,
  preload: { position: number; frame: HTMLIFrameElement } | null = null;
let timeout: ReturnType<typeof setTimeout> | undefined,
  lastSkip: number | undefined;

// The page keeps focus after Next/Skip. Let the active hive handle its first
// key, then give it focus so subsequent keys follow the normal browser path.
document.addEventListener("keydown", (event) => {
  if (
    phase !== "playing" ||
    games[index]?.id !== "hive" ||
    event.defaultPrevented ||
    event.isComposing ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    !/^(?:[a-zA-Z]|Backspace|Enter)$/.test(event.key) ||
    document.querySelector("dialog[open]")
  )
    return;
  const target = event.target;
  if (
    !(target instanceof HTMLElement) ||
    target.closest("input, textarea, select, [contenteditable]") ||
    (event.key === "Enter" && target.closest("button, a, summary"))
  )
    return;
  const child = frame?.contentDocument;
  if (!child?.body || child.querySelector("dialog[open]")) return;
  const forwarded = new KeyboardEvent("keydown", {
    key: event.key,
    shiftKey: event.shiftKey,
    repeat: event.repeat,
    bubbles: true,
    cancelable: true,
  });
  child.body.dispatchEvent(forwarded);
  if (forwarded.defaultPrevented) {
    event.preventDefault();
    frame?.focus();
  }
});

function skipKey() {
  return `dailyo:daily-feed:skipped:${day}`;
}
function readSkips() {
  try {
    const ids = JSON.parse(localStorage.getItem(skipKey()) ?? "null");
    return new Set(
      Array.isArray(ids)
        ? ids.filter((id) => games.some((game) => game.id === id))
        : [],
    );
  } catch {
    return new Set<string>();
  }
}
function saveSkips() {
  try {
    localStorage.setItem(skipKey(), JSON.stringify([...skipped]));
  } catch {}
}
function renderActions() {
  $("#feed-edit").hidden = phase === "recap";
  undo.parentElement!.hidden = lastSkip === undefined;
  actions.hidden =
    lastSkip === undefined && !["playing", "complete", "error"].includes(phase);
  skip.hidden = !["playing", "error"].includes(phase);
  retry.hidden = phase !== "error";
  continueArea.hidden = phase !== "complete";
  next.textContent = index === games.length - 1 ? "See recap" : "Next game";
}
function message(text: string, role = "status") {
  const p = document.createElement("p");
  p.setAttribute("role", role);
  p.textContent = text;
  gamePanel.querySelector("p")?.remove();
  gamePanel.prepend(p);
}
function createFrame(game: { path: string }) {
  const child = document.createElement("iframe");
  child.src = `${game.path}?feed=1`;
  child.classList.add("feed-loading");
  return child;
}
function clearPreload() {
  preload?.frame.remove();
  preload = null;
}
function cachedGame(position: number) {
  const game = games[position];
  if (!game) return;
  const saved = savedProgress[game.id];
  if (
    saved &&
    unchanged(saved, day) &&
    (saved.phase === "complete" || skipped.has(game.id))
  )
    return saved;
}
function preloadNext() {
  let position = index + 1;
  while (cachedGame(position)) position++;
  const game = games[position];
  if (!game || preload || document.hidden || navigator.connection?.saveData)
    return;
  const child = createFrame(game);
  child.dataset.feedPreload = "";
  preload = { position, frame: child };
  gamePanel.append(child);
}
// Unknown/stale -> load. Unchanged Complete -> recap result. Unchanged
// Playing + skipped -> bypass. A changed save always reloads the game's owner.
function showGame(position: number) {
  while (games[position]) {
    const game = games[position],
      saved = cachedGame(position);
    if (!saved) break;
    if (saved.phase === "complete") results.set(game.id, saved.result);
    position++;
  }
  clearTimeout(timeout);
  dropDeparting();
  if (frame && games[position] && !frame.classList.contains("feed-loading")) {
    frame.inert = true;
    frame.removeAttribute("title");
    departing = frame;
  } else frame?.remove();
  index = position;
  const game = games[index];
  phase = game ? "loading" : "recap";
  renderActions();
  recap.hidden = Boolean(game);
  gamePanel.hidden = !game;
  if (!game) {
    dropDeparting();
    frame = null;
    clearPreload();
    gamePanel.replaceChildren();
    progress.textContent = "";
    const completed = games.filter(({ id }) => results.has(id)).length;
    const score = $("#feed-score");
    score.textContent = `${completed} of ${games.length}`;
    // Only a day with games in it is celebrated.
    score.classList.toggle("result-score", completed > 0);
    $("#feed-summary").textContent =
      `games completed${completed < games.length ? ` · ${games.length - completed} skipped` : ""}`;
    const streak = $("#feed-streak");
    streak.textContent = streakText();
    streak.hidden = !streak.textContent;
    const rows = games.map(({ id, label }) => {
      const li = document.createElement("li");
      const name = document.createElement("span"),
        status = document.createElement("span");
      const result = recapResult(id, results.get(id));
      name.textContent = gameName(label);
      status.textContent = result.text;
      li.dataset.state = result.state;
      li.append(name, status);
      return li;
    });
    $("#feed-results").replaceChildren(...rows);
    // Arriving from the last game deals the rows in; a reload shows them settled.
    if (performance.now() - lastInput < 2500 && revealMotionAllowed())
      for (const [i, row] of rows.entries())
        row.animate(
          [
            { opacity: 0, translate: "0 var(--space-4)" },
            { opacity: 1, translate: "0 0" },
          ],
          {
            delay: designDuration("--duration-reveal") + i * 45,
            duration: designDuration("--duration-connect"),
            easing: designValue("--ease-snap"),
            fill: "backwards",
          },
        );
    copyStatus.textContent = "";
    copyText.hidden = true;
    replay.hidden = games.every(({ id }) => results.has(id));
    if (focusOnReady) recap.querySelector("h2")!.focus();
    focusOnReady = false;
    return;
  }
  progress.textContent = `${index + 1} of ${games.length}`;
  message(`Loading ${gameName(game.label)}…`);
  if (preload?.position === position) {
    frame = preload.frame;
    preload = null;
    frame.title = game.label;
    delete frame.dataset.feedPreload;
    frame.contentWindow!.postMessage("daily-game-activate", location.origin);
  } else {
    clearPreload();
    frame = createFrame(game);
    frame.title = game.label;
    gamePanel.append(frame);
  }
  sizeFeedFrame(frame);
  timeout = setTimeout(showError, 12000);
}
function showError() {
  clearTimeout(timeout);
  if (phase === "loading" && skipped.has(games[index].id)) {
    showGame(index + 1);
    return;
  }
  phase = "error";
  dropDeparting();
  frame?.remove();
  frame = null;
  message(`${gameName(games[index].label)} didn’t load.`, "alert");
  renderActions();
  if (focusOnReady) retry.focus();
  focusOnReady = false;
}
function changeDay() {
  const today = dailyDate();
  if (today === day) return false;
  day = today;
  lastSkip = undefined;
  skipped = readSkips();
  results = new Map<string, string>();
  savedProgress = readProgress(day, version);
  clearPreload();
  showGame(0);
  return true;
}
window.addEventListener("message", (event: MessageEvent<DailyMessage>) => {
  if (event.origin !== location.origin) return;
  const { type, date, phase: reported, result, save } = event.data ?? {};
  if (type !== "daily-game") return;
  if (preload && event.source === preload.frame.contentWindow) {
    // A failed or outdated child can report before it is activated. Try again on advance.
    clearPreload();
    return;
  }
  if (
    !frame ||
    event.source !== frame.contentWindow ||
    changeDay() ||
    date !== day
  )
    return;
  if (reported === "error") {
    showError();
    return;
  }
  if (!["playing", "complete"].includes(reported)) return;
  const game = games[index];
  if (unchanged(save, day)) {
    savedProgress[game.id] =
      reported === "complete"
        ? {
            ...save,
            phase: "complete",
            result: typeof result === "string" ? result : "Played",
          }
        : { ...save, phase: "playing" };
    saveProgress(day, version, savedProgress);
  } else {
    delete savedProgress[game.id];
    saveProgress(day, version, savedProgress);
  }
  if (reported === "complete") {
    results.set(game.id, typeof result === "string" ? result : "Played");
    recordStreak(day);
  } else results.delete(game.id);
  if (phase === "loading") {
    if (reported === "complete" || skipped.has(game.id)) {
      showGame(index + 1);
      return;
    }
    clearTimeout(timeout);
    frame.classList.remove("feed-loading");
    gamePanel.querySelector("p")?.remove();
    // The finished game sinks away as the next one rises into its place.
    const leaving = departing;
    departing = null;
    handOver(leaving, frame, "game", () => leaving?.remove());
    if (focusOnReady) progress.focus();
    focusOnReady = false;
    preloadNext();
  }
  phase = reported;
  renderActions();
});
setActionLabel(skip, "Skip game", "skip");
skip.onclick = () => {
  if (changeDay() || !["playing", "error"].includes(phase)) return;
  lastSkip = index;
  skipped.add(games[index].id);
  saveSkips();
  focusOnReady = false;
  showGame(index + 1);
  undo.focus();
};
undo.onclick = () => {
  if (changeDay() || lastSkip === undefined) return;
  const position = lastSkip;
  lastSkip = undefined;
  skipped.delete(games[position].id);
  saveSkips();
  focusOnReady = true;
  showGame(position);
};
retry.onclick = () => {
  if (changeDay() || phase !== "error") return;
  focusOnReady = true;
  showGame(index);
};
next.onclick = () => {
  if (changeDay() || phase !== "complete") return;
  focusOnReady = true;
  showGame(index + 1);
};
replay.onclick = () => {
  if (changeDay() || phase !== "recap") return;
  lastSkip = undefined;
  skipped.clear();
  saveSkips();
  focusOnReady = true;
  showGame(0);
};

// One day is not yet a streak.
function streakText() {
  const days = readStreak(day);
  return days > 1 ? `${days}-day streak` : "";
}

function recapText() {
  const rows = games.map(({ id, label }) => {
    const result = recapResult(id, results.get(id));
    return `${result.mark} ${gameName(label)} · ${result.text}`;
  });
  return [
    lineupLink(games.map(({ id }) => id)),
    recapDate.format(new Date(`${day}T00:00:00Z`)),
    ...(streakText() ? [streakText()] : []),
    "",
    ...rows,
  ].join("\n");
}

$("#feed-copy").onclick = async () => {
  if (changeDay() || phase !== "recap") return;
  const text = recapText();
  const copied = await writeClipboard(text);
  if (changeDay() || phase !== "recap" || recapText() !== text) return;
  copyStatus.textContent = copied ? "Copied" : "Select and copy the recap.";
  copyText.hidden = copied;
  if (!copied) {
    copyText.value = text;
    copyText.focus();
    copyText.select();
  }
};

let touchStart: { id: number; x: number; y: number } | null = null;
continueArea.addEventListener("pointerdown", (event) => {
  if (event.pointerType === "touch" && event.isPrimary)
    touchStart = { id: event.pointerId, x: event.clientX, y: event.clientY };
});
continueArea.addEventListener("pointerup", (event) => {
  if (touchStart?.id !== event.pointerId) return;
  const up = touchStart.y - event.clientY,
    horizontal = Math.abs(touchStart.x - event.clientX);
  touchStart = null;
  if (up > 32 && up > horizontal * 1.5) next.click();
});
continueArea.addEventListener("pointercancel", () => {
  touchStart = null;
});
// Choosing games restarts the feed at the first one not yet finished today.
function showLineup(ids: string[]) {
  games = lineupGames(ids);
  lastSkip = undefined;
  skipped = readSkips();
  clearTimeout(timeout);
  clearPreload();
  dropDeparting();
  frame?.remove();
  frame = null;
  gamePanel.replaceChildren();
  focusOnReady = true;
  showGame(0);
}
function applyLineup(ids: string[]) {
  saveLineup(ids);
  if (location.hash) {
    const url = new URL(location.href);
    url.hash = encodeLineup(ids);
    history.replaceState(null, "", url);
  }
  showLinkError();
  if (ids.join() !== games.map(({ id }) => id).join()) showLineup(ids);
}
const linkError = document.createElement("p");
linkError.className = "lineup-link-error";
linkError.setAttribute("role", "alert");
function showLinkError() {
  linkError.textContent =
    location.hash && !linkedLineup() ? "This game link isn’t valid." : "";
  linkError.hidden = !linkError.textContent;
}
gamePanel.before(linkError);
showLinkError();
addEventListener("hashchange", () => {
  showLinkError();
  changeDay();
  showLineup(linkedLineup() ?? readLineup());
});
function editLineup() {
  openLineupEditor(
    games.map(({ id }) => id),
    applyLineup,
  );
}
// While playing, Edit games sits with Skip game; the recap has its own.
for (const [id, place] of [
  ["feed-edit", (node: HTMLElement) => actions.prepend(node)],
  ["feed-edit-recap", (node: HTMLElement) => replay.after(node)],
] as const) {
  const edit = document.createElement("button");
  edit.type = "button";
  edit.id = id;
  edit.className = "secondary";
  edit.textContent = "Edit games";
  edit.setAttribute("aria-haspopup", "dialog");
  edit.onclick = editLineup;
  place(edit);
}
watchDay(changeDay);
showGame(0);
