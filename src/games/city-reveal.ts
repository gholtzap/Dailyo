import { element as el } from "../dom.js";
import { designDuration, designValue } from "../design.js";
import { revealMotionAllowed } from "./round-verdict.js";

const number = new Intl.NumberFormat("en");

// Milliseconds from the moment the pin is checked. Rush moves on 2.4 s after
// a miss, so the answer lands well before one second.
const STEPS = { draw: 120, drawFor: 640 };

/**
 * Draw the dotted line from the player's pin to the city, counting the
 * kilometres as it goes, then land the city and its distance rings. The
 * static map is final; nothing fills forward and the counter is removed.
 * Returns when the city has landed.
 */
export function playCityReveal(root: ParentNode) {
  const map = root.querySelector<SVGSVGElement>(".rot-map.rot-reviewing");
  const line = map?.querySelector<SVGLineElement>(".rot-connector");
  const surface = map?.closest<HTMLElement>(".rot-map-surface");
  if (!map || !line || !surface || !revealMotionAllowed()) return;
  const km = Number(line.dataset.km);
  const [x1, y1, x2, y2] = ["x1", "y1", "x2", "y2"].map((name) =>
    Number(line.getAttribute(name)),
  );
  const land = STEPS.draw + STEPS.drawFor;
  const spring = designValue("--ease-spring");
  const pop = designDuration("--duration-pop");

  // The line's own timing drives its end point, so pausing or seeking the
  // page's animations keeps the line, the counter and the city in step.
  const drawing = line.animate([{ opacity: 1 }, { opacity: 1 }], {
    delay: STEPS.draw,
    duration: STEPS.drawFor,
    easing: designValue("--ease-standard"),
  });
  const counter = el("span", "0 km", "city-distance-count");
  counter.setAttribute("aria-hidden", "true");
  surface.append(counter);
  // The count hands over to the verdict as the line reaches the city.
  const fade = counter.animate(
    [
      { opacity: 1, scale: "1" },
      { opacity: 0, scale: ".6" },
    ],
    { delay: land, duration: designDuration("--duration-reward") },
  );
  fade.onfinish = fade.oncancel = () => counter.remove();
  const tip = (share: number) => [
    x1 + (x2 - x1) * share,
    y1 + (y2 - y1) * share,
  ];
  const step = () => {
    // Outside its active time the effect has no progress: before it, the
    // line has not left the pin; after it, the line has arrived.
    const share =
      drawing.effect?.getComputedTiming().progress ??
      (drawing.playState === "finished" || Number(drawing.currentTime) >= land
        ? 1
        : 0);
    const [x, y] = tip(share);
    line.setAttribute("x2", String(x));
    line.setAttribute("y2", String(y));
    const matrix = map.getScreenCTM();
    if (matrix) {
      const point = new DOMPoint(x, y).matrixTransform(matrix);
      const box = surface.getBoundingClientRect();
      counter.style.left = `${point.x - box.left}px`;
      counter.style.top = `${point.y - box.top}px`;
    }
    counter.textContent = `${number.format(Math.round(km * share))} km`;
    counter.hidden =
      share <= 0 ||
      Number(fade.currentTime) >= land + designDuration("--duration-reward");
    if (drawing.playState === "finished" || !line.isConnected) {
      line.setAttribute("x2", String(x2));
      line.setAttribute("y2", String(y2));
      if (!line.isConnected) counter.remove();
      return;
    }
    requestAnimationFrame(step);
  };
  step();
  // Once the line arrives, the city lands and its distance rings ripple out.
  const answer = map.querySelector(".rot-pin.answer");
  answer?.animate(
    [
      { opacity: 0, scale: "0" },
      { opacity: 1, scale: "1.6", offset: 0.5 },
      { opacity: 1, scale: "1" },
    ],
    { delay: land, duration: pop, easing: spring, fill: "backwards" },
  );
  for (const [index, ring] of map
    .querySelectorAll(".rot-distance-ring")
    .entries())
    ring.animate([{ opacity: 0 }, { opacity: 1 }], {
      delay: land + 60 + index * 90,
      duration: designDuration("--duration-reward"),
      fill: "backwards",
    });
  // The city's name is redrawn with the map view, so catch it as it appears.
  const labels = surface.querySelector(".rot-map-labels");
  const start = performance.now();
  const name = (node: Node) => {
    if (!(node instanceof HTMLElement) || !node.matches(".rot-city-label"))
      return;
    const delay = land + 80 - (performance.now() - start);
    if (delay > 0)
      node.animate(
        [
          { opacity: 0, translate: "0 var(--space-2)" },
          { opacity: 1, translate: "0 0" },
        ],
        {
          delay,
          duration: designDuration("--duration-reward"),
          easing: designValue("--ease-snap"),
          fill: "backwards",
        },
      );
  };
  labels?.querySelectorAll(".rot-city-label").forEach(name);
  if (labels) {
    const watch = new MutationObserver((records) =>
      records.forEach((record) => record.addedNodes.forEach(name)),
    );
    watch.observe(labels, { childList: true });
    setTimeout(() => watch.disconnect(), land + 80);
  }
  return land;
}
