import { designDuration, designValue } from "../design.js";
import { revealMotionAllowed } from "../games/round-verdict.js";

/**
 * How one game frame hands over to the next:
 * - "round": the next question of the same game, dealt in from the side like
 *   the next card in a pile, while the answered one is swiped away.
 * - "game": a different game, rising onto the table while the finished one
 *   sinks away.
 */
export type FrameHandover = "round" | "game";

/**
 * Play the handover between two game frames, then run `settle` to hide or
 * remove the outgoing frame. Without motion (reduced motion, automated
 * audits, or no outgoing frame) `settle` runs at once, so callers keep one
 * code path. The outgoing frame stays inert and is pinned over its old place
 * while it leaves, so the page does not jump.
 */
export function handOver(
  outgoing: HTMLIFrameElement | null,
  incoming: HTMLIFrameElement,
  kind: FrameHandover,
  settle: () => void,
) {
  if (!outgoing || outgoing === incoming || !revealMotionAllowed()) {
    settle();
    return;
  }
  const box = outgoing.getBoundingClientRect();
  outgoing.inert = true;
  outgoing.classList.add("feed-leaving");
  // Pin the leaving frame to the screen where it was, above the arriving one,
  // so header changes for the next round can't shift it while it leaves.
  outgoing.style.top = `${box.top}px`;
  outgoing.style.left = `${box.left}px`;
  outgoing.style.width = `${box.width}px`;
  outgoing.style.height = `${box.height}px`;
  // A round is a quick swipe of one card; a new game clears the table first.
  const leaving = kind === "round" ? 420 : 280,
    arriving = 460,
    gap = kind === "round" ? 110 : 170;
  const easing = designValue("--ease-standard");
  // The leaving card stays solid for the first half of its move, so the
  // arriving one is revealed beneath it instead of ghosting through it.
  const leave =
    kind === "round"
      ? [
          { opacity: 1, translate: "0 0", rotate: "0deg", scale: "1" },
          {
            opacity: 1,
            translate: "-18% 0",
            rotate: "-2deg",
            scale: ".98",
            offset: 0.45,
          },
          {
            opacity: 0,
            translate: "-46% 0",
            rotate: "-5deg",
            scale: ".93",
          },
        ]
      : [
          { opacity: 1, translate: "0 0", scale: "1" },
          { opacity: 0, translate: "0 var(--space-8)", scale: ".92" },
        ];
  const arrive =
    kind === "round"
      ? [
          { opacity: 0, translate: "34% 0", rotate: "3deg", scale: ".96" },
          { opacity: 1, offset: 0.35 },
          { opacity: 1, translate: "0 0", rotate: "0deg", scale: "1" },
        ]
      : [
          { opacity: 0, translate: "0 var(--space-16)", scale: ".96" },
          { opacity: 1, offset: 0.4 },
          { opacity: 1, translate: "0 0", scale: "1" },
        ];
  const out = outgoing.animate(leave, {
    duration: leaving,
    easing:
      kind === "round" ? "cubic-bezier(.5,0,.75,0)" : "cubic-bezier(.4,0,1,1)",
    fill: "forwards",
  });
  incoming.animate(arrive, {
    delay: gap,
    duration: arriving,
    easing: kind === "round" ? easing : designValue("--ease-snap"),
    fill: "backwards",
  });
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    out.cancel();
    outgoing.classList.remove("feed-leaving");
    for (const side of ["top", "left", "width", "height"])
      outgoing.style.removeProperty(side);
    settle();
  };
  out.finished.then(finish, finish);
}

/** Roll a label over to its new text, like a scoreboard flap. */
export function rollLabel(label: HTMLElement, text: string) {
  if (label.textContent === text) return;
  label.textContent = text;
  if (!revealMotionAllowed()) return;
  label.animate(
    [
      { opacity: 0, translate: "0 60%", rotate: "x 70deg" },
      { opacity: 1, translate: "0 0", rotate: "x 0deg" },
    ],
    {
      duration: designDuration("--duration-feedback"),
      easing: designValue("--ease-spring"),
    },
  );
}
