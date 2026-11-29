import { designDuration, designValue } from "../design.js";
import { revealMotionAllowed, playRoundVerdict } from "./round-verdict.js";

/**
 * A solved path traces itself from the first checkpoint to the last: each
 * square turns green as the trace reaches it, and the link behind it follows.
 * Show answer instead draws the route quietly. Then the verdict stamps in.
 * Static layout is final; effects never fill forward.
 */
export function playPathFinish(root: ParentNode, solved: boolean) {
  if (!revealMotionAllowed()) return;
  const grid = root.querySelector<HTMLElement>(".path-grid");
  if (!grid) return;
  const cells = [...grid.querySelectorAll<HTMLElement>("[data-step]")];
  const step = new Map(
    cells.map((cell) => [Number(cell.dataset.cell), Number(cell.dataset.step)]),
  );
  const size = Math.round(
    Math.sqrt(grid.querySelectorAll("[data-cell]").length),
  );
  const beat = solved ? 36 : 14;
  const pop = designDuration("--duration-pop");
  const from = designValue(solved ? "--action" : "--surface-raised");
  const link = designValue(solved ? "--accent" : "--line");
  let last = 0;
  for (const cell of cells) {
    const i = Number(cell.dataset.cell);
    const delay = step.get(i)! * beat;
    cell.animate(
      solved
        ? [
            { backgroundColor: from, scale: "1" },
            // The colour flips early, so the trace reads as a crisp edge.
            {
              backgroundColor: designValue("--candy-green"),
              scale: "1.12",
              offset: 0.25,
            },
            { scale: "1" },
          ]
        : [{ backgroundColor: from }, {}],
      {
        delay,
        duration: solved ? pop : designDuration("--duration-reward"),
        easing: designValue(solved ? "--ease-spring" : "--ease-standard"),
        fill: "backwards",
      },
    );
    last = Math.max(last, delay + (solved ? pop / 2 : 0));
    for (const [pseudo, next] of [
      ["::after", i + 1],
      ["::before", i + size],
    ] as const) {
      if (
        !cell.classList.contains(
          pseudo === "::after" ? "connect-right" : "connect-down",
        )
      )
        continue;
      try {
        cell.animate([{ backgroundColor: link }, { backgroundColor: link }], {
          pseudoElement: pseudo,
          duration: Math.max(step.get(i)!, step.get(next) ?? 0) * beat,
          fill: "backwards",
        });
      } catch {
        // Browsers without pseudo-element animation show the finished link.
      }
    }
  }
  playRoundVerdict(root, last);
}
