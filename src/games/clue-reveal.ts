import { element as el } from "../dom.js";
import { designDuration, designValue } from "../design.js";
import { revealMotionAllowed } from "./round-verdict.js";

/**
 * One pip per clue: the ones you read are filled, green when you named the
 * answer and blue when it was shown. Its name says the same thing in words.
 */
export function cluePips(total: number, read: number, solved: boolean) {
  const pips = el("span", undefined, "clue-pips");
  pips.setAttribute("role", "img");
  pips.setAttribute(
    "aria-label",
    solved
      ? `Solved on clue ${read} of ${total}`
      : `${read} of ${total} clues read`,
  );
  pips.dataset.route = solved ? "solved" : "shown";
  for (let index = 0; index < total; index++)
    pips.append(
      el("span", undefined, `clue-pip${index < read ? " is-read" : ""}`),
    );
  return pips;
}

/** The answer, large, on a card in the same colour as the pips. */
export function clueAnswer(answer: string, solved: boolean) {
  const card = el("div", undefined, "clue-answer");
  card.dataset.route = solved ? "solved" : "shown";
  card.append(el("p", answer, "clue-answer-text"));
  // The card's blank back, seen only while it turns over.
  const back = el("span", undefined, "clue-answer-back");
  back.setAttribute("aria-hidden", "true");
  card.append(back);
  return card;
}

/**
 * After the verdict, fill a pip for each clue you read, then turn the answer
 * card over. Static layout is final; nothing fills forward. Returns the
 * delay at which the verdict should land.
 */
export function playClueReveal(root: ParentNode) {
  const card = root.querySelector<HTMLElement>(".clue-answer");
  if (!card || !revealMotionAllowed()) return;
  const spring = designValue("--ease-spring");
  const read = [...root.querySelectorAll(".clue-pip.is-read")];
  // Each pip starts as an empty ring and fills in, so the row never gaps.
  const empty = designValue("--line-strong");
  read.forEach((pip, index) => {
    const { backgroundColor, borderColor } = getComputedStyle(pip);
    pip.animate(
      [
        { backgroundColor: "transparent", borderColor: empty, scale: "1" },
        { backgroundColor, borderColor, scale: "1.5", offset: 0.5 },
        { backgroundColor, borderColor, scale: "1" },
      ],
      {
        delay: 360 + index * 90,
        duration: designDuration("--duration-reward"),
        easing: spring,
        fill: "backwards",
      },
    );
  });
  const turn = 420 + read.length * 90;
  const flip = {
    delay: turn,
    duration: designDuration("--duration-reveal"),
    // Both halves share one easing, so the faces swap edge-on.
    easing: designValue("--ease-standard"),
    fill: "backwards" as const,
  };
  card.animate(
    [
      { transform: "perspective(800px) rotateY(180deg)" },
      { transform: "perspective(800px) rotateY(90deg)", offset: 0.5 },
      { transform: "perspective(800px) rotateY(0deg)" },
    ],
    flip,
  );
  card
    .querySelector(".clue-answer-back")
    ?.animate(
      [
        { visibility: "visible" },
        { visibility: "visible", offset: 0.5 },
        { visibility: "hidden", offset: 0.5 },
        { visibility: "hidden" },
      ],
      flip,
    );
  return 60;
}
