import { element as el } from "../dom.js";
import { designDuration, designValue } from "../design.js";
import { revealMotionAllowed } from "./round-verdict.js";
import type { YearEvent } from "./rot-types.js";

/**
 * The timeline with the event in its true place. A miss also marks the slot
 * the player chose, so both positions can be compared on the same line.
 */
export function timelineReveal(
  event: YearEvent,
  timeline: YearEvent[],
  slot: number | null,
) {
  const truth = timeline.filter(([year]) => year < event[0]).length;
  const list = el("ol", undefined, "rot-timeline timeline-result");
  list.setAttribute("aria-label", "Timeline");
  const row = ([year, description]: YearEvent) => {
    const item = el("li", undefined, "rot-event");
    const date = el("time", String(year));
    date.dateTime = String(year);
    item.append(date, el("span", description));
    return item;
  };
  const rows = timeline.map(row);
  const placed = row(event);
  placed.classList.add("highlight");
  placed.dataset.result =
    slot === null ? "unanswered" : slot === truth ? "right" : "wrong";
  rows.splice(truth, 0, placed);
  if (slot !== null && slot !== truth) {
    const pick = el("li", "Your pick", "timeline-pick");
    // Slots count gaps between the clues; the event row shifts later ones.
    rows.splice(slot + Number(slot > truth), 0, pick);
  }
  list.append(...rows);
  return list;
}

/**
 * The event drops into the slot the player chose; on a miss it then slides
 * along the line to its true place while the clues it passes make way.
 * Returns when it has landed. Static layout is final; nothing fills forward.
 */
export function playTimelineReveal(root: ParentNode) {
  const list = root.querySelector<HTMLElement>(".timeline-result");
  const card = list?.querySelector<HTMLElement>(".rot-event.highlight");
  if (!list || !card || !revealMotionAllowed()) return;
  const pick = list.querySelector<HTMLElement>(".timeline-pick");
  const rows = [...list.children] as HTMLElement[];
  const rest = rows.map((row) => row.getBoundingClientRect().top);
  // Measure the player's version: the event sitting where they put it.
  let start = rest;
  if (pick) {
    const home = document.createComment("");
    card.replaceWith(home);
    pick.before(card);
    pick.hidden = true;
    start = rows.map((row) => row.getBoundingClientRect().top);
    pick.hidden = false;
    home.replaceWith(card);
  }
  const spring = designValue("--ease-spring");
  const drop = designDuration("--duration-reward");
  const travel = designDuration("--duration-reveal");
  const depart = drop + 60;
  if (pick) {
    for (const [index, row] of rows.entries()) {
      const offset = start[index]! - rest[index]!;
      if (row === pick || Math.abs(offset) < 1) continue;
      row.animate([{ translate: `0 ${offset}px` }, { translate: "0 0" }], {
        delay: depart,
        duration: travel,
        easing: designValue("--ease-standard"),
        fill: "backwards",
      });
    }
    // The travelling event passes over the clues it overtakes.
    card.animate([{ zIndex: 1 }, { zIndex: 1 }], {
      duration: depart + travel,
    });
    pick.animate(
      [
        { opacity: 0, scale: ".9" },
        { opacity: 1, scale: "1" },
      ],
      {
        delay: depart + travel / 2,
        duration: drop,
        easing: spring,
        fill: "backwards",
      },
    );
  }
  // A right answer drops straight into its slot; a miss pops in where it was
  // put. The pop leaves translate alone so the slide above keeps its start.
  const fall = pick ? {} : { translate: "0 -12px" },
    land = pick ? {} : { translate: "0 0" };
  card.animate(
    [
      { opacity: 0, scale: ".7", ...fall },
      { opacity: 1, scale: "1.04", ...land, offset: 0.6 },
      { opacity: 1, scale: "1", ...land },
    ],
    { duration: drop, easing: spring, fill: "backwards" },
  );
  return pick ? depart + travel : drop;
}
