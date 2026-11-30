import { revealMotionAllowed } from "./round-verdict.js";

type ViewTransition = { finished: Promise<void> };
type StartViewTransition = (update: () => void) => ViewTransition;

/**
 * Move to the next question like turning to the next card: the answered
 * question swipes away while the new one is dealt in (see `data-turning` in
 * components.css). `update` redraws and focuses the new question; it runs
 * at once without motion support, reduced motion, or automated audits.
 */
export function turnQuestion(update: () => void) {
  const start = (
    document as Document & { startViewTransition?: StartViewTransition }
  ).startViewTransition?.bind(document);
  if (!start || !revealMotionAllowed()) {
    update();
    return;
  }
  const root = document.documentElement;
  root.dataset.turning = "";
  start(update).finished.finally(() => delete root.dataset.turning);
}
