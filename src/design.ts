import type { DesignToken } from "./design-token-names.js";

/** Resolve the same contextual tokens used by CSS, including embedded games. */
export function designValue(
  name: DesignToken,
  element: Element = document.documentElement,
): string {
  const value = getComputedStyle(element).getPropertyValue(name).trim();
  if (!value) throw new Error(`Missing design token ${name}`);
  return value;
}

/** A motion token in milliseconds, for Web Animations and timers. */
export function designDuration(name: DesignToken): number {
  return Number.parseFloat(designValue(name));
}

let motionQuery: MediaQueryList | undefined;
/** The reduced-motion preference shared by every decorative effect. */
export function reducedMotion(): MediaQueryList {
  return (motionQuery ??= matchMedia("(prefers-reduced-motion: reduce)"));
}
