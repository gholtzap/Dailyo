import { element as el } from "../dom.js";
import { designDuration, designValue } from "../design.js";
import { playRoundVerdict, revealMotionAllowed } from "./round-verdict.js";

/** The answer, stamped onto the photo like a place name on a postcard. */
export function photoAnswerTag(name: string) {
  const tag = el("span", name, "photo-answer-tag");
  // The photo's alt text and the verdict already carry the answer.
  tag.setAttribute("aria-hidden", "true");
  return tag;
}

/**
 * Play the reveal once, right after the player's final guess: the camera
 * pulls back from the cropped view, the place name stamps on, then the
 * verdict lands. Static layout is final; effects never fill forward.
 */
export function playPhotoReveal(root: ParentNode, lens: string) {
  if (!revealMotionAllowed()) return;
  const image = root.querySelector<HTMLImageElement>(".visual-viewport img");
  const pull = designDuration("--duration-reveal") + 200;
  if (image && lens && lens !== image.style.transform)
    image.animate([{ transform: lens }, { transform: image.style.transform }], {
      duration: pull,
      easing: designValue("--ease-standard"),
      fill: "backwards",
    });
  const stamp = pull - 160;
  root.querySelector(".photo-answer-tag")?.animate(
    [
      { opacity: 0, scale: "1.8", rotate: "-12deg" },
      { opacity: 1, offset: 0.35 },
      { opacity: 1, scale: "1", rotate: "-3deg" },
    ],
    {
      delay: stamp,
      duration: designDuration("--duration-pop"),
      easing: designValue("--ease-spring"),
      fill: "backwards",
    },
  );
  playRoundVerdict(root, stamp + 140);
}
