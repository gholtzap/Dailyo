import { designDuration, designValue } from "../design.js";
import { revealMotionAllowed, playRoundVerdict } from "./round-verdict.js";

/**
 * The last digit lights the Sudoku up one 2×3 box at a time, each box's
 * squares popping in turn; Show answer instead fades the missing digits in,
 * quietly. Then the verdict stamps in. Static layout is final; effects never
 * fill forward.
 */
export function playSudokuFinish(
  root: ParentNode,
  before: string[],
  solved: boolean,
) {
  if (!revealMotionAllowed()) return;
  const pop = designDuration("--duration-pop");
  let last = 0;
  for (const cell of root.querySelectorAll<HTMLElement>(
    ".sudoku-grid [data-cell]",
  )) {
    const i = Number(cell.dataset.cell);
    const row = Math.floor(i / 6),
      column = i % 6;
    if (solved) {
      const box = Math.floor(row / 2) * 2 + Math.floor(column / 3);
      const delay = box * 150 + ((row % 2) * 3 + (column % 3)) * 25;
      const given = cell.classList.contains("is-given");
      cell.animate(
        [
          {
            scale: "1",
            ...(given
              ? {}
              : { backgroundColor: designValue("--surface-raised") }),
          },
          { scale: given ? "1.06" : "1.14", offset: 0.35 },
          { scale: "1" },
        ],
        {
          delay,
          duration: pop,
          easing: designValue("--ease-spring"),
          fill: "backwards",
        },
      );
      last = Math.max(last, delay + pop / 2);
    } else if (before[i] !== cell.textContent) {
      const delay = i * 10;
      cell.animate(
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
