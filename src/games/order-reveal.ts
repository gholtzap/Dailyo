import { element as el } from "../dom.js";
import { designDuration, designValue } from "../design.js";
import { revealMotionAllowed } from "./round-verdict.js";

export type OrderCard = { id: string; name: string; value: number };

const ordinal = (n: number) =>
  `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;

/** How many cards the player left in their correct spot. */
export function cardsInPlace(cards: OrderCard[], order: string[]) {
  const sorted = [...cards].sort((x, y) => x.value - y.value);
  return order.filter((id, i) => sorted[i]?.id === id).length;
}

/**
 * The cards in their correct order. Each shows its real value, a bar sized to
 * that value on a shared scale, and where the player had put it.
 */
export function orderReveal(
  cards: OrderCard[],
  order: string[],
  valueText: (card: OrderCard) => string,
) {
  const sorted = [...cards].sort((x, y) => x.value - y.value);
  const values = sorted.map((card) => card.value);
  const low = values[0]!,
    high = values.at(-1)!;
  // Wide positive ranges (2 m against 0.002 km is fine; 1 byte against a
  // petabyte is not) read better on a ratio scale.
  const ratio = low > 0 && high / low > 100;
  const share = (value: number) =>
    high === low
      ? 1
      : ratio
        ? Math.log(value / low) / Math.log(high / low)
        : (value - low) / (high - low);
  const list = el("ol", undefined, "order-reveal");
  list.setAttribute("aria-label", "Correct order");
  for (const [index, card] of sorted.entries()) {
    const row = el("li", undefined, "order-reveal-card");
    row.dataset.id = card.id;
    const body = el("div", undefined, "order-reveal-body");
    body.append(el("span", card.name, "order-reveal-name"));
    const value = valueText(card);
    if (value) body.append(el("span", value, "order-reveal-value"));
    const bar = el("span", undefined, "order-reveal-bar");
    const fill = el("span", undefined, "order-reveal-fill");
    // Every card keeps a visible sliver, so the smallest still reads as a bar.
    fill.style.width = `${8 + share(card.value) * 92}%`;
    bar.append(fill);
    bar.setAttribute("aria-hidden", "true");
    body.append(bar);
    row.append(body);
    const placed = order.indexOf(card.id);
    if (placed >= 0) {
      const right = placed === index;
      row.dataset.placed = right ? "right" : "wrong";
      row.dataset.from = String(placed);
      row.append(
        el(
          "span",
          right ? "Spot on" : `Was ${ordinal(placed + 1)}`,
          "order-reveal-chip",
        ),
      );
    }
    list.append(row);
  }
  return list;
}

/**
 * Slide each card from the player's slot into its correct spot, then
 * mark it and grow its bar. Static layout is final; effects never fill forward.
 */
export function playOrderReveal(root: ParentNode) {
  if (!revealMotionAllowed()) return;
  const rows = [
    ...root.querySelectorAll<HTMLElement>(".order-reveal-card[data-id]"),
  ];
  if (!rows.length) return;
  const standard = designValue("--ease-standard");
  const spring = designValue("--ease-spring");
  const travel = designDuration("--duration-reveal");
  const land = 120 + travel;
  for (const [index, row] of rows.entries()) {
    // Cards are equal height, so the player's slot is another card's spot.
    const from = rows[Number(row.dataset.from)]?.getBoundingClientRect();
    const to = row.getBoundingClientRect();
    const moved = from && Math.abs(from.top - to.top) > 1;
    if (from)
      row.animate(
        moved
          ? [
              { translate: `0 ${from.top - to.top}px`, scale: "1" },
              { scale: "1.03", offset: 0.5 },
              { translate: "0 0", scale: "1" },
            ]
          : [{ translate: `0 ${from.top - to.top}px` }, { translate: "0 0" }],
        { delay: 120, duration: travel, easing: standard, fill: "backwards" },
      );
    // Lift moving cards above the ones they pass.
    if (moved)
      row.animate([{ zIndex: 2 }, { zIndex: 2 }], {
        duration: 120 + travel,
      });
    // The rank belongs to the slot, so it appears once the card arrives there.
    try {
      row.animate(
        [{ opacity: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 1 }],
        {
          pseudoElement: "::before",
          duration: land,
          fill: "backwards",
        },
      );
    } catch {
      // Browsers without pseudo-element animation keep the rank visible.
    }
    const chip = row.querySelector(".order-reveal-chip");
    chip?.animate(
      [
        { opacity: 0, scale: ".4" },
        { opacity: 1, scale: "1.12", offset: 0.6 },
        { opacity: 1, scale: "1" },
      ],
      {
        delay: land + index * 70,
        duration: designDuration("--duration-pop"),
        easing: spring,
        fill: "backwards",
      },
    );
    row
      .querySelector(".order-reveal-fill")
      ?.animate([{ scale: "0 1" }, { scale: "1 1" }], {
        delay: land + index * 70,
        duration: designDuration("--duration-feedback"),
        easing: designValue("--ease-snap"),
        fill: "backwards",
      });
  }
  return land + rows.length * 70;
}
