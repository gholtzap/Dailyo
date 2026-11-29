import { element as el } from "../dom.js";
import { designDuration, designValue } from "../design.js";
import { revealMotionAllowed } from "./round-verdict.js";

/**
 * A word ladder as rungs of letter tiles, top to bottom. The letter each word
 * changed from the one above is marked, so every step can be read at a glance.
 * A ladder you climbed is green; one the game showed is blue.
 */
export function ladderClimb(
  words: string[],
  label: string,
  route: "solved" | "shown",
) {
  const ladder = el("ol", undefined, "ladder-climb");
  ladder.setAttribute("aria-label", label);
  ladder.dataset.route = route;
  words.forEach((word, index) => {
    const rung = el("li", undefined, "ladder-rung");
    // The word is read as a word; the tiles are only its picture.
    rung.setAttribute("aria-label", word.toUpperCase());
    const bar = el("span", undefined, "ladder-rung-bar");
    bar.setAttribute("aria-hidden", "true");
    rung.append(bar);
    const above = words[index - 1];
    [...word.toUpperCase()].forEach((letter, at) => {
      const tile = el("span", letter, "ladder-tile");
      tile.setAttribute("aria-hidden", "true");
      if (above && above[at] !== word[at]) {
        tile.classList.add("is-changed");
        // The letter it replaced, shown on the tile's back while it flips.
        tile.append(el("span", above[at]!.toUpperCase(), "ladder-tile-back"));
      }
      rung.append(tile);
    });
    ladder.append(rung);
  });
  return ladder;
}

/**
 * Climb down the ladder one rung at a time, each changed letter flipping over
 * as its rung lands. Static layout is final; nothing fills forward. Returns
 * when the last rung has landed.
 */
export function playLadderClimb(root: ParentNode) {
  const rungs = [...root.querySelectorAll<HTMLElement>(".ladder-rung")];
  if (!rungs.length || !revealMotionAllowed()) return;
  // Long ladders climb faster, so every ladder lands within a second.
  const step = Math.min(110, 640 / rungs.length);
  const drop = designDuration("--duration-reward");
  rungs.forEach((rung, index) => {
    const delay = 60 + index * step;
    rung.animate(
      [
        { opacity: 0, translate: "0 calc(var(--space-3) * -1)" },
        { opacity: 1, translate: "0 0" },
      ],
      {
        delay,
        duration: drop,
        easing: designValue("--ease-snap"),
        fill: "backwards",
      },
    );
    // Each changed tile turns over from the letter above to its new letter.
    for (const tile of rung.querySelectorAll(".is-changed")) {
      const flip = {
        delay: delay + drop * 0.6,
        duration: designDuration("--duration-pop"),
        // Both halves share one easing, so the letters swap edge-on.
        easing: designValue("--ease-standard"),
        fill: "backwards" as const,
      };
      tile.animate(
        [
          { rotate: "x 0deg" },
          { rotate: "x 90deg", offset: 0.45 },
          { rotate: "x 0deg" },
        ],
        flip,
      );
      tile
        .querySelector(".ladder-tile-back")
        ?.animate(
          [
            { visibility: "visible" },
            { visibility: "visible", offset: 0.45 },
            { visibility: "hidden", offset: 0.45 },
            { visibility: "hidden" },
          ],
          flip,
        );
    }
  });
  return (
    60 +
    (rungs.length - 1) * step +
    drop * 0.6 +
    designDuration("--duration-pop")
  );
}
