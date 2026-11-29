import type { Assessment } from "./types.js";
import { designDuration, designValue, reducedMotion } from "./design.js";
// Presentation only: the router supplies every score, delta, and accepted ride.
export function createRewards(planner: HTMLElement, svg: SVGSVGElement) {
  const motion = reducedMotion();
  let phase = "idle",
    frame = 0,
    finishCount = () => {};
  let timers: ReturnType<typeof setTimeout>[] = [],
    animations: Animation[] = [];
  function reset() {
    cancelAnimationFrame(frame);
    finishCount();
    finishCount = () => {};
    timers.forEach(clearTimeout);
    timers = [];
    animations.forEach((a) => a.cancel());
    animations = [];
    planner
      .querySelectorAll(".reward-gain,.reward-ripple")
      .forEach((n) => n.remove());
    planner
      .querySelectorAll(".reward-accepted")
      .forEach((n) => n.classList.remove("reward-accepted"));
    phase = "idle";
    planner.dataset.rewardPhase = phase;
  }
  function decorate({
    score = 0,
    valid,
    assisted = false,
  }: {
    score?: number;
    valid: boolean;
    assisted?: boolean;
  }) {
    planner.dataset.scoreTier =
      !assisted && valid
        ? score === 100
          ? "perfect"
          : score >= 90
            ? "great"
            : "neutral"
        : "neutral";
  }
  function animate(
    node: Element,
    frames: Keyframe[],
    options: KeyframeAnimationOptions,
  ) {
    const animation = node.animate(frames, options);
    animations.push(animation);
    animation.finished.then(
      () => animation.cancel(),
      () => {},
    );
    return animation;
  }
  function show({
    previous = 0,
    result,
    assisted = false,
  }: {
    previous?: number;
    result: Assessment;
    assisted?: boolean;
  }) {
    if (assisted) return;
    const target = planner.querySelector(
      result.valid ? ".result-score" : "#guess-feedback-title .partial-score",
    );
    if (!target) return;
    const score = result.score ?? 0,
      delta = score - previous,
      easeOut = designValue("--ease-out");
    const badgeMs = designDuration("--duration-reward-badge"),
      routeMs = designDuration("--duration-reward-route"),
      countMs = designDuration("--duration-reward-count");
    const rippleDelay = designDuration("--duration-connect"),
      rippleMs = designDuration("--duration-reward-ripple");
    const text = [...target.childNodes].find(
      (n) => n.nodeType === Node.TEXT_NODE && /^\d+/.test(n.textContent ?? ""),
    );
    if (!text) return;
    target.setAttribute("aria-label", target.textContent ?? "");
    const number = document.createElement("span");
    number.className = "reward-number";
    number.setAttribute("aria-hidden", "true");
    number.textContent = String(score);
    const remainder = document.createTextNode(
      text.textContent!.replace(/^\d+/, ""),
    );
    text.replaceWith(number, remainder);
    // The unit follows the counting number, so "1 point" never reads "1 points".
    const unit = /^\s*points?\b/.test(remainder.textContent ?? "")
      ? remainder
      : target.querySelector("small");
    const showCount = (n: number) => {
      number.textContent = String(n);
      if (unit)
        unit.textContent = unit.textContent!.replace(
          /points?/,
          n === 1 ? "point" : "points",
        );
    };
    phase = "playing";
    planner.dataset.rewardPhase = phase;
    if (delta > 0) {
      const gain = document.createElement("span");
      gain.className = "reward-gain";
      gain.setAttribute("aria-hidden", "true");
      gain.textContent = `+${delta} ${delta === 1 ? "point" : "points"}`;
      const row = planner.querySelector(".sequence-row");
      // The gain sits beside the score it adds to.
      if (result.valid) target.after(gain);
      else row!.insertBefore(gain, row!.querySelector("button"));
      timers.push(setTimeout(() => gain.remove(), 3000));
      const accepted =
        planner.querySelectorAll(".train-sequence li")[result.legs.length - 1];
      if (accepted && result.legs.length) {
        accepted.classList.add("reward-accepted");
        if (!motion.matches)
          animate(
            accepted.querySelector(".train-badge")!,
            [
              { transform: "scale(1)" },
              { transform: "scale(1.14)", offset: 0.45 },
              { transform: "scale(1)" },
            ],
            { duration: badgeMs, easing: easeOut },
          );
      }
    }
    const routeDelay = result.valid && !motion.matches ? routeMs : 0;
    if (routeDelay) {
      const paths = [
        ...svg.querySelectorAll("[data-route-layer=yours] .route-path"),
      ];
      paths.forEach((path, index) => {
        path.setAttribute("pathLength", "1");
        animate(
          path,
          [
            { strokeDasharray: "1", strokeDashoffset: "1" },
            { strokeDasharray: "1", strokeDashoffset: "0" },
          ],
          {
            duration: routeMs / paths.length,
            delay: (index * routeMs) / paths.length,
            fill: "both",
            easing: easeOut,
          },
        );
      });
    }
    if (score === 100 && result.valid && !motion.matches) {
      const ripple = document.createElement("span");
      ripple.className = "reward-ripple";
      ripple.setAttribute("aria-hidden", "true");
      target.append(ripple);
      animate(
        ripple,
        [
          { opacity: 0.65, transform: "scale(.96)" },
          { opacity: 0, transform: "scale(1.2)" },
        ],
        {
          duration: rippleMs,
          delay: routeDelay + rippleDelay,
          fill: "both",
          easing: easeOut,
        },
      );
      timers.push(
        setTimeout(() => ripple.remove(), routeDelay + rippleDelay + rippleMs),
      );
    }
    if (delta > 0 && !motion.matches) {
      showCount(previous);
      finishCount = () => showCount(score);
      const started = performance.now() + routeDelay;
      function count(now: number) {
        if (!number.isConnected) return;
        const progress = Math.max(0, Math.min(1, (now - started) / countMs));
        showCount(Math.round(previous + delta * (1 - (1 - progress) ** 3)));
        if (progress < 1) frame = requestAnimationFrame(count);
        else finishCount = () => {};
      }
      frame = requestAnimationFrame(count);
    }
    const duration = motion.matches
      ? 0
      : routeDelay +
        (score === 100 && result.valid
          ? rippleDelay + rippleMs
          : delta > 0
            ? countMs
            : 0);
    if (duration)
      timers.push(
        setTimeout(() => {
          phase = "idle";
          planner.dataset.rewardPhase = phase;
        }, duration),
      );
    else {
      phase = "idle";
      planner.dataset.rewardPhase = phase;
    }
  }
  motion.addEventListener("change", reset);
  reset();
  return { reset, decorate, show };
}
