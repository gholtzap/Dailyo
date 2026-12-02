import { designDuration, designValue } from "../design.js";
import { revealMotionAllowed, playRoundVerdict } from "./round-verdict.js";

/**
 * A solved board crowns each region in turn, top row first: the crown pops
 * up and its region's squares bounce under it. Show answer instead sets the
 * crowns down quietly. Then the verdict stamps in. Static layout is final;
 * effects never fill forward.
 */
export function playCrownsFinish(root: ParentNode, solved: boolean) {
  if (!revealMotionAllowed()) return;
  const grid = root.querySelector<HTMLElement>(".crowns-grid");
  if (!grid) return;
  const spring = designValue("--ease-spring");
  const pop = designDuration("--duration-pop");
  const beat = solved ? 160 : 60;
  let last = 0;
  const crowns = [...grid.querySelectorAll<HTMLElement>(".crowns-crown")];
  for (const [n, crown] of crowns.entries()) {
    const delay = n * beat;
    crown.animate(
      solved
        ? [
            { opacity: 0, scale: ".2", rotate: "-20deg" },
            { opacity: 1, scale: "1.35", rotate: "8deg", offset: 0.5 },
            { opacity: 1, scale: "1", rotate: "0deg" },
          ]
        : [{ opacity: 0 }, { opacity: 1 }],
      {
        delay,
        duration: solved ? pop : designDuration("--duration-reward"),
        easing: solved ? spring : designValue("--ease-standard"),
        fill: "backwards",
      },
    );
    if (solved) {
      const cell = crown.closest(".puzzle-cell");
      const region = [...cell!.classList].find((c) => c.startsWith("region-"));
      for (const square of grid.querySelectorAll<HTMLElement>(`.${region}`))
        square.animate(
          [
            { translate: "0 0" },
            {
              translate: `0 calc(${designValue("--space-1")} * -1)`,
              offset: 0.4,
            },
            { translate: "0 0" },
          ],
          { delay: delay + pop * 0.3, duration: pop, easing: spring },
        );
    }
    last = delay + pop / 2;
  }
  playRoundVerdict(root, last);
}

/** Placement and a conflict stay tied to the square the player changed. */
export function playCrownPlacement(
  root: ParentNode,
  cell: number,
  crowned: boolean,
) {
  if (!revealMotionAllowed()) return;
  const square = root.querySelector<HTMLElement>(
    `.crowns-grid [data-cell="${cell}"]`,
  );
  const piece = square?.querySelector(
    crowned ? ".crowns-crown" : ".crowns-ruled-out",
  );
  piece?.animate(
    [
      { scale: ".65", rotate: "-12deg", opacity: 0.4 },
      { scale: "1.12", rotate: "3deg", opacity: 1, offset: 0.65 },
      { scale: "1", rotate: "0deg" },
    ],
    {
      duration: designDuration("--duration-pop"),
      easing: designValue("--ease-out"),
    },
  );
  if (square?.classList.contains("is-conflict"))
    root
      .querySelectorAll(".crowns-grid .is-conflict .crowns-crown")
      .forEach((crown) =>
        crown.animate(
          [
            { translate: "0 0" },
            { translate: `-${designValue("--space-1")} 0`, offset: 0.25 },
            { translate: `${designValue("--space-1")} 0`, offset: 0.65 },
            { translate: "0 0" },
          ],
          {
            duration: designDuration("--duration-feedback"),
            easing: designValue("--ease-out"),
          },
        ),
      );
}
