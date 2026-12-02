import { designDuration, designValue } from "../design.js";
import { revealMotionAllowed } from "./round-verdict.js";
import type { LetterMark } from "./boards/wordguess.js";

export function popGuessLetter(tile: HTMLElement) {
  for (const motion of tile.getAnimations()) motion.cancel();
  if (!revealMotionAllowed()) return;
  tile.animate(
    [{ scale: "1" }, { scale: "1.1", offset: 0.4 }, { scale: "1" }],
    {
      duration: designDuration("--duration-enter"),
      easing: designValue("--ease-out"),
    },
  );
}

async function animate(
  tile: HTMLElement,
  frames: Keyframe[],
  options: KeyframeAnimationOptions,
  signal: AbortSignal,
) {
  if (signal.aborted) return;
  const motion = tile.animate(frames, options);
  const cancel = () => motion.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    await motion.finished;
  } catch {
    // Changing puzzle cancels presentation; the accepted guess is already saved.
  } finally {
    signal.removeEventListener("abort", cancel);
    motion.cancel();
  }
}

/** Turn each tile edge-on, change its face, then open it. Only after the last
 * face lands does the keyboard change; a solved row then bounces in a wave. */
export async function revealGuess(
  row: HTMLElement,
  marks: LetterMark[],
  labels: Record<LetterMark, string>,
  solved: boolean,
  signal: AbortSignal,
  onRevealed: () => void,
) {
  const tiles = [...row.querySelectorAll<HTMLElement>(".wordguess-tile")];
  const moving = revealMotionAllowed();
  const half = designDuration("--duration-turn") / 2;
  const stagger = designDuration("--duration-enter");
  await Promise.all(
    tiles.map(async (tile, i) => {
      if (moving)
        await animate(
          tile,
          [{ transform: "rotateX(0deg)" }, { transform: "rotateX(90deg)" }],
          {
            delay: i * stagger,
            duration: half,
            easing: designValue("--ease-ease"),
          },
          signal,
        );
      if (signal.aborted) return;
      tile.dataset.mark = marks[i];
      tile.setAttribute(
        "aria-label",
        `${tile.textContent}, ${labels[marks[i]]}`,
      );
      if (moving)
        await animate(
          tile,
          [{ transform: "rotateX(-90deg)" }, { transform: "rotateX(0deg)" }],
          {
            duration: half,
            easing: designValue("--ease-ease"),
          },
          signal,
        );
    }),
  );
  if (signal.aborted) return;
  onRevealed();
  if (!solved || !moving) return;
  await Promise.all(
    tiles.map((tile, i) =>
      animate(
        tile,
        [
          { transform: "translateY(0)" },
          {
            transform: `translateY(-${designValue("--space-4")})`,
            offset: 0.35,
          },
          { transform: "translateY(0)", offset: 0.75 },
          {
            transform: `translateY(-${designValue("--space-1")})`,
            offset: 0.87,
          },
          { transform: "translateY(0)" },
        ],
        {
          delay: i * designDuration("--duration-fast"),
          duration: designDuration("--duration-feedback"),
          easing: designValue("--ease-out"),
        },
        signal,
      ),
    ),
  );
}
