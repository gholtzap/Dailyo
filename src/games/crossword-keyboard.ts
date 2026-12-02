import { button, element as el } from "../dom.js";
/** Reuses the shared raised letter keys and QWERTY geometry from Word guess. */
export function crosswordKeyboard(press: (key: string) => void) {
  const keys = el("div", undefined, "wordguess-keys crossword-keys");
  keys.setAttribute("role", "group");
  keys.setAttribute("aria-label", "Crossword keyboard");
  for (const letters of [
    [..."QWERTYUIOP"],
    [..."ASDFGHJKL"],
    ["Enter", ..."ZXCVBNM", "Backspace"],
  ]) {
    const row = el("div", undefined, "wordguess-key-row");
    for (const key of letters) {
      const control = button(
        key === "Enter" ? "Next" : key === "Backspace" ? "Del" : key,
        () => press(key),
        "wordguess-key",
      );
      control.dataset.key = key;
      control.onmousedown = (e) => e.preventDefault();
      if (key === "Enter") control.setAttribute("aria-label", "Next clue");
      if (key === "Backspace")
        control.setAttribute("aria-label", "Del, delete letter");
      row.append(control);
    }
    keys.append(row);
  }
  return keys;
}
