// Game feel shared by every page: celebrate what the player just did.
// The layer is decorative only: it never changes game text, focus or state.

import { designDuration, designValue, reducedMotion } from "./design.js";

// Automated audits read the settled page; decorative motion would only obscure it.
if (navigator.webdriver) document.documentElement.dataset.quietMotion = "";
const quiet = {
  get matches() {
    return reducedMotion().matches || navigator.webdriver;
  },
};
const PIECES = 7;
let lastInput = -Infinity;
let layer: HTMLElement | null = null;

for (const type of ["pointerdown", "keydown"] as const)
  addEventListener(type, () => (lastInput = performance.now()), {
    capture: true,
    passive: true,
  });

/** Effects only follow the player's own input, never restored or replayed state. */
function playerCaused(window = 2500) {
  return !quiet.matches && performance.now() - lastInput < window;
}

function tidy() {
  if (layer && !layer.childElementCount) {
    layer.remove();
    layer = null;
  }
}

function fxLayer() {
  if (layer?.isConnected) return layer;
  layer = document.createElement("div");
  layer.className = "juice-layer";
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);
  return layer;
}

function centre(element: Element) {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2, box };
}

function confetti(from: Element, count = 28, power = 1) {
  if (quiet.matches) return;
  const { x, y } = centre(from);
  const host = fxLayer();
  for (let index = 0; index < count; index++) {
    const piece = document.createElement("i");
    piece.className = `juice-confetti is-${index % PIECES}`;
    host.append(piece);
    const angle = Math.random() * Math.PI * 2;
    const speed = (90 + Math.random() * 170) * power;
    const dx = Math.cos(angle) * speed;
    const dy = Math.sin(angle) * speed - 120 * power;
    const spin = 200 + Math.random() * 600;
    piece
      .animate(
        [
          {
            transform: `translate(${x}px, ${y}px) rotate(0deg) scale(.4)`,
            opacity: 1,
          },
          {
            transform: `translate(${x + dx}px, ${y + dy}px) rotate(${spin / 2}deg) scale(1)`,
            opacity: 1,
            offset: 0.4,
          },
          {
            transform: `translate(${x + dx * 1.15}px, ${y + dy + 320}px) rotate(${spin}deg) scale(.8)`,
            opacity: 0,
          },
        ],
        {
          duration: 1100 + Math.random() * 500,
          easing: designValue("--ease-burst"),
          fill: "forwards",
        },
      )
      .finished.finally(() => {
        piece.remove();
        tidy();
      });
  }
}

function cheer(
  from: Element,
  word: string,
  tone: "good" | "bad" = "good",
) {
  if (quiet.matches) return;
  const { x, box } = centre(from);
  const toast = document.createElement("div");
  toast.className = `juice-toast is-${tone}`;
  toast.textContent = word;
  fxLayer().append(toast);
  const top = Math.max(box.top - 12, 24);
  toast
    .animate(
      [
        {
          transform: `translate(${x}px, ${top}px) translate(-50%, -50%) rotate(-5deg) scale(0)`,
        },
        {
          transform: `translate(${x}px, ${top}px) translate(-50%, -50%) rotate(-5deg) scale(1.15)`,
          offset: 0.25,
        },
        {
          transform: `translate(${x}px, ${top}px) translate(-50%, -50%) rotate(-5deg) scale(1)`,
          opacity: 1,
          offset: 0.75,
        },
        {
          transform: `translate(${x}px, ${top - 40}px) translate(-50%, -50%) rotate(-5deg) scale(.9)`,
          opacity: 0,
        },
      ],
      {
        duration: designDuration("--duration-celebrate"),
        easing: designValue("--ease-spring"),
        fill: "forwards",
      },
    )
    .finished.finally(() => {
      toast.remove();
      tidy();
    });
}

function buzz(pattern: number | number[]) {
  if (!quiet.matches) navigator.vibrate?.(pattern);
}

const praise = ["Nice!", "Great!", "Yes!", "Boom!", "Sweet!"];
let run = 0;

function rightAnswer(element: Element) {
  run++;
  confetti(element, 26);
  cheer(
    element,
    run >= 3
      ? `${run} in a row!`
      : praise[Math.floor(Math.random() * praise.length)],
  );
  buzz(12);
}

function wrongAnswer(element: Element) {
  if (run >= 3) cheer(element, "Streak lost", "bad");
  run = 0;
  buzz([30, 40, 30]);
}

function celebrateResult(element: Element) {
  const tier = element
    .closest("[data-score-tier]")
    ?.getAttribute("data-score-tier");
  const big = tier === "perfect" || tier === "great";
  confetti(element, big ? 70 : 36, big ? 1.4 : 1);
  if (big) setTimeout(() => confetti(element, 40, 1.2), 380);
  buzz([15, 60, 15]);
}

const RIGHT =
  ".choice.correct, .puzzle-cell.letter-right, .progress-dot.correct";
const WRONG = ".choice.wrong, .progress-dot.incorrect";
const RESULT =
  ".result-score, #rush-score, .recap-streak, .result > h2:first-child";
const seen = new WeakMap<Element, number>();
const fresh = (element: Element) =>
  performance.now() - (seen.get(element) ?? -Infinity) > 3000;

let pending: { right?: Element; wrong?: Element } | null = null;
let lastVerdict = -Infinity;

/** One verdict per answer: a revealed correct option next to a wrong pick is still a miss. */
function queue(kind: "right" | "wrong", element: Element) {
  if (!pending) {
    pending = {};
    setTimeout(() => {
      const { right, wrong } = pending ?? {};
      pending = null;
      if (performance.now() - lastVerdict < 600) return;
      lastVerdict = performance.now();
      if (wrong) wrongAnswer(wrong);
      else if (right) rightAnswer(right);
    }, 60);
  }
  // Prefer the answer piece over the progress dot that mirrors it.
  const current = pending[kind];
  if (!current || current.matches(".progress-dot")) pending[kind] = element;
}

function inspect(element: Element) {
  if (!fresh(element)) return;
  if (element.matches(RESULT)) {
    // Results follow a whole game, so any input during the session counts.
    if (
      !playerCaused(180000) ||
      element.checkVisibility?.() === false ||
      !element.textContent?.trim()
    )
      return;
    seen.set(element, performance.now());
    requestAnimationFrame(() => celebrateResult(element));
    return;
  }
  if (!playerCaused()) return;
  if (element.matches(WRONG)) {
    seen.set(element, performance.now());
    queue("wrong", element);
  } else if (element.matches(RIGHT)) {
    seen.set(element, performance.now());
    queue("right", element);
  }
}

const PIECES_WITH_STATE =
  ".choice.correct, .choice.wrong, .puzzle-cell.letter-right";
const STATES = /\b(?:correct|wrong|incorrect|letter-right)\b/;

new MutationObserver((records) => {
  for (const record of records) {
    const target = record.target;
    if (!(target instanceof Element)) continue;
    if (record.type === "attributes" && record.attributeName === "class") {
      // Only a piece that just changed state counts; re-rendered history does not.
      if (!STATES.test(record.oldValue ?? "")) inspect(target);
      if (target.matches(RESULT)) inspect(target);
    } else if (record.type === "attributes") {
      target.querySelectorAll(RESULT).forEach(inspect);
      if (target.matches(RESULT)) inspect(target);
    } else {
      if (target.matches(RESULT)) inspect(target);
      for (const node of record.addedNodes)
        if (node instanceof Element) {
          // Games may redraw answer pieces with their verdict; progress history is not an answer.
          const pieces = [
            node,
            ...node.querySelectorAll(`${RESULT}, ${PIECES_WITH_STATE}`),
          ];
          for (const piece of pieces)
            if (piece.matches(RESULT) || piece.matches(PIECES_WITH_STATE))
              inspect(piece);
        }
    }
  }
}).observe(document.documentElement, {
  subtree: true,
  childList: true,
  attributes: true,
  attributeOldValue: true,
  attributeFilter: ["class", "hidden"],
});
