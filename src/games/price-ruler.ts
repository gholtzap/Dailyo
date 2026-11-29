import { element as el } from "../dom.js";
import { designDuration, designValue, reducedMotion } from "../design.js";

/** A missed guess within this error is called close ("Just over"). */
export const NEAR_PRICE_ERROR = 0.3;

export type PriceTone = "hit" | "near" | "miss" | "plain";

/**
 * A price line for a revealed price: the real price hangs as a tag above it,
 * the player's guess points up from below, and the band shows the range that
 * counts as correct when the mode has one. Decorative; callers keep the text.
 */
export function priceRuler({
  actual,
  guess,
  tolerance,
  tone,
}: {
  actual: number;
  guess: number | null;
  tolerance?: number;
  tone: PriceTone;
}) {
  // The real price sits mid-line unless the guess needs more room to the right.
  const max = Math.max(actual * 2, (guess ?? 0) / 0.88, 1);
  const at = (cents: number) => `${(Math.min(cents, max) / max) * 100}%`;
  const anchor = (cents: number) => {
    const share = cents / max;
    return share < 0.18 ? "start" : share > 0.82 ? "end" : "center";
  };
  const ruler = el("div", undefined, "price-ruler");
  ruler.setAttribute("aria-hidden", "true");
  ruler.dataset.tone = tone;
  ruler.dataset.max = String(max);
  const scale = el("div", undefined, "price-ruler-scale");
  ruler.append(el("div", undefined, "price-ruler-rail"), scale);
  if (guess !== null && guess !== actual) {
    const trail = el("div", undefined, "price-ruler-trail");
    trail.style.left = at(Math.min(actual, guess));
    trail.style.right = `calc(100% - ${at(Math.max(actual, guess))})`;
    trail.dataset.toward = guess > actual ? "start" : "end";
    scale.append(trail);
  }
  if (tolerance !== undefined) {
    const zone = el("div", undefined, "price-ruler-zone");
    zone.style.left = at(actual * (1 - tolerance));
    zone.style.right = `calc(100% - ${at(actual * (1 + tolerance))})`;
    scale.append(zone);
  }
  const tick = el("div", undefined, "price-ruler-tick");
  tick.style.left = at(actual);
  const tag = el("div", undefined, "price-ruler-tag");
  tag.style.left = at(actual);
  tag.dataset.anchor = anchor(actual);
  tag.append(el("span", money(actual), "price-ruler-tag-face"));
  scale.append(tick, tag);
  if (guess !== null) {
    const pin = el("div", undefined, "price-ruler-pin");
    pin.style.left = at(guess);
    pin.dataset.anchor = anchor(guess);
    const face = el("span", undefined, "price-ruler-pin-face");
    face.append(el("span", "You", "price-ruler-pin-label"), money(guess));
    pin.append(face);
    scale.append(pin);
  }
  return ruler;
}

export function money(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

/** "$3.01 over" or "76¢ under"; exact guesses need no distance. */
export function priceDistance(actual: number, guess: number) {
  const gap = Math.abs(guess - actual);
  if (!gap) return "";
  return `${gap < 100 ? `${gap}¢` : money(gap)} ${guess > actual ? "over" : "under"}`;
}

// Milliseconds from the moment the guess is locked in. Rush moves on 2.4 s
// after a miss, so the verdict lands at about one second.
const STEPS = {
  zone: 80,
  tag: 160,
  slide: 300,
  slideFor: 600,
  verdict: 880,
  swingFor: 1100,
};

/**
 * Play the reveal once, right after the player's own guess. The static ruler
 * is already correct, so every effect runs without fill and leaves it intact.
 */
export function playPriceReveal(root: ParentNode) {
  const ruler = root.querySelector<HTMLElement>(".price-ruler");
  if (
    !ruler ||
    reducedMotion().matches ||
    document.documentElement.hasAttribute("data-quiet-motion")
  )
    return;
  const standard = designValue("--ease-standard");
  const snap = designValue("--ease-snap");
  const spring = designValue("--ease-spring");
  const play = (
    target: Element | null,
    frames: Keyframe[],
    delay: number,
    duration: number,
    easing = standard,
  ) => target?.animate(frames, { delay, duration, easing, fill: "backwards" });

  const tag = ruler.querySelector<HTMLElement>(".price-ruler-tag")!;
  const face = tag.querySelector<HTMLElement>(".price-ruler-tag-face")!;
  const pin = ruler.querySelector<HTMLElement>(".price-ruler-pin");
  const trail = ruler.querySelector<HTMLElement>(".price-ruler-trail");
  const finalLeft = tag.style.left;
  const startLeft = pin?.style.left ?? finalLeft;
  const tone = ruler.dataset.tone;

  play(
    ruler.querySelector(".price-ruler-rail"),
    [{ opacity: 0 }, { opacity: 1 }],
    0,
    designDuration("--duration-reward"),
  );
  play(
    pin,
    [
      { opacity: 0, translate: "0 var(--space-4)" },
      { opacity: 1, translate: "0 0" },
    ],
    0,
    designDuration("--duration-connect"),
    snap,
  );
  play(
    ruler.querySelector(".price-ruler-zone"),
    [{ scale: "0 1" }, { scale: "1 1" }],
    STEPS.zone,
    designDuration("--duration-feedback"),
    snap,
  );
  // The tag starts at the guess, showing the guess, and slides to the real price.
  play(
    tag,
    [
      { opacity: 0, translate: "0 calc(var(--space-4) * -1)" },
      { opacity: 1, translate: "0 0" },
    ],
    STEPS.tag,
    designDuration("--duration-reward"),
    snap,
  );
  const slide = play(
    tag,
    [{ left: startLeft }, { left: finalLeft }],
    STEPS.slide,
    STEPS.slideFor,
  );
  play(
    trail,
    [{ scale: "0 1" }, { scale: "1 1" }],
    STEPS.slide,
    STEPS.slideFor,
  );
  if (startLeft !== finalLeft) {
    // Hung from the top, the tag trails its motion, then settles.
    const lean = trail?.dataset.toward === "start" ? -1 : 1;
    play(
      face,
      [
        { rotate: "0deg" },
        { rotate: `${lean * 9}deg`, offset: 0.16 },
        { rotate: `${lean * 4}deg`, offset: 0.5 },
        { rotate: `${lean * -7}deg`, offset: 0.66 },
        { rotate: `${lean * 3}deg`, offset: 0.82 },
        { rotate: "0deg" },
      ],
      STEPS.slide,
      STEPS.swingFor,
      "linear",
    );
    countDown(face, tag, slide, Number(ruler.dataset.max));
  }
  play(
    ruler.querySelector(".price-ruler-tick"),
    [{ scale: "1 0" }, { scale: "1 1" }],
    STEPS.verdict - 40,
    designDuration("--duration-reward"),
    spring,
  );
  const pinFace = pin?.querySelector(".price-ruler-pin-face") ?? null;
  if (tone === "hit")
    play(
      pinFace,
      [
        { scale: "1" },
        { scale: "1.12", offset: 0.35 },
        { scale: ".97", offset: 0.7 },
        { scale: "1" },
      ],
      STEPS.verdict,
      designDuration("--duration-pop"),
      spring,
    );
  else if (tone === "miss" || tone === "near")
    play(
      pinFace,
      [
        { translate: "0 0" },
        { translate: "calc(var(--space-2) * -1) 0", offset: 0.15 },
        { translate: "var(--space-2) 0", offset: 0.3 },
        { translate: "calc(var(--space-1) * -1) 0", offset: 0.5 },
        { translate: "var(--space-1) 0", offset: 0.7 },
        { translate: "0 0" },
      ],
      STEPS.verdict,
      designDuration("--duration-feedback"),
      designValue("--ease-out"),
    );
  play(
    root.querySelector(".price-verdict"),
    [
      { opacity: 0, scale: "1.6", rotate: "-4deg" },
      { opacity: 1, offset: 0.4 },
      { opacity: 1, scale: "1", rotate: "0deg" },
    ],
    STEPS.verdict,
    designDuration("--duration-reveal"),
    spring,
  );
  play(
    root.querySelector(".price-distance"),
    [{ opacity: 0 }, { opacity: 1 }],
    STEPS.verdict + 220,
    designDuration("--duration-reward"),
  );
}

/** Show the price the tag is passing, so the number and its position agree. */
function countDown(
  face: HTMLElement,
  tag: HTMLElement,
  slide: Animation | undefined,
  max: number,
) {
  const final = face.textContent;
  const scale = tag.parentElement!;
  const frame = () => {
    if (!slide || slide.playState === "finished" || !tag.isConnected) {
      face.textContent = final;
      return;
    }
    const left =
      tag.getBoundingClientRect().left - scale.getBoundingClientRect().left;
    face.textContent = money(Math.round((left / scale.clientWidth) * max));
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
