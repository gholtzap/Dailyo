import { designDuration, designValue } from "../design.js";
import { revealMotionAllowed, playRoundVerdict } from "./round-verdict.js";

/**
 * The crossword's last letter turns the grid green in a wave from the top
 * left, each square popping as it lands; Show answer instead fades the
 * missing letters in, quietly. Then the verdict stamps in. Static layout is
 * final; effects never fill forward.
 */
export function playCrosswordFinish(
  root: ParentNode,
  before: string[],
  solved: boolean,
) {
  if (!revealMotionAllowed()) return;
  const squares = [
    ...root.querySelectorAll<HTMLInputElement>(
      ".crossword-grid input[data-cell]",
    ),
  ];
  const step = 45;
  let last = 0;
  for (const square of squares) {
    const i = Number(square.dataset.cell);
    const wave = (Math.floor(i / 5) + (i % 5)) * step;
    if (solved) {
      square.animate(
        [
          { backgroundColor: designValue("--well"), scale: "1" },
          { scale: "1.14", offset: 0.35 },
          { scale: "1" },
        ],
        {
          delay: wave,
          duration: designDuration("--duration-pop"),
          easing: designValue("--ease-spring"),
          fill: "backwards",
        },
      );
      last = Math.max(last, wave + designDuration("--duration-pop") / 2);
    } else if (before[i] !== square.value) {
      const delay = (i % 25) * 12;
      square.animate(
        [{ color: "transparent" }, { color: designValue("--muted") }],
        {
          delay,
          duration: designDuration("--duration-reward"),
          easing: designValue("--ease-standard"),
          fill: "backwards",
        },
      );
      last = Math.max(last, delay);
    }
  }
  playRoundVerdict(root, last);
}

/** Filled clues get a neutral sweep: filling a word never promises correctness. */
export function playCrosswordEntry(
  root: ParentNode,
  before: string[],
  after: string[],
  clues: { cells: number[] }[],
  index: number,
) {
  if (!revealMotionAllowed()) return;
  const completed = clues.filter(
    (c) => c.cells.every((i) => after[i]) && !c.cells.every((i) => before[i]),
  );
  const cells = completed.length
    ? [...new Set(completed.flatMap((c) => c.cells))]
    : [index];
  cells.forEach((i, n) =>
    root
      .querySelector(`[data-cell="${i}"]`)
      ?.animate(
        [{ scale: "1" }, { scale: "1.07", offset: 0.4 }, { scale: "1" }],
        {
          delay: completed.length
            ? (n * designDuration("--duration-fast")) / 2
            : 0,
          duration: designDuration(
            completed.length ? "--duration-pop" : "--duration-enter",
          ),
          easing: designValue("--ease-out"),
        },
      ),
  );
}
