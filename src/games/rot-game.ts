import { loadDataset } from "../data.js";
import { turnQuestion } from "./question-turn.js";
import { designDuration, designValue } from "../design.js";
import { gameName } from "../game-names.js";
import type { Mode, RotGame, Coordinate } from "../types.js";
import type {
  RotData,
  RotState,
  RotSession,
  RotAction,
  Place,
  YearQuestion,
  YearEvent,
  Country,
  BorderGeometry,
  ShapeRow,
} from "./rot-types.js";
import { button, element, required } from "../dom.js";
import { readJson, writeJson } from "../storage.js";
import { copyResults, SHARE_ORIGIN } from "../share.js";
import { watchDay } from "../daily/day-change.js";
import { practiceSeed, showStartupFailure } from "./game-shell.js";
type Content = (HTMLElement | SVGElement | null)[];
import { showGameProgress } from "./help.js";
import {
  borderGraph,
  EARTH_RADIUS_KM,
  makeSet,
  puzzleDeck,
  newSession,
  phase,
  rankingPuzzle,
  restoreSession,
  roundCount,
  scoreAnswer,
  scoreSet,
  transition,
} from "./rot-puzzles.js";
import {
  dailyDate as today,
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
import {
  playRoundVerdict,
  revealMotionAllowed,
  roundVerdict,
} from "./round-verdict.js";
import { playTimelineReveal, timelineReveal } from "./timeline-reveal.js";
import { playCityReveal } from "./city-reveal.js";
import { playBorderReveal } from "./border-reveal.js";
import type { RoutePainter } from "./border-reveal.js";
import { RUSH_PIN_KM } from "./game-rules.js";
import {
  searchCountries,
  exactCountryMatch,
  automaticCountryMatch,
} from "./country-search.js";
import {
  parseDifficulty,
  practiceSettings,
  practiceSlot,
} from "./difficulty.js";
import type { PracticeDifficulty } from "./difficulty.js";

const kind = document.body.dataset.game as RotGame;
const quiz = required("#quiz");
const modes = [
  ...document.querySelectorAll<HTMLButtonElement>(".modes button"),
];
const key = (part: string) =>
  `dailyo:${kind}:${kind === "borderrot" && part !== "mode" ? "v2" : "v1"}:${part}`;
const read = (part: string) => readJson<RotState>(key(part));
const write = (part: string, value: RotState | Mode | PracticeDifficulty) =>
  writeJson(key(part), value);
const number = new Intl.NumberFormat("en");
const mapGame = kind === "maprot";
const yearGame = kind === "yearrot";
const shapeGame = kind === "shaperot";
const sessions = {} as Record<Mode, RotSession>;
let loadPractice: () => RotSession;
let dailySaved = true;
let mode: Mode =
  startPractice || (!inFeed && readJson<Mode>(key("mode")) === "practice")
    ? "practice"
    : "daily";
let difficulty = parseDifficulty(read("difficulty"));
let settings: ReturnType<typeof practiceSettings> | undefined;
let data: RotData,
  day: string,
  borderGeometry: {
    paths: [string, Path2D][];
    anchors: Record<string, Coordinate>;
  } | null;
const mapObservers = new Set<ResizeObserver>();
const mapPaints = new Set<number>();
let mapSequence = 0;
let mapGeometry: BorderGeometry | null = null;
let countryNames = new Map<string, string>();

// Clean + pin movement -> Dirty(session); release, cancel, hide or navigation
// flushes that session. Switching sessions flushes the old owner first.
let positionSave: { state: "clean" } | { state: "dirty"; session: RotSession } =
  { state: "clean" };
function persistSession(session: RotSession) {
  const saved = write(session.slot!, session.state);
  if (session === sessions.daily) dailySaved = saved;
}
function flushPosition() {
  if (positionSave.state === "clean") return;
  const { session } = positionSave;
  positionSave = { state: "clean" };
  persistSession(session);
}
window.addEventListener("pagehide", flushPosition);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) flushPosition();
});

function mountSession(
  slot: string,
  seed: string,
  level: PracticeDifficulty = "standard",
): RotSession {
  const questions = makeSet(kind, data, seed, 0, level);
  return {
    slot,
    questions,
    state: restoreSession(kind, data, questions, read(slot), seed),
  };
}

function resetDay() {
  const nextDay = today();
  if (nextDay === day) return;
  flushPosition();
  day = nextDay;
  sessions.daily = mountSession(`daily:${day}`, day);
  if (mode === "daily") draw();
}

function selectMode(next: Mode) {
  flushPosition();
  if (next === "practice") sessions.practice ??= loadPractice();
  mode = next;
  write("mode", mode);
  resetDay();
  draw();
}

function update(action: RotAction, paint = true, deferSave = false) {
  const session = sessions[mode];
  const next = transition(kind, data, session.questions, session.state, action);
  if (next === session.state) return false;
  session.state = next;
  if (rushRound !== null) {
    if (paint) draw();
    if (paint) playReveal(action);
    if (phase(next) === "review") {
      const score = scoreAnswer(kind, session.questions[0], next.answers[0]);
      reportRush("answered", mapGame ? score <= RUSH_PIN_KM : score === 1);
    }
    return true;
  }
  if (positionSave.state === "dirty" && positionSave.session !== session)
    flushPosition();
  if (deferSave) positionSave = { state: "dirty", session };
  else {
    positionSave = { state: "clean" };
    persistSession(session);
  }
  const repaint = () => {
    if (paint) draw();
    if (paint) playReveal(action);
    if (paint && phase(next) === "review")
      document
        .querySelector<HTMLElement>(".rot-next")
        ?.focus({ preventScroll: inFeed });
    if (action.type === "next")
      document.querySelector<HTMLElement>("#round-title")?.focus();
  };
  // Next turns to the following question like a card; everything else paints in place.
  if (paint && action.type === "next") turnQuestion(repaint);
  else repaint();
  return true;
}

// Result motion follows only the player's own answer, never a redraw.
function playReveal(action: RotAction) {
  if (action.type === "place") {
    const landed = playTimelineReveal(quiz);
    if (landed !== undefined) playRoundVerdict(quiz, landed - 150);
  }
  if (action.type === "submit" && mapGame) {
    const landed = playCityReveal(quiz);
    if (landed !== undefined) playRoundVerdict(quiz, landed);
  }
  if (
    shapeGame &&
    (action.type === "name" || action.type === "skip") &&
    phase(sessions[mode].state) === "review"
  ) {
    const canvas = quiz.querySelector<HTMLCanvasElement>(".shape-canvas");
    const landed = canvas && shapeReveals.get(canvas)?.();
    if (landed) playRoundVerdict(quiz, landed - 150);
    return;
  }
  if (
    (action.type === "add" || action.type === "skip") &&
    phase(sessions[mode].state) === "review"
  ) {
    const panel = quiz.querySelector<HTMLElement>(".border-map");
    const paint = panel && routePainters.get(panel);
    const landed = paint && playBorderReveal(panel, paint);
    if (landed) playRoundVerdict(quiz, landed);
  }
}

// Each answered route map can repaint itself part-way along the route.
const routePainters = new WeakMap<HTMLElement, RoutePainter>();

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attrs))
    node.setAttribute(name, String(value));
  return node;
}

function marker(point: number[], type: string, radius = 3.1) {
  return svg("circle", {
    cx: point[0] + 180,
    cy: 90 - point[1],
    r: radius,
    class: `rot-pin ${type}`,
  });
}

// A view past either edge of the 0-360 world shows a copy of the land there.
const wrapShifts = [-360, 360] as const;
const wrapNeeded = (shift: number, left: number, width: number) =>
  shift < 0 ? left < 0 : left + width > 360;
function wrappedCopy(land: SVGElement, shift: number) {
  const copy = land.cloneNode(true) as SVGElement;
  copy.removeAttribute("id");
  copy.setAttribute("transform", `translate(${shift} 0)`);
  copy.setAttribute("data-map-wrap", String(shift));
  return copy;
}

function zoomToPins(
  map: SVGSVGElement,
  guess: Coordinate,
  [lon, lat]: Coordinate,
) {
  // Place the guess on the nearest copy of the world when the points straddle the date line.
  const guessLon = lon + ((guess[0] - lon + 540) % 360) - 180;
  const x1 = guessLon + 180,
    y1 = 90 - guess[1];
  const x2 = lon + 180,
    y2 = 90 - lat;
  const width = Math.max(
    12,
    Math.abs(x2 - x1) * 1.24,
    Math.abs(y2 - y1) * 2.48,
  );
  const height = width / 2;
  const left = (x1 + x2 - width) / 2;
  const top = (y1 + y2 - height) / 2;
  map.setAttribute("viewBox", `${left} ${top} ${width} ${height}`);
  map.classList.add("rot-zoomed");
  for (const shift of wrapShifts)
    if (wrapNeeded(shift, left, width))
      map.append(wrappedCopy(map.firstElementChild as SVGElement, shift));
  map.append(
    svg("line", { x1, y1, x2, y2, class: "rot-connector" }),
    marker([lon, lat], "answer", width / 115),
    marker([guessLon, guess[1]], "guess", width / 80),
  );
}

// Great-circle contours use the same spherical Earth radius as distanceKm.
function distanceRings(
  map: SVGSVGElement,
  target: Coordinate,
  distance: number,
) {
  if (!distance) return;
  const rad = Math.PI / 180,
    lat = target[1] * rad,
    lon = target[0] * rad;
  const rings = svg("g", {
    class: "rot-distance-rings",
    "aria-hidden": "true",
  });
  for (const fraction of [0.25, 0.5, 1]) {
    const km = distance * fraction,
      angular = km / EARTH_RADIUS_KM;
    let path = "",
      previous: number | undefined;
    for (let i = 0; i <= 360; i++) {
      const bearing = i * rad;
      const latitude = Math.asin(
        Math.sin(lat) * Math.cos(angular) +
          Math.cos(lat) * Math.sin(angular) * Math.cos(bearing),
      );
      const longitude =
        lon +
        Math.atan2(
          Math.sin(bearing) * Math.sin(angular) * Math.cos(lat),
          Math.cos(angular) - Math.sin(lat) * Math.sin(latitude),
        );
      const x =
        target[0] + ((longitude / rad - target[0] + 540) % 360) - 180 + 180;
      const y = 90 - latitude / rad;
      path += `${previous === undefined || Math.abs(x - previous) > 180 ? "M" : "L"}${x.toFixed(4)},${y.toFixed(4)}`;
      previous = x;
    }
    rings.append(
      svg("path", {
        d: path,
        "data-distance-km": km,
        class: "rot-distance-ring",
      }),
    );
  }
  map.insertBefore(rings, map.querySelector(".rot-connector"));
}

function coordinates([lon, lat]: number[], digits = 1) {
  return `${Math.abs(lat).toFixed(digits)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lon).toFixed(digits)}° ${lon < 0 ? "W" : "E"}`;
}

function drawMap(
  question: Place,
  state: RotState,
  reviewing: boolean,
  recap = false,
): Content {
  const [city, country, lon, lat] = question;
  const heading = element(
    "h2",
    reviewing ? `${city}, ${country}` : `Find ${city}`,
  );
  const map = svg("svg", {
    viewBox: "0 0 360 180",
    class: reviewing ? "rot-map rot-reviewing" : "rot-map rot-picking",
    role: "group",
    "aria-label": reviewing
      ? `Map answer showing your pin and ${city}. Arrow keys pan; plus and minus zoom.`
      : "World map. Arrow keys move the pin; hold Shift for finer adjustment.",
    tabindex: 0,
  });
  const geography = svg("g", { "aria-hidden": "true" });
  geography.id = `city-geography-${++mapSequence}`;
  geography.append(
    svg("path", {
      d: (data as Extract<RotData, { kind: "maprot" }>).land,
      class: "rot-land",
      "fill-rule": "evenodd",
    }),
  );
  map.append(geography);
  if (mapGeometry) {
    const outlines = svg("g", {
      class: "rot-country-outlines",
      transform: "translate(180 90)",
      "aria-hidden": "true",
    });
    for (const [, d] of mapGeometry.paths)
      outlines.append(
        svg("path", {
          d,
          class: "rot-country-outline",
          "fill-rule": "evenodd",
        }),
      );
    geography.append(outlines);
  }
  const labels = element("div", undefined, "rot-map-labels");
  labels.setAttribute("aria-hidden", "true");
  const surface = element("div", undefined, "rot-map-surface");
  surface.append(map, labels);
  const pinPiece = element(
    "div",
    undefined,
    `city-pin${reviewing ? " is-locked" : ""}`,
  );
  pinPiece.setAttribute("aria-hidden", "true");
  const pinLabel = element("span", "Your pin", "city-pin-label");
  const overviewMap = svg("svg", {
    viewBox: "0 0 360 180",
    "aria-hidden": "true",
  });
  overviewMap.append(svg("use", { href: `#${geography.id}` }));
  const viewport = svg("rect", { class: "city-overview-viewport" });
  overviewMap.append(viewport);
  const feedback = element("div", undefined, "rot-feedback");
  const guess = reviewing
    ? (state.answers[state.index] as Coordinate | null)
    : null;
  if (reviewing) {
    // Rush counts a pin within RUSH_PIN_KM; that is the only line the game draws.
    const km = guess ? scoreAnswer(kind, question, guess) : 0;
    const close = guess !== null && km <= RUSH_PIN_KM;
    const distance = `${number.format(km)} km away`;
    if (!recap)
      feedback.append(
        rushRound !== null
          ? roundVerdict(
              rushFeedback(close),
              guess ? distance : "",
              guess ? (close ? "hit" : "miss") : "plain",
              "rot-verdict",
            )
          : roundVerdict(distance, "", close ? "hit" : "plain", "rot-verdict"),
      );
    if (guess) {
      zoomToPins(map, guess, [lon, lat]);
      map.querySelector<SVGElement>(".rot-connector")!.dataset.km = String(km);
      distanceRings(map, [lon, lat], km);
      feedback.append(
        element(
          "p",
          `Your pin: ${coordinates(guess)}. ${city}, ${country}.`,
          "screen-reader-only",
        ),
      );
    } else {
      map.append(marker([lon, lat], "answer"));
      if (recap) feedback.append(element("p", `${city}, ${country}`));
    }
  }

  const pointLabel = element(
    "p",
    state.draft.length
      ? `Your pin: ${coordinates(state.draft as number[], 2)}`
      : "Tap the map to place a pin.",
    "rot-coordinate city-instruction",
  );
  pointLabel.setAttribute("role", "status");
  pointLabel.classList.toggle(
    "screen-reader-only",
    state.draft.length > 0 || reviewing,
  );
  const dialog = element("dialog", undefined, "rot-map-dialog");
  dialog.setAttribute("aria-label", reviewing ? "Map answer" : "Find the city");
  const header = element("div", undefined, "rot-map-dialog-heading");
  header.append(
    element("h2", reviewing ? `${city}, ${country}` : `Find ${city}`),
    button("Close", () => dialog.close()),
  );
  dialog.append(header);
  const inline = element("div"),
    editor = element("div", undefined, "rot-map-editor");
  const submit = button(
    "Check pin",
    () => {
      if (dialog.open) dialog.close();
      update({ type: "submit" });
    },
    "primary",
  );
  submit.disabled = !state.draft.length;
  let pin =
    !reviewing && state.draft.length
      ? marker(state.draft as number[], "guess")
      : null;
  if (pin) map.append(pin);
  const fitted = map.viewBox.baseVal;
  const initial = {
    zoom: 360 / fitted.width,
    center: { x: fitted.x + fitted.width / 2, y: fitted.y + fitted.height / 2 },
  };
  let zoom = reviewing ? initial.zoom : 2.4,
    center =
      !reviewing && state.draft.length
        ? { x: Number(state.draft[0]) + 180, y: 90 - Number(state.draft[1]) }
        : { ...initial.center };
  const maxZoom = reviewing ? 64 : 16;
  function viewSize(box = map.getBoundingClientRect()) {
    const aspect = box.width && box.height ? box.width / box.height : 2;
    const width = Math.max(360, 180 * aspect) / zoom;
    return { width, height: width / aspect };
  }
  let pendingPaint = 0;
  function renderView() {
    const { width, height } = viewSize();
    center.x = reviewing
      ? Math.max(-180, Math.min(540, center.x))
      : width >= 360
        ? 180
        : Math.max(width / 2, Math.min(360 - width / 2, center.x));
    center.y =
      height >= 180
        ? 90
        : Math.max(height / 2, Math.min(180 - height / 2, center.y));
    map.setAttribute(
      "viewBox",
      `${center.x - width / 2} ${center.y - height / 2} ${width} ${height}`,
    );
    if (!pendingPaint) {
      pendingPaint = requestAnimationFrame(() => {
        mapPaints.delete(pendingPaint);
        pendingPaint = 0;
        if (map.isConnected) paintView();
      });
      mapPaints.add(pendingPaint);
    }
  }
  function paintView() {
    const box = map.getBoundingClientRect();
    const { width, height } = viewSize(box);
    if (reviewing)
      for (const shift of wrapShifts) {
        const existing = map.querySelector(`[data-map-wrap="${shift}"]`);
        if (!wrapNeeded(shift, center.x - width / 2, width)) existing?.remove();
        else if (!existing)
          map.insertBefore(
            wrappedCopy(geography, shift),
            map.querySelector(".rot-distance-rings, .rot-connector, .rot-pin"),
          );
      }
    // The draft pin is one of these markers once it is on the map; the
    // city it is measured against is drawn larger.
    const unit = width / (box.width || 360);
    for (const marker of map.querySelectorAll(".rot-pin"))
      marker.setAttribute(
        "r",
        String((marker.classList.contains("answer") ? 7 : 5) * unit),
      );
    viewport.setAttribute("x", String(Math.max(0, center.x - width / 2)));
    viewport.setAttribute("y", String(Math.max(0, center.y - height / 2)));
    viewport.setAttribute(
      "width",
      String(
        Math.min(360, center.x + width / 2) - Math.max(0, center.x - width / 2),
      ),
    );
    viewport.setAttribute(
      "height",
      String(
        Math.min(180, center.y + height / 2) -
          Math.max(0, center.y - height / 2),
      ),
    );
    labels.replaceChildren();
    const matrix = map.getScreenCTM(),
      surfaceBox = surface.getBoundingClientRect();
    const screenPoint = (x: number, y: number) => {
      const point = matrix
        ? new DOMPoint(x, y).matrixTransform(matrix)
        : new DOMPoint();
      return { x: point.x - surfaceBox.x, y: point.y - surfaceBox.y };
    };
    const selected = reviewing
      ? guess
      : pin
        ? (sessions[mode].state.draft as number[])
        : null;
    if (selected?.length) {
      const point = screenPoint(
        reviewing
          ? Number(map.querySelector(".rot-pin.guess")?.getAttribute("cx"))
          : selected[0] + 180,
        90 - selected[1],
      );
      if (
        point.x >= 0 &&
        point.x <= surfaceBox.width &&
        point.y >= 0 &&
        point.y <= surfaceBox.height
      ) {
        pinPiece.style.left = `${point.x}px`;
        pinPiece.style.top = `${point.y}px`;
        pinLabel.style.left = `${point.x}px`;
        pinLabel.style.top = `${point.y}px`;
        labels.append(pinPiece, pinLabel);
        // Near a map control, the name goes above the pin, or is left off.
        const controls = [...surface.querySelectorAll("button")]
          .filter((node) => node.getClientRects().length && !node.hidden)
          .map((node) => node.getBoundingClientRect());
        const covered = () => {
          const box = pinLabel.getBoundingClientRect();
          return (
            box.top < surfaceBox.top ||
            box.bottom > surfaceBox.bottom ||
            controls.some(
              (rect) =>
                box.left < rect.right &&
                box.right > rect.left &&
                box.top < rect.bottom &&
                box.bottom > rect.top,
            )
          );
        };
        pinLabel.classList.remove("is-above");
        pinLabel.hidden = false;
        if (covered()) pinLabel.classList.add("is-above");
        if (covered()) pinLabel.hidden = true;
      }
    }
    clear.hidden = reviewing;
    clear.disabled = !pin;
    const blocked = [
      ...surface.querySelectorAll<HTMLElement>(
        "button, .city-pin, .city-pin-label",
      ),
    ]
      .filter((node) => node.getClientRects().length && !node.hidden)
      .map((node) => node.getBoundingClientRect());
    const labelGap = Number.parseFloat(designValue("--space-2"));
    const overlaps = (a: DOMRect, b: DOMRect) =>
      a.left < b.right + labelGap &&
      a.right + labelGap > b.left &&
      a.top < b.bottom + labelGap &&
      a.bottom + labelGap > b.top;
    const scale = width / (box.width || 360),
      font = Number.parseFloat(designValue("--font-size-12")) * scale;
    if (zoom >= (reviewing ? 2 : 4) && mapGeometry) {
      const occupied: { x: number; y: number; width: number }[] = [];
      const candidates: HTMLElement[] = [];
      for (const [id, [x, y]] of Object.entries(mapGeometry.anchors)) {
        const name = countryNames.get(id);
        if (!name) continue;
        const point = { x: x + 180, y: y + 90 },
          labelWidth = name.length * font * 0.52;
        if (
          reviewing &&
          Math.hypot(point.x - (lon + 180), point.y - (90 - lat)) < font * 5
        )
          continue;
        if (
          point.x - labelWidth / 2 < center.x - width / 2 ||
          point.x + labelWidth / 2 > center.x + width / 2 ||
          point.y - font < center.y - height / 2 ||
          point.y + font > center.y + height / 2
        )
          continue;
        if (
          occupied.some(
            (p) =>
              Math.abs(p.y - point.y) < font * 1.8 &&
              Math.abs(p.x - point.x) < (p.width + labelWidth) / 2 + font,
          )
        )
          continue;
        const label = element("span", name, "rot-country-label");
        const screen = screenPoint(point.x, point.y);
        label.style.left = `${screen.x}px`;
        label.style.top = `${screen.y}px`;
        labels.append(label);
        candidates.push(label);
        occupied.push({ ...point, width: labelWidth });
      }
      const bounds = candidates.map((label) => label.getBoundingClientRect());
      // Widths above are estimates; drop any label whose real box leaves the map.
      const outside = (rect: DOMRect) =>
        rect.left < surfaceBox.left ||
        rect.right > surfaceBox.right ||
        rect.top < surfaceBox.top ||
        rect.bottom > surfaceBox.bottom;
      candidates.forEach((label, index) => {
        if (
          outside(bounds[index]) ||
          blocked.some((rect) => overlaps(bounds[index], rect))
        )
          label.remove();
        else blocked.push(bounds[index]);
      });
    }
    if (reviewing) {
      const point = screenPoint(lon + 180, 90 - lat);
      if (
        point.x >= 0 &&
        point.x <= surfaceBox.width &&
        point.y >= 0 &&
        point.y <= surfaceBox.height
      ) {
        const label = element("span", city, "rot-city-label");
        labels.append(label);
        const size = label.getBoundingClientRect();
        const inset = Number.parseFloat(designValue("--space-2"));
        const clampX = (x: number) =>
          Math.max(inset, Math.min(surfaceBox.width - size.width - inset, x));
        const clampY = (y: number) =>
          Math.max(inset, Math.min(surfaceBox.height - size.height - inset, y));
        // Above-right of the answer first; otherwise the first corner that
        // leaves your pin, its label and the map controls readable.
        const spots = [
          [point.x + inset, point.y - size.height - inset],
          [point.x + inset, point.y + inset],
          [point.x - size.width - inset, point.y - size.height - inset],
          [point.x - size.width - inset, point.y + inset],
        ].map(([x, y]) => [clampX(x!), clampY(y!)] as const);
        const clear = spots.find(([x, y]) => {
          const rect = new DOMRect(
            surfaceBox.left + x,
            surfaceBox.top + y,
            size.width,
            size.height,
          );
          return !blocked.some((other) => overlaps(rect, other));
        });
        const [left, top] = clear ?? spots[0]!;
        label.style.left = `${left}px`;
        label.style.top = `${top}px`;
        // The answer's own name wins over any country name it would cover.
        const answer = label.getBoundingClientRect();
        for (const other of labels.querySelectorAll(".rot-country-label"))
          if (overlaps(other.getBoundingClientRect(), answer)) other.remove();
      }
    }
    // A country name that anything else sits on top of can't be read; drop it.
    // A map behind an open dialog is covered as a whole, so it keeps its names.
    const modal = document.querySelector("dialog[open]");
    for (const label of modal && !modal.contains(surface)
      ? []
      : labels.querySelectorAll(".rot-country-label")) {
      const box = label.getBoundingClientRect();
      if (!box.width) continue;
      const covered = [
        [box.left + 1, box.top + 1],
        [box.right - 1, box.top + 1],
        [box.left + 1, box.bottom - 1],
        [box.right - 1, box.bottom - 1],
      ].some(([x, y]) => {
        const top = document.elementFromPoint(x!, y!);
        return top !== null && top !== label && !label.contains(top);
      });
      if (covered) label.remove();
    }
    zoomIn.disabled = zoom >= maxZoom;
    zoomOut.disabled = zoom <= 1;
  }
  function setZoom(
    value: number,
    anchor?: { x: number; y: number },
    client?: { x: number; y: number },
  ) {
    zoom = Math.max(1, Math.min(maxZoom, value));
    if (anchor && client) {
      const box = map.getBoundingClientRect(),
        size = viewSize();
      center = {
        x:
          anchor.x -
          ((client.x - box.left - box.width / 2) * size.width) / box.width,
        y:
          anchor.y -
          ((client.y - box.top - box.height / 2) * size.height) / box.height,
      };
    } else if (pin)
      center = {
        x: Number(pin.getAttribute("cx")),
        y: Number(pin.getAttribute("cy")),
      };
    renderView();
  }
  const tools = element("div", undefined, "rot-map-tools");
  const zoomIn = button("Zoom in", () => setZoom(zoom * 2)),
    zoomOut = button("Zoom out", () => setZoom(zoom / 2));
  const reset = button(reviewing ? "Fit answer" : "Reset view", () => {
    zoom = initial.zoom;
    center = { ...initial.center };
    renderView();
  });
  const enlarge = button("Enlarge map", () => {
    window.frameElement?.classList.add("feed-map-expanded");
    dialog.append(editor);
    enlarge.hidden = true;
    dialog.showModal();
    renderView();
    map.focus({ preventScroll: true });
  });
  dialog.addEventListener("close", () => {
    window.frameElement?.classList.remove("feed-map-expanded");
    if (!inline.isConnected) return;
    inline.append(editor);
    enlarge.hidden = false;
    renderView();
    enlarge.focus({ preventScroll: true });
  });
  reset.classList.add("city-overview");
  reset.setAttribute("aria-label", reviewing ? "Fit answer" : "Reset view");
  reset.replaceChildren(
    overviewMap,
    element("span", reviewing ? "Fit answer" : "Reset view"),
  );
  enlarge.classList.add("city-expand");
  tools.append(zoomIn, zoomOut);
  surface.append(reset, tools, enlarge);
  const clear = button(
    "Clear pin",
    () => {
      if (!update({ type: "clear-position" }, false)) return;
      pin?.remove();
      pin = null;
      submit.disabled = true;
      pointLabel.textContent = "Tap the map to place a pin.";
      pointLabel.classList.remove("screen-reader-only");
      renderView();
      map.focus({ preventScroll: true });
    },
    "game-icon city-clear",
  );
  const actions = element("div", undefined, "rot-actions");
  actions.classList.add("city-commit");
  actions.append(clear, submit);
  editor.append(surface, ...(reviewing ? [feedback] : [pointLabel, actions]));
  inline.append(editor);
  const observer = new ResizeObserver(() => renderView());
  mapObservers.add(observer);
  observer.observe(map);

  function move(point: number[], follow = false, deferSave = false) {
    const bounded = point.map(
      (value, index) =>
        Math.round(
          Math.max(-[180, 90][index], Math.min([180, 90][index], value)) * 100,
        ) / 100,
    );
    if (!update({ type: "position", point: bounded }, false, deferSave)) return;
    pin?.remove();
    pin = marker(bounded, "guess");
    map.append(pin);
    pointLabel.textContent = `Your pin: ${coordinates(bounded, 2)}`;
    pointLabel.classList.add("screen-reader-only");
    submit.disabled = false;
    if (follow) center = { x: bounded[0] + 180, y: 90 - bounded[1] };
    renderView();
  }
  function locationAt(client: { x: number; y: number }) {
    const matrix = map.getScreenCTM();
    return matrix
      ? new DOMPoint(client.x, client.y).matrixTransform(matrix.inverse())
      : null;
  }
  type Point = { x: number; y: number };
  type Gesture =
    | {
        type: "drag";
        start: Point;
        center: Point;
        pin: boolean;
        moved: boolean;
      }
    | { type: "pinch"; distance: number; zoom: number; anchor: Point };
  const pointers = new Map<number, Point>();
  let gesture: Gesture | null = null;
  const midpoint = (a: Point, b: Point) => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  });
  const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  map.onpointerdown = (event) => {
    if (event.button !== 0) return;
    map.setPointerCapture(event.pointerId);
    map.focus({ preventScroll: true });
    const point = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, point);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()],
        anchor = locationAt(midpoint(a, b));
      if (anchor)
        gesture = {
          type: "pinch",
          distance: Math.max(1, distance(a, b)),
          zoom,
          anchor,
        };
    } else if (pointers.size === 1) {
      const matrix = map.getScreenCTM(),
        p =
          pin && matrix
            ? new DOMPoint(
                Number(pin.getAttribute("cx")),
                Number(pin.getAttribute("cy")),
              ).matrixTransform(matrix)
            : null;
      gesture = {
        type: "drag",
        start: point,
        center: { ...center },
        pin: !reviewing && !!p && distance(point, p) < 22,
        moved: false,
      };
    }
  };
  map.onpointermove = (event) => {
    if (!pointers.has(event.pointerId) || !gesture) return;
    const point = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, point);
    if (gesture.type === "pinch" && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      setZoom(
        (gesture.zoom * distance(a, b)) / gesture.distance,
        gesture.anchor,
        midpoint(a, b),
      );
    } else if (gesture.type === "drag") {
      if (distance(point, gesture.start) > 4) gesture.moved = true;
      if (!gesture.moved) return;
      if (gesture.pin) {
        const p = locationAt(point);
        if (p) move([p.x - 180, 90 - p.y], false, true);
      } else {
        const box = map.getBoundingClientRect(),
          size = viewSize();
        center = {
          x:
            gesture.center.x -
            ((point.x - gesture.start.x) * size.width) / box.width,
          y:
            gesture.center.y -
            ((point.y - gesture.start.y) * size.height) / box.height,
        };
        renderView();
      }
    }
  };
  function release(event: PointerEvent, cancelled = false) {
    if (!pointers.has(event.pointerId)) return;
    if (
      !reviewing &&
      !cancelled &&
      gesture?.type === "drag" &&
      !gesture.moved
    ) {
      const p = locationAt({ x: event.clientX, y: event.clientY });
      const edge = (2 * viewSize().width) / map.clientWidth;
      if (
        p &&
        p.x >= -edge &&
        p.x <= 360 + edge &&
        p.y >= -edge &&
        p.y <= 180 + edge
      )
        move([p.x - 180, 90 - p.y]);
    }
    flushPosition();
    pointers.delete(event.pointerId);
    gesture = null;
    if (map.hasPointerCapture(event.pointerId))
      map.releasePointerCapture(event.pointerId);
  }
  map.onpointerup = (event) => release(event);
  map.onpointercancel = (event) => release(event, true);
  map.onlostpointercapture = (event) => {
    flushPosition();
    pointers.delete(event.pointerId);
    gesture = null;
  };
  map.onwheel = (event) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    const client = { x: event.clientX, y: event.clientY },
      anchor = locationAt(client);
    if (anchor) setZoom(zoom * Math.exp(-event.deltaY * 0.01), anchor, client);
  };
  map.onkeydown = (event) => {
    if (reviewing) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        setZoom(zoom * 2);
        return;
      }
      if (event.key === "-") {
        event.preventDefault();
        setZoom(zoom / 2);
        return;
      }
      const direction = (
        {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        } as Record<string, number[]>
      )[event.key];
      if (direction) {
        event.preventDefault();
        const size = viewSize();
        center = {
          x: center.x + direction[0] * size.width * 0.1,
          y: center.y + direction[1] * size.height * 0.1,
        };
        renderView();
      }
      return;
    }
    const shift = (
      {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, 1],
        ArrowDown: [0, -1],
      } as Record<string, number[]>
    )[event.key];
    if (!Array.isArray(shift)) return;
    event.preventDefault();
    const point = sessions[mode].state.draft as number[];
    const step = (event.shiftKey ? 0.1 : 1) / zoom;
    move(
      shift.map(
        (direction, index) =>
          ((point[index] as number) ?? 0) + direction * step,
      ),
      true,
    );
  };
  return [heading, inline, dialog];
}

function drawTimeline(
  question: YearQuestion,
  state: RotState,
  reviewing: boolean,
  recap = false,
): Content {
  const { event, timeline } = question;
  const heading = element("h2", event[1], "rot-year-event");
  const board = element("div", undefined, "timeline-playfield");
  if (reviewing) {
    const slot = state.answers[state.index] as number | null;
    const correct = scoreAnswer(kind, question, slot) === 1;
    board.append(timelineReveal(event, timeline, slot));
    if (recap) return [heading, board];
    return [
      heading,
      roundVerdict(
        rushFeedback(correct),
        "",
        slot === null ? "plain" : correct ? "hit" : "miss",
        "rot-verdict",
      ),
      board,
    ];
  }
  board.setAttribute("role", "group");
  board.setAttribute("aria-label", "Choose when it happened");
  const list = element("ol", undefined, "rot-timeline timeline-choices");
  list.setAttribute("aria-label", "Timeline");
  const addEvent = ([year, description]: YearEvent) => {
    const row = element("li", undefined, "rot-event");
    const date = element("time", String(year));
    date.dateTime = String(year);
    row.append(date, element("span", description));
    list.append(row);
  };
  for (let slot = 0; slot <= timeline.length; slot++) {
    const earlier = timeline[slot - 1],
      later = timeline[slot];
    const label = !earlier
      ? `Before ${later[0]}`
      : !later
        ? `After ${earlier[0]}`
        : `Between ${earlier[0]} and ${later[0]}`;
    const choice = button(
      label,
      () => update({ type: "place", slot }),
      "choice rot-slot",
    );
    choice.dataset.answerColor = ["blue", "orange", "purple", "pink"][
      slot % 4
    ]!;
    const position = element("li", undefined, "rot-timeline-slot");
    position.append(choice);
    list.append(position);
    if (later) addEvent(later);
  }
  board.append(list);
  return [heading, board];
}

function drawBorderMap(
  start: string,
  target: string,
  guesses: string[],
  choose?: (id: string) => void,
  outcome?: "solved" | "shown",
) {
  if (!borderGeometry) return null;
  const { paths, anchors } = borderGeometry;
  const selected = new Set([start, ...guesses]);
  const points = [...selected, target].map((id) => anchors[id]);
  const xs = points.map(([x]) => x),
    ys = points.map(([, y]) => y);
  const west = Math.min(...xs),
    east = Math.max(...xs);
  const north = Math.min(...ys),
    south = Math.max(...ys);
  const width = Math.max(
    26,
    (east - west) * 1.4 + 12,
    (south - north) * 2.8 + 12,
  );
  const height = width / 2;
  const left = (west + east - width) / 2;
  const top = (north + south - height) / 2;
  const panel = element("div", undefined, "border-map");
  const map = element("canvas", undefined, "rot-map");
  map.width = 1440;
  map.height = 720;
  const context = map.getContext("2d")!;
  const scale = map.width / width;
  const paint = {
    border: designValue("--map-country-border"),
    selected: designValue("--map-country-selected"),
    target: designValue("--map-country-target"),
    country: designValue("--map-country"),
    // A route the game showed is blue; only a route you found is green.
    shown: designValue("--candy-blue"),
  };
  const route = [start, ...guesses];
  // While an answer walks in, countries you had already picked stay lit.
  const kept = new Set(outcome === "solved" ? route.slice(0, -1) : []);
  const painter: RoutePainter = (count) => {
    const lit = new Set([...kept, ...route.slice(0, count)]);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, map.width, map.height);
    context.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
    context.strokeStyle = paint.border;
    context.lineWidth =
      Number.parseFloat(designValue("--stroke-country-border")) / scale;
    for (const [id, path] of paths) {
      context.fillStyle = lit.has(id)
        ? outcome === "shown"
          ? paint.shown
          : paint.selected
        : id === target
          ? paint.target
          : paint.country;
      context.fill(path, "evenodd");
    }
    for (const [, path] of paths) context.stroke(path);
  };
  painter(route.length);
  const at = (id: string) => {
    const [x, y] = anchors[id];
    return [((x - left) / width) * 100, ((y - top) / height) * 100];
  };
  if (choose) {
    map.classList.add("border-selectable");
    map.setAttribute("role", "img");
    map.setAttribute(
      "aria-label",
      "Route map. Click a country to add it, or use Add a country below.",
    );
    map.onclick = (event) => {
      const rect = map.getBoundingClientRect();
      const x = ((event.clientX - rect.left) * map.width) / rect.width;
      const y = ((event.clientY - rect.top) * map.height) / rect.height;
      // Hit-test the same transformed paths used for painting the map.
      const hit = [...paths]
        .reverse()
        .find(([, path]) => context.isPointInPath(path, x, y, "evenodd"));
      if (hit) choose(hit[0]);
    };
  }
  panel.append(map);
  if (outcome) {
    // The route as one line through each country, on the map's 2:1 grid.
    const overlay = svg("svg", {
      viewBox: "0 0 200 100",
      preserveAspectRatio: "none",
      class: "border-route-layer",
      "aria-hidden": "true",
    });
    overlay.append(
      svg("polyline", {
        points: route
          .map((id) => {
            const [x, y] = at(id);
            return `${x * 2},${y}`;
          })
          .join(" "),
        class: "border-route",
      }),
    );
    panel.append(overlay);
    panel.dataset.route = outcome;
    routePainters.set(panel, painter);
  }
  for (const id of new Set([start, target, ...guesses])) {
    const [x] = anchors[id];
    const guessed = guesses.includes(id);
    const name = guessed ? borderGraph(data).get(id)!.name : undefined;
    const marker = element("span", undefined, "border-marker");
    marker.setAttribute("aria-hidden", "true");
    const [atX, atY] = at(id);
    marker.style.left = `${atX}%`;
    marker.style.top = `${atY}%`;
    if (outcome) marker.dataset.step = String(route.indexOf(id));
    marker.classList.toggle("border-destination", !selected.has(id));
    if (name) marker.title = name;
    if (id === guesses.at(-1)) {
      marker.append(element("span", name, "border-map-label"));
      marker.classList.toggle("border-label-left", x > left + width / 2);
    }
    panel.append(marker);
  }
  if (!choose) panel.setAttribute("aria-hidden", "true");
  return panel;
}

/**
 * The shared country search: typing a full, unambiguous name commits it;
 * Enter picks an exact or only match; matching names are buttons.
 * `countries` are the ones offered; `atlas` decides what a name means.
 */
function countryField(
  title: string,
  atlas: readonly Country[],
  offered: readonly Country[],
  pick: (country: Country) => void,
) {
  const label = element("label", title, "rot-search-label");
  label.htmlFor = "country-search";
  const input = element("input", undefined, "country-search");
  input.id = "country-search";
  input.type = "search";
  input.autocomplete = "off";
  input.spellcheck = false;
  const choices = element("div", undefined, "choices rot-choices");
  choices.setAttribute("role", "group");
  choices.setAttribute("aria-label", "Matching countries");
  const feedback = element("p", undefined, "rot-feedback");
  feedback.setAttribute("role", "status");
  feedback.id = "country-feedback";
  input.setAttribute("aria-describedby", feedback.id);
  const countries = [...offered].sort((a, b) => a.name.localeCompare(b.name));
  let matches: Country[] = [];
  let composing = false;
  input.addEventListener("compositionstart", () => {
    composing = true;
  });
  input.addEventListener("compositionend", () => {
    composing = false;
    search();
  });
  function search() {
    const query = input.value.trim();
    feedback.textContent = "";
    input.removeAttribute("aria-invalid");
    matches = searchCountries(countries, query);
    choices.replaceChildren(
      ...matches.map((country) =>
        button(country.name, () => pick(country), "choice"),
      ),
    );
    if (query && !matches.length) choices.append(element("p", "No matches"));
    const automatic = !composing && automaticCountryMatch(atlas, query);
    if (automatic && countries.includes(automatic)) pick(automatic);
  }
  input.oninput = search;
  input.onkeydown = (event) => {
    if (event.key !== "Enter" || composing || event.isComposing) return;
    event.preventDefault();
    const exactMatches = matches.filter((country) =>
      exactCountryMatch(country, input.value),
    );
    const exact = exactMatches.length === 1 ? exactMatches[0] : undefined;
    if (exact || matches.length === 1) pick(exact ?? matches[0]);
  };
  return { input, feedback, nodes: [label, input, feedback, choices] };
}

function drawBorders(
  question: string[],
  state: RotState,
  reviewing: boolean,
  recap = false,
): Content {
  const start = question[0],
    target = question.at(-1)!;
  const name = (id: string) => borderGraph(data).get(id)!.name;
  const heading = element("h2", `${name(start)} to ${name(target)}`);
  const chain = (countries: string[], title: string, route?: string) => {
    const list = element("ol", undefined, "rot-chain");
    list.setAttribute("aria-label", title);
    if (route) list.dataset.route = route;
    for (const country of countries) list.append(element("li", name(country)));
    return list;
  };
  if (reviewing) {
    const path = state.answers[state.index] as string[] | null;
    const best = question.length - 1;
    const correct = scoreAnswer(kind, question, path) === 1;
    const outcome = correct ? "solved" : "shown";
    const map = drawBorderMap(
      start,
      target,
      correct ? path! : question.slice(1),
      undefined,
      outcome,
    );
    const shortest = chain(
      correct ? [start, ...path!] : question,
      "Shortest route",
      outcome,
    );
    const borders = (count: number) =>
      `${count} border${count === 1 ? "" : "s"}`;
    // Rush counts a shown route as a miss unless the clock ran out.
    const said =
      rushRound !== null
        ? rushFeedback(correct)
        : correct
          ? "Correct"
          : path
            ? "Missed"
            : "Answer shown";
    const verdict = recap
      ? null
      : roundVerdict(
          said,
          path && !correct
            ? `${borders(path.length)}, shortest ${best}`
            : borders(best),
          correct ? "hit" : said === "Missed" ? "miss" : "plain",
          "rot-verdict",
        );
    if (!path || correct) return [heading, verdict, map, shortest];
    // A longer route sits above the shortest one for comparison.
    return [
      heading,
      verdict,
      map,
      element("p", "Your route", "rot-chain-label"),
      chain([start, ...path], "Your route"),
      element("p", "Shortest route", "rot-chain-label"),
      shortest,
    ];
  }

  const selected = [start, ...(state.draft as string[])];
  const last = selected.at(-1)!;
  const atlas = [...borderGraph(data).values()];
  const field = countryField(
    "Add a country",
    atlas,
    atlas.filter((country) => !selected.includes(country.id)),
    add,
  );
  const { input, feedback } = field;

  function add(country: Country) {
    if (!update({ type: "add", country: country.id })) {
      feedback.textContent = selected.includes(country.id)
        ? `${country.name} is already in your route.`
        : `${country.name} and ${name(last)} don’t share a land border in this game.`;
      input.setAttribute("aria-invalid", "true");
      input.focus({ preventScroll: true });
      feedback.scrollIntoView({ block: "nearest" });
    } else if (phase(sessions[mode].state) === "guess")
      document.querySelector<HTMLElement>("#country-search")!.focus();
  }

  const actions = element("div", undefined, "rot-actions");
  if (state.draft.length)
    actions.append(
      button("Undo last country", () => {
        update({ type: "undo" });
        document.querySelector<HTMLElement>("#country-search")!.focus();
      }),
    );
  actions.append(button("Show shortest route", () => update({ type: "skip" })));
  return [
    heading,
    drawBorderMap(start, target, state.draft as string[], (id) => {
      const country = atlas.find((country) => country.id === id);
      if (country) add(country);
    }),
    chain(selected, "Your route"),
    ...field.nodes,
    actions,
  ];
}

type ShapeView = { x: number; y: number; w: number; h: number };
const SHAPE_ASPECT = 4 / 3;
const shapePaths = new Map<string, Path2D>();
const shapeData = () => data as Extract<RotData, { kind: "shaperot" }>;
const shapePath = (d: string) => {
  let path = shapePaths.get(d);
  if (!path) shapePaths.set(d, (path = new Path2D(d)));
  return path;
};
function pathBounds(...paths: string[]) {
  const values = paths.flatMap((d) => d.match(/-?[\d.]+/g) ?? []).map(Number);
  const xs = values.filter((_, i) => i % 2 === 0),
    ys = values.filter((_, i) => i % 2 === 1);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}
// Fit a box into the canvas's 4:3 frame, with `room` times its size around it.
function frameAround(
  box: ReturnType<typeof pathBounds>,
  room: number,
  least = 0,
) {
  const w = Math.max(
    least,
    (box.right - box.left) * room,
    (box.bottom - box.top) * room * SHAPE_ASPECT,
  );
  const h = w / SHAPE_ASPECT;
  return {
    x: (box.left + box.right - w) / 2,
    y: (box.top + box.bottom - h) / 2,
    w,
    h,
  };
}

/**
 * One canvas draws the bare outline while you guess, then the same country on
 * the world map. The answer pulls back from the outline into its place.
 */
function drawShapeCanvas(
  question: ShapeRow,
  answer: { guess: string | null; correct: boolean } | null,
) {
  const [id, , near, remote] = question;
  const canvas = element("canvas", undefined, "shape-canvas");
  canvas.width = 1200;
  canvas.height = 900;
  canvas.setAttribute("role", "img");
  const context = canvas.getContext("2d")!;
  const outlineView = frameAround(pathBounds(near), 1.18);
  const missed =
    answer && !answer.correct && answer.guess
      ? shapeData().items.find(([country]) => country === answer.guess)
      : undefined;
  // A wrong guess stays in view when it is a near neighbour of the answer.
  const together = missed && pathBounds(near, missed[2]);
  const contextView =
    together && together.right - together.left < 90
      ? frameAround(together, 1.5, 30)
      : frameAround(pathBounds(near), 3.2, 30);
  const name = (country: string) =>
    shapeData().countries.find((c) => c.id === country)?.name ?? country;
  canvas.setAttribute(
    "aria-label",
    answer
      ? `Map showing ${name(id)}${missed ? ` and ${name(missed[0])}` : ""}`
      : "Country outline",
  );
  const paint = {
    outline: designValue("--candy-gold"),
    country: designValue("--map-country"),
    border: designValue("--map-country-border"),
    found: designValue("--map-country-selected"),
    shown: designValue("--candy-blue"),
    guess: designValue("--candy-red"),
    stroke: Number.parseFloat(designValue("--stroke-country-border")),
  };
  const world = answer ? shapeData().world.map(shapePath) : [];
  function draw(view: ShapeView, mapOpacity: number) {
    const scale = canvas.width / view.w;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.lineJoin = "round";
    context.lineWidth = paint.stroke / scale;
    const place = (shift: number) =>
      context.setTransform(
        scale,
        0,
        0,
        scale,
        (shift - view.x) * scale,
        -view.y * scale,
      );
    if (mapOpacity > 0) {
      context.globalAlpha = mapOpacity;
      context.fillStyle = paint.country;
      context.strokeStyle = paint.border;
      // Parts brought across the date line need the world copied beside them.
      for (const shift of [-360, 0, 360]) {
        if (view.x + view.w < shift - 180 || view.x > shift + 180) continue;
        place(shift);
        for (const path of world) {
          context.fill(path, "evenodd");
          context.stroke(path);
        }
      }
      context.globalAlpha = 1;
    }
    place(0);
    const highlight = (d: string, colour: string) => {
      if (!d) return;
      const path = shapePath(d);
      context.fillStyle = context.strokeStyle = colour;
      context.fill(path, "evenodd");
      // A matching edge closes hairline seams between map units.
      context.stroke(path);
    };
    if (missed) highlight(missed[2], paint.guess);
    const colour = !answer
      ? paint.outline
      : answer.correct
        ? paint.found
        : paint.shown;
    highlight(near, colour);
    if (answer) highlight(remote, colour);
  }
  draw(answer ? contextView : outlineView, answer ? 1 : 0);
  const reveal = () => {
    if (!answer || !revealMotionAllowed()) return 0;
    const duration = designDuration("--duration-reveal") + 300;
    const start = performance.now();
    const ease = (t: number) => 1 - (1 - t) ** 3;
    const frame = (now: number) => {
      if (!canvas.isConnected) return;
      const t = Math.min(1, (now - start) / duration),
        k = ease(t);
      const mix = (a: number, b: number) => a + (b - a) * k;
      draw(
        {
          x: mix(outlineView.x, contextView.x),
          y: mix(outlineView.y, contextView.y),
          w: mix(outlineView.w, contextView.w),
          h: mix(outlineView.h, contextView.h),
        },
        Math.min(1, t * 2),
      );
      if (t < 1) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    return duration;
  };
  shapeReveals.set(canvas, reveal);
  return canvas;
}
const shapeReveals = new WeakMap<HTMLCanvasElement, () => number>();

function drawShape(
  question: ShapeRow,
  state: RotState,
  reviewing: boolean,
  recap = false,
): Content {
  const { countries } = shapeData();
  const name = (id: string) => countries.find((c) => c.id === id)!.name;
  const [answerId] = question;
  if (reviewing) {
    const guess = state.answers[state.index] as string | null;
    const correct = scoreAnswer(kind, question, guess) === 1;
    const heading = element("h2", undefined, "shape-answer");
    const flag = element("img", undefined, "shape-flag");
    flag.src = `/games/flags/${answerId.toLowerCase()}.svg`;
    flag.alt = "";
    heading.append(flag, element("span", name(answerId)));
    const said =
      rushRound !== null
        ? rushFeedback(correct)
        : correct
          ? "Correct"
          : guess
            ? "Missed"
            : "Answer shown";
    const verdict = recap
      ? null
      : roundVerdict(
          said,
          guess && !correct ? `You said ${name(guess)}` : "",
          correct ? "hit" : guess ? "miss" : "plain",
          "rot-verdict",
        );
    return [heading, verdict, drawShapeCanvas(question, { guess, correct })];
  }
  const heading = element("h2", "Which country is this?");
  const field = countryField("Your answer", countries, countries, (country) =>
    update({ type: "name", country: country.id }),
  );
  const actions = element("div", undefined, "rot-actions");
  actions.append(button("Show answer", () => update({ type: "skip" })));
  return [heading, drawShapeCanvas(question, null), ...field.nodes, actions];
}

function questionReview(session: RotSession, scores: number[]) {
  const review = element("ol", undefined, "rot-recap");
  review.setAttribute("aria-label", "Review completed questions");
  session.questions.forEach((question, index) => {
    const row = element("li");
    const details = element("details");
    const title = shapeGame
      ? shapeData().countries.find(
          ({ id }) => id === (question as ShapeRow)[0],
        )!.name
      : mapGame
        ? (question as Place)[0]
        : yearGame
          ? (question as YearQuestion).event[1]
          : (question as string[])
              .filter((_, i, array) => i === 0 || i === array.length - 1)
              .map((id) => borderGraph(data).get(id)!.name)
              .join(" to ");
    const score = mapGame
      ? `${number.format(scores[index])} km away`
      : session.state.answers[index] === null
        ? "Answer shown"
        : scores[index]
          ? "Correct"
          : "Missed";
    const summary = element("summary");
    summary.append(
      element("span", title),
      element("span", score, "rot-recap-score"),
    );
    details.append(summary);
    // Render a review only when opened; keep the saved result and score read-only.
    details.ontoggle = () => {
      if (!details.open || details.childElementCount > 1) return;
      const state = { ...session.state, index };
      const content = shapeGame
        ? drawShape(question as ShapeRow, state, true, true)
        : mapGame
          ? drawMap(question as Place, state, true, true)
          : yearGame
            ? drawTimeline(question as YearQuestion, state, true, true)
            : drawBorders(question as string[], state, true, true);
      const panel = element("div", undefined, "rot-recap-detail");
      panel.append(
        ...content
          .slice(1)
          .filter((node): node is HTMLElement | SVGElement => node !== null),
      );
      if (mapGame)
        panel
          .querySelector(".rot-feedback")
          ?.classList.add("screen-reader-only");
      details.append(panel);
    };
    row.append(details);
    review.append(row);
  });
  const section = element("section", undefined, "rot-review");
  const heading = element("h3", "Review answers");
  heading.id = "review-title";
  section.setAttribute("aria-labelledby", heading.id);
  section.append(heading, review);
  return section;
}

function summary(session: RotSession): Content {
  const { scores, total } = scoreSet(
    kind,
    session.questions,
    session.state.answers,
  );
  const title = element(
    "h2",
    mapGame
      ? `${number.format(total)} km off`
      : `${total} out of ${roundCount}`,
  );
  const content: HTMLElement[] = [title];
  if (mode === "daily") {
    const rank = element("div", undefined, "daily-rank");
    showRank(
      rank,
      {
        game: kind,
        day,
        puzzle: rankingPuzzle(kind, session.questions),
        answers: session.state.answers,
      },
      total,
    );
    content.push(rank);
  }
  content.push(questionReview(session, scores));
  if (inFeed) return content;
  const actions = element("div", undefined, "rot-actions");
  const footer = element("div");
  if (mode === "daily") {
    const text = [
      `${gameName(kind)} ${day}`,
      mapGame ? `${title.textContent} across five cities` : title.textContent,
      mapGame
        ? scores.map((score) => `${number.format(score)} km`).join(" · ")
        : scores.map((score) => (score ? "🟩" : "⬛")).join(""),
      new URL(location.pathname, SHARE_ORIGIN).href,
    ].join("\n");
    const status = element("p", undefined, "rot-feedback");
    status.setAttribute("role", "status");
    actions.append(
      button("Copy results", () => void copyResults(text, status)),
    );
    if (!mapGame)
      actions.append(
        button(
          "Play practice",
          () => {
            selectMode("practice");
            document.querySelector<HTMLElement>("#round-title")?.focus();
          },
          "primary",
        ),
      );
    footer.append(actions, status);
  } else {
    actions.append(
      button(
        "New set",
        () => {
          sessions.practice = mountSession(
            practiceSlot(difficulty),
            practiceSeed(),
            difficulty,
          );
          write(practiceSlot(difficulty), sessions.practice.state);
          draw();
          document.querySelector<HTMLElement>("#round-title")?.focus();
        },
        "primary",
      ),
    );
    footer.append(actions);
  }
  return [...content, footer];
}

function hostIdle() {
  try {
    return !parent.document.querySelector("details[open], dialog[open]");
  } catch {
    return false;
  }
}

function draw() {
  flushPosition();
  window.frameElement?.classList.remove("feed-map-expanded");
  for (const paint of mapPaints) cancelAnimationFrame(paint);
  mapPaints.clear();
  for (const observer of mapObservers) observer.disconnect();
  mapObservers.clear();
  settings?.sync(difficulty, mode === "practice");
  for (const control of modes)
    control.setAttribute("aria-pressed", String(control.id === mode));
  const session = sessions[mode];
  const { state, questions } = session;
  const current = phase(state);
  const counter = element("div", undefined, "round-head rot-counter");
  if (current !== "complete")
    counter.append(
      element("p", `Question ${state.index + 1} of ${roundCount}`),
    );
  showGameProgress(
    rushRound === null && current !== "complete" ? counter : undefined,
  );
  const question = questions[state.index];
  const content =
    current === "complete"
      ? summary(session)
      : shapeGame
        ? drawShape(question as ShapeRow, state, current === "review")
        : mapGame
          ? drawMap(question as Place, state, current === "review")
          : yearGame
            ? drawTimeline(
                question as YearQuestion,
                state,
                current === "review",
              )
            : drawBorders(question as string[], state, current === "review");
  const heading = content[0]!;
  heading.id = "round-title";
  heading.tabIndex = -1;
  if (current === "review" && rushRound === null) {
    const next = element("div", undefined, "rot-actions");
    next.append(
      button(
        state.index === roundCount - 1 ? "See results" : "Next",
        () => update({ type: "next" }),
        "primary rot-next",
      ),
    );
    content.push(next);
  }
  quiz.replaceChildren(
    ...content.filter(
      (node): node is HTMLElement | SVGElement => node !== null,
    ),
  );
  // Rush's clock runs once the round is shown: with a keyboard, start typing
  // straight away, unless the Games menu or a dialog is open on the page.
  const answerField = document.querySelector<HTMLElement>("#country-search");
  if (
    shapeGame &&
    answerField &&
    rushRound !== null &&
    matchMedia("(pointer: fine)").matches
  ) {
    // A preloaded round waits hidden and inert until Rush shows it.
    const whenShown = () => {
      if (!answerField.isConnected) return;
      const host = frameElement as HTMLElement | null;
      if (host?.hidden || host?.inert) requestAnimationFrame(whenShown);
      else if (hostIdle()) answerField.focus({ preventScroll: true });
    };
    whenShown();
  }
  reportDaily(
    current === "complete" ? "complete" : "playing",
    current === "complete" ? heading.textContent : undefined,
    day,
    key(`daily:${day}`),
    dailySaved,
  );
}

async function start() {
  const geometry: Promise<BorderGeometry | null> | null =
    kind === "borderrot" || mapGame
      ? loadDataset<BorderGeometry>(
          `/games/data/${mapGame ? "map-geometry" : "border-map"}.json`,
        ).catch(() => null)
      : null;
  data = await loadDataset<RotData>(`/games/data/${kind}.json`, "rot");
  const rawGeometry = await geometry;
  if (mapGame && rawGeometry) {
    mapGeometry = rawGeometry;
    countryNames = new Map(rawGeometry.names);
  }
  borderGeometry =
    kind === "borderrot" && rawGeometry
      ? {
          ...rawGeometry,
          paths: rawGeometry.paths.map(([id, path]) => [id, new Path2D(path)]),
        }
      : null;
  if (rushRound !== null) {
    const seed = rushSeed(kind);
    const pool = puzzleDeck(kind, data, seed);
    const position = rushRound % pool.length;
    const index = position % roundCount;
    const question = makeSet(
      kind,
      data,
      seed,
      position - index,
      "standard",
      pool,
    )[index];
    const saved = readRushDraft<RotState>();
    sessions.daily = {
      questions: [question],
      state:
        saved?.index === 0 &&
        Array.isArray(saved.answers) &&
        !saved.answers.length
          ? restoreSession(kind, data, [question], saved, seed)
          : newSession(seed),
    };
    saveRushDraft(() => sessions.daily.state);
    onRushTimeout(() => {
      const session = sessions.daily;
      if (phase(session.state) !== "guess") return;
      session.state = { ...session.state, answers: [null] };
      draw();
    });
    draw();
    reportRush("ready");
    return;
  }
  await waitForFeedActivation();
  loadPractice = () => {
    const saved = read(practiceSlot(difficulty));
    const seed =
      typeof saved?.seed === "string" && saved.seed.length < 100
        ? saved.seed
        : practiceSeed();
    const session = mountSession(practiceSlot(difficulty), seed, difficulty);
    write(practiceSlot(difficulty), session.state);
    return session;
  };
  if (mode === "practice") sessions.practice = loadPractice();
  if ((yearGame || shapeGame) && !inFeed) {
    settings = practiceSettings(
      shapeGame
        ? {
            easy: "Well-known outlines.",
            standard: "",
            hard: "Smaller and less familiar countries.",
          }
        : {
            easy: "Broad eras.",
            standard: "",
            hard: "Nearby events.",
          },
      (next) => {
        if (next === difficulty) return;
        difficulty = next;
        write("difficulty", difficulty);
        sessions.practice = loadPractice();
        draw();
      },
    );
    quiz.before(settings.element);
  }
  resetDay();
  for (const control of modes)
    control.onclick = () => selectMode(control.id as Mode);
  watchDay(resetDay);
  draw();
}

start().catch(() => showStartupFailure(quiz));
