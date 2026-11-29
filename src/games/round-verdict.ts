import { element as el } from "../dom.js";
import { designDuration, designValue, reducedMotion } from "../design.js";

/** How a round went: green, yellow, red, or no judgement (skipped or timed out). */
export type RoundTone = "hit" | "near" | "miss" | "plain";

/**
 * The live verdict that opens a round's result, such as "Too high" with
 * "$3.01 over". It is the focus target and the status announcement.
 */
export function roundVerdict(
  text: string,
  detail: string,
  tone: RoundTone,
  id = "visual-feedback",
) {
  const status = el("div", undefined, "round-verdict-row");
  status.setAttribute("role", "status");
  status.dataset.tone = tone;
  const verdict = el("p", text, "round-verdict");
  verdict.id = id;
  verdict.tabIndex = -1;
  status.append(verdict);
  if (detail) status.append(el("span", detail, "round-verdict-detail"));
  return status;
}

/** Reveal motion plays only after the player's own answer, never for audits or reduced motion. */
export function revealMotionAllowed() {
  return (
    !reducedMotion().matches &&
    !document.documentElement.hasAttribute("data-quiet-motion")
  );
}

/** Stamp the verdict in once the result it describes has landed. */
export function playRoundVerdict(root: ParentNode, delay: number) {
  root.querySelector(".round-verdict")?.animate(
    [
      { opacity: 0, scale: "1.6", rotate: "-4deg" },
      { opacity: 1, offset: 0.4 },
      { opacity: 1, scale: "1", rotate: "0deg" },
    ],
    {
      delay,
      duration: designDuration("--duration-reveal"),
      easing: designValue("--ease-spring"),
      fill: "backwards",
    },
  );
  root
    .querySelector(".round-verdict-detail")
    ?.animate([{ opacity: 0 }, { opacity: 1 }], {
      delay: delay + 220,
      duration: designDuration("--duration-reward"),
      easing: designValue("--ease-standard"),
      fill: "backwards",
    });
}
