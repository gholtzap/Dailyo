import { designDuration, designValue } from "../design.js";
import { revealMotionAllowed } from "./round-verdict.js";

/** Repaints the route map with the first `count` countries of the route lit. */
export type RoutePainter = (count: number) => void;

/**
 * Walk the route across the map one border at a time: the line runs from
 * country to country, each lights up as the line reaches it, and its name
 * pops in the list below. The static map is final; nothing fills forward.
 * Returns when the destination has lit.
 */
export function playBorderReveal(panel: HTMLElement, paint: RoutePainter) {
  const line = panel.querySelector<SVGPolylineElement>(".border-route");
  if (!line || !revealMotionAllowed()) return;
  const points = (line.getAttribute("points") ?? "")
    .trim()
    .split(/\s+/)
    .map((pair) => pair.split(",").map(Number));
  const borders = points.length - 1;
  if (borders < 1) return;
  // Long routes walk faster, so every route arrives before one second.
  const step = Math.min(140, 760 / borders);
  const start = 80;
  const end = start + borders * step;
  const walk = line.animate([{ opacity: 1 }, { opacity: 1 }], {
    delay: start,
    duration: end - start,
  });
  let lit = 0;
  const frame = () => {
    const progress =
      walk.effect?.getComputedTiming().progress ??
      (walk.playState === "finished" || Number(walk.currentTime) >= end
        ? 1
        : 0);
    const reached = progress * borders;
    const whole = Math.min(borders, Math.floor(reached + 1e-6));
    const shown = points.slice(0, whole + 1);
    if (whole < borders) {
      const [x1, y1] = points[whole]!,
        [x2, y2] = points[whole + 1]!;
      const part = reached - whole;
      shown.push([x1! + (x2! - x1!) * part, y1! + (y2! - y1!) * part]);
    }
    line.setAttribute("points", shown.map((p) => p.join(",")).join(" "));
    if (whole + 1 !== lit) paint((lit = whole + 1));
    if (walk.playState !== "finished" && line.isConnected)
      requestAnimationFrame(frame);
  };
  frame();
  // Each country's dot and name arrive with the line.
  const spring = designValue("--ease-spring");
  const pop = (target: Element, delay: number) =>
    target.animate(
      [
        { opacity: 0, scale: ".4" },
        { opacity: 1, scale: "1.2", offset: 0.6 },
        { opacity: 1, scale: "1" },
      ],
      {
        delay,
        duration: designDuration("--duration-pop"),
        easing: spring,
        fill: "backwards",
      },
    );
  for (const marker of panel.querySelectorAll<HTMLElement>(
    ".border-marker[data-step]",
  )) {
    const index = Number(marker.dataset.step);
    if (index > 0) pop(marker, start + index * step - 40);
  }
  const chips = panel.parentElement?.querySelectorAll(
    ".rot-chain[data-route] li",
  );
  chips?.forEach((chip, index) => {
    if (index > 0) pop(chip, start + index * step - 40);
  });
  return end;
}
