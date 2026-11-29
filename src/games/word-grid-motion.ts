import { designDuration, designValue } from "../design.js";
import { revealMotionAllowed, playRoundVerdict } from "./round-verdict.js";

/** Where the two tiles of a swap sat before the board redrew. */
export type SwapSnapshot = {
  cells: [number, number];
  rects: [DOMRect, DOMRect];
};

export function snapshotSwap(
  root: ParentNode,
  a: number,
  b: number,
): SwapSnapshot | null {
  const box = (i: number) =>
    root
      .querySelector(`.word-grid [data-cell="${i}"]`)
      ?.getBoundingClientRect();
  const first = box(a),
    second = box(b);
  return first && second ? { cells: [a, b], rects: [first, second] } : null;
}

/** The six words, as cell lists: three across, then three down. */
function words() {
  const across = [0, 1, 2].map((row) =>
    Array.from({ length: 5 }, (_, c) => row * 10 + c),
  );
  const down = [0, 1, 2].map((col) =>
    Array.from({ length: 5 }, (_, r) => r * 5 + col * 2),
  );
  return [...across, ...down];
}

/**
 * The two swapped tiles trade places, lifting as they pass. A tile that
 * lands on its letter pops; one that doesn't settles with a small bump.
 * Solving then runs a bounce through the six words, and the verdict stamps
 * in. Show answer instead fades the moved letters in. Static layout is
 * final; effects never fill forward.
 */
export function playWordGrid(
  root: ParentNode,
  swap: SwapSnapshot | null,
  finish: "solved" | "ended" | "revealed" | null,
  before: string[],
) {
  if (!revealMotionAllowed()) return;
  const cell = (i: number) =>
    root.querySelector<HTMLElement>(`.word-grid [data-cell="${i}"]`);
  const spring = designValue("--ease-spring");
  const pop = designDuration("--duration-pop");
  const travel = designDuration("--duration-connect");
  let landed = 0;
  if (swap) {
    for (const [n, i] of swap.cells.entries()) {
      const tile = cell(i);
      if (!tile) continue;
      const from = swap.rects[1 - n]!,
        to = tile.getBoundingClientRect();
      tile.animate(
        [
          {
            translate: `${from.left - to.left}px ${from.top - to.top}px`,
            scale: "1",
            zIndex: 2,
          },
          { scale: "1.12", zIndex: 2, offset: 0.5 },
          { translate: "0 0", scale: "1", zIndex: 2 },
        ],
        {
          duration: travel,
          easing: designValue("--ease-standard"),
          fill: "backwards",
        },
      );
      const right = tile.classList.contains("letter-right");
      tile.animate(
        right
          ? [{ scale: "1" }, { scale: "1.16", offset: 0.35 }, { scale: "1" }]
          : [{ scale: ".92" }, { scale: "1" }],
        {
          delay: travel,
          duration: right ? pop : designDuration("--duration-reward"),
          easing: spring,
        },
      );
    }
    landed = travel;
  }
  if (finish === "solved") {
    for (const [w, word] of words().entries())
      for (const [k, i] of word.entries())
        cell(i)?.animate(
          [
            { translate: "0 0" },
            {
              translate: `0 calc(${designValue("--space-2")} * -1)`,
              offset: 0.4,
            },
            { translate: "0 0" },
          ],
          {
            delay: landed + 120 + w * 110 + k * 25,
            duration: pop,
            easing: spring,
          },
        );
    landed += 120 + 6 * 110;
  }
  if (finish === "revealed")
    for (const tile of root.querySelectorAll<HTMLElement>(
      ".word-grid [data-cell]",
    )) {
      const i = Number(tile.dataset.cell);
      if (before[i] === tile.dataset.value) continue;
      tile.animate([{ color: "transparent" }, {}], {
        delay: i * 12,
        duration: designDuration("--duration-reward"),
        easing: designValue("--ease-standard"),
        fill: "backwards",
      });
      landed = Math.max(landed, i * 12);
    }
  if (finish) playRoundVerdict(root, landed);
}
