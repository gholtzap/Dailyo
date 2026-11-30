import assert from "node:assert/strict";

// Exercise the rendered player experience, including dialogs, rather than source strings.
export async function assertEditorialUI(surface) {
  const text = await surface.locator("body").evaluate((body) => {
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const parts = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const parent = node.parentElement;
      if (
        !parent ||
        parent.closest(
          "script, style, .screen-reader-only, .quiz-answer-status, [hidden]",
        )
      )
        continue;
      if (
        !parent.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true,
        })
      )
        continue;
      parts.push(node.textContent);
    }
    return parts.join(" ").replace(/\s+/g, " ").trim();
  });
  assert.doesNotMatch(
    text,
    /\b(?:trainrot|flagrot|langrot|maprot|yearrot|borderrot|ladderrot|cluerot|skyrot|pricerot|skylinerot|zoomrot|orderrot|capitalrot|chessrot|shaperot)\b/,
  );
  assert.doesNotMatch(text, /Review answers\s+Review answers/);
  return text;
}
