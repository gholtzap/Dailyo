import { button, element } from "../dom.js";
import { reportDaily, reportRush } from "../daily/bridge.js";

export const practiceNonce = () =>
  crypto.randomUUID?.() ?? String(Math.random());
export const practiceSeed = () => `practice:${practiceNonce()}`;

export function showStartupFailure(quiz: HTMLElement) {
  reportRush("error");
  reportDaily("error");
  const error = element("p", "The game could not load.", "rot-feedback");
  error.setAttribute("role", "alert");
  quiz.replaceChildren(
    error,
    button("Reload game", () => location.reload(), "primary"),
  );
}
