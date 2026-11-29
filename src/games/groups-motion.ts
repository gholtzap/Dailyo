import { element as el } from "../dom.js";
import { designDuration, designValue } from "../design.js";
import { revealMotionAllowed, playRoundVerdict } from "./round-verdict.js";

/** Where each Groups tile sat before the player's action redrew the board. */
export type TileSnapshot = Map<
  string,
  { rect: DOMRect; text: string; picked: boolean }
>;

export function snapshotTiles(root: ParentNode): TileSnapshot {
  const tiles: TileSnapshot = new Map();
  for (const tile of root.querySelectorAll<HTMLElement>(
    ".group-word[data-cell]",
  ))
    tiles.set(tile.dataset.cell!, {
      rect: tile.getBoundingClientRect(),
      text: tile.textContent ?? "",
      picked: tile.classList.contains("is-picked"),
    });
  return tiles;
}

/**
 * Slide each group that just left the board into its category bar, one group
 * after another: its four tiles line up across the bar's row, then the bar
 * takes their place. Tiles still in play glide to their new squares. A solved
 * board then ripples, and the verdict stamps in.
 *
 * Static layout is final. The travelling tiles are decorative copies that
 * remove themselves; effects on real elements never fill forward.
 */
export function playGroupsMotion(
  root: ParentNode,
  before: TileSnapshot,
  finish: "solved" | "ended" | null,
) {
  const grid = root.querySelector<HTMLElement>(".groups-grid");
  if (!revealMotionAllowed() || !before.size || !grid) return;
  const standard = designValue("--ease-standard");
  const spring = designValue("--ease-spring");
  const travel = designDuration(
    finish ? "--duration-reveal" : "--duration-feedback",
  );
  const pop = designDuration("--duration-pop");
  const fade = designDuration("--duration-fast");
  // Groups the player did not find land on their own beats so each reads.
  const beat = travel * 0.6;
  const bars = [
    ...grid.querySelectorAll<HTMLElement>(".puzzle-found[data-group]"),
  ].filter((bar) =>
    [...bar.querySelectorAll<HTMLElement>("[data-tile]")].some((word) =>
      before.has(word.dataset.tile!),
    ),
  );
  const flight = el("div", undefined, "groups-flight");
  flight.setAttribute("aria-hidden", "true");
  grid.append(flight);
  const home = grid.getBoundingClientRect();
  const gap = Number.parseFloat(getComputedStyle(grid).columnGap) || 0;
  let landed = 0;
  for (const [group, bar] of bars.entries()) {
    const start = group * beat;
    const row = bar.getBoundingClientRect();
    const column = (row.width - gap * 3) / 4;
    const words = [...bar.querySelectorAll<HTMLElement>(".puzzle-found-word")];
    for (const [index, word] of words.entries()) {
      const from = before.get(word.dataset.tile!);
      if (!from) continue;
      // A copy of the tile, parked in its slot across the bar's row.
      const tile = el(
        "span",
        from.text,
        `puzzle-cell group-word groups-flight-tile${from.picked && finish !== "ended" ? " is-picked" : ""}`,
      );
      const left = row.left + index * (column + gap);
      tile.style.left = `${left - home.left}px`;
      tile.style.top = `${row.top - home.top}px`;
      tile.style.width = `${column}px`;
      tile.style.height = `${row.height}px`;
      flight.append(tile);
      const arrive = travel / (travel + fade);
      tile
        .animate(
          [
            {
              translate: `${from.rect.left - left}px ${from.rect.top - row.top}px`,
              opacity: 1,
              easing: standard,
            },
            { translate: "0 0", opacity: 1, offset: arrive },
            { translate: "0 0", opacity: 0 },
          ],
          {
            delay: start + index * 40,
            duration: travel + fade,
            fill: "backwards",
          },
        )
        .finished.finally(() => {
          tile.remove();
          if (!flight.childElementCount) flight.remove();
        });
    }
    // The bar takes over from the tiles as they settle into its row.
    const arrive = start + 3 * 40 + travel;
    bar.animate(
      [
        { opacity: 0, scale: ".97", easing: standard },
        { opacity: 1, scale: "1.03", offset: 0.35, easing: spring },
        { opacity: 1, scale: "1" },
      ],
      { delay: arrive - fade, duration: pop, fill: "backwards" },
    );
    landed = Math.max(landed, arrive + pop / 2);
  }
  if (!flight.childElementCount) flight.remove();
  // Tiles that stay in play slide to the squares the solved group freed.
  for (const tile of grid.querySelectorAll<HTMLElement>(
    ".group-word[data-cell]",
  )) {
    const from = before.get(tile.dataset.cell!);
    if (!from) continue;
    const to = tile.getBoundingClientRect();
    const dx = from.rect.left - to.left,
      dy = from.rect.top - to.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    tile.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], {
      delay: 80,
      duration: travel,
      easing: standard,
      fill: "backwards",
    });
  }
  if (finish === "solved") {
    // A ripple down the four finished bars.
    const all = grid.querySelectorAll<HTMLElement>(".puzzle-found");
    const lift = `calc(${designValue("--space-2")} * -1)`;
    for (const [index, bar] of all.entries())
      bar.animate(
        [
          { translate: "0 0" },
          { translate: `0 ${lift}`, scale: "1.02", offset: 0.4 },
          { translate: "0 0" },
        ],
        { delay: landed + index * 80, duration: pop, easing: spring },
      );
    landed += all.length * 80;
  }
  if (finish) playRoundVerdict(root, landed);
}
