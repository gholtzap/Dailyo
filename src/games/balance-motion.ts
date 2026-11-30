import { designDuration, designValue } from "../design.js";
import { revealMotionAllowed, playRoundVerdict } from "./round-verdict.js";

/**
 * A solved board ripples from the top-left corner: each symbol pops in turn
 * along the diagonals. Show answer instead fades the missing symbols in,
 * quietly. Then the verdict stamps in. Static layout is final; effects never
 * fill forward.
 */
export function playBalanceFinish(
  root: ParentNode,
  before: string[],
  solved: boolean,
) {
  if (!revealMotionAllowed()) return;
  const pop = designDuration("--duration-pop");
  let last = 0;
  for (const cell of root.querySelectorAll<HTMLElement>(
    ".balance-grid [data-cell]",
  )) {
    const i = Number(cell.dataset.cell);
    const symbol = cell.querySelector<HTMLElement>(".balance-symbol");
    if (!symbol) continue;
    if (solved) {
      const delay = (Math.floor(i / 6) + (i % 6)) * 45;
      symbol.animate(
        [{ scale: "1" }, { scale: "1.3", offset: 0.35 }, { scale: "1" }],
        {
          delay,
          duration: pop,
          easing: designValue("--ease-spring"),
          fill: "backwards",
        },
      );
      last = Math.max(last, delay + pop / 2);
    } else if (!before[i]) {
      const delay = i * 10;
      symbol.animate([{ opacity: 0 }, { opacity: 1 }], {
        delay,
        duration: designDuration("--duration-reward"),
        easing: designValue("--ease-standard"),
        fill: "backwards",
      });
      last = Math.max(last, delay);
    }
  }
  playRoundVerdict(root, last);
}
