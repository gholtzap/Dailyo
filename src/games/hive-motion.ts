import { designDuration, designValue } from "../design.js";
import { revealMotionAllowed } from "./round-verdict.js";

export function snapshotHive(root: ParentNode) {
  return {
    entry: root.querySelector(".hive-entry")?.getBoundingClientRect(),
    letters: new Map(
      [...root.querySelectorAll<HTMLElement>(".hive-cell")].map((n) => [
        n.dataset.key!,
        n.getBoundingClientRect(),
      ]),
    ),
    rank: root.querySelector(".hive-rank")?.textContent,
    reached: root.querySelectorAll(".hive-step.is-reached").length,
  };
}
export function playHiveLetter(root: ParentNode, letter: string) {
  if (!revealMotionAllowed()) return;
  for (const node of [
    root.querySelector(`.hive-cell[data-key="${letter}"]`),
    root.querySelector(".hive-entry span:last-child"),
  ]) {
    if (!node) continue;
    for (const animation of node.getAnimations()) animation.cancel();
    node.animate(
      [{ scale: "1" }, { scale: "1.12", offset: 0.4 }, { scale: "1" }],
      {
        duration: designDuration("--duration-enter"),
        easing: designValue("--ease-out"),
      },
    );
  }
}
/** Decorative motion follows committed moves. Redraw/mode changes remove its
 * targets; it never delays input, saves or completion. Restores stay still. */
export function playHiveMove(
  root: ParentNode,
  before: ReturnType<typeof snapshotHive>,
  event: "shuffle" | "word",
  allLetters = false,
) {
  if (!revealMotionAllowed()) return;
  const duration = designDuration("--duration-turn");
  if (event === "shuffle") {
    for (const tile of root.querySelectorAll<HTMLElement>(
      ".hive-slot:not([data-slot='0']) .hive-cell",
    )) {
      const from = before.letters.get(tile.dataset.key!);
      if (!from) continue;
      const to = tile.getBoundingClientRect();
      tile.animate(
        [
          { translate: `${from.x - to.x}px ${from.y - to.y}px`, scale: ".92" },
          { translate: "0 0", scale: "1" },
        ],
        { duration, easing: designValue("--ease-standard") },
      );
    }
    return;
  }
  const found = root.querySelector<HTMLElement>(
    ".hive-found[open] .hive-words li.is-fresh, .hive-found:not([open]) .hive-latest",
  );
  if (found && before.entry) {
    const to = found.getBoundingClientRect();
    found.animate(
      [
        {
          translate: `${before.entry.x + before.entry.width / 2 - to.x - to.width / 2}px ${before.entry.y - to.y}px`,
          opacity: 0.3,
          scale: "1.2",
        },
        { translate: "0 0", opacity: 1, scale: "1" },
      ],
      {
        duration: designDuration("--duration-reveal"),
        easing: designValue("--ease-standard"),
      },
    );
  }
  [...root.querySelectorAll(".hive-step.is-reached")]
    .slice(before.reached)
    .forEach((step, i) =>
      step.animate(
        [{ scale: "1" }, { scale: "1.3", offset: 0.4 }, { scale: "1" }],
        {
          delay: i * designDuration("--duration-fast"),
          duration,
          easing: designValue("--ease-spring"),
        },
      ),
    );
  const rank = root.querySelector(".hive-rank");
  if (rank && rank.textContent !== before.rank)
    rank.animate(
      [{ color: designValue("--action"), scale: "1.12" }, { scale: "1" }],
      {
        duration: designDuration("--duration-reveal"),
        easing: designValue("--ease-spring"),
      },
    );
  if (allLetters)
    root.querySelectorAll(".hive-cell").forEach((cell, i) =>
      cell.animate(
        [
          { scale: "1" },
          {
            scale: "1.13",
            backgroundColor: designValue("--action"),
            color: designValue("--action-ink"),
            offset: 0.4,
          },
          { scale: "1" },
        ],
        {
          delay: (i * designDuration("--duration-fast")) / 2,
          duration: designDuration("--duration-pop"),
          easing: designValue("--ease-spring"),
        },
      ),
    );
}
