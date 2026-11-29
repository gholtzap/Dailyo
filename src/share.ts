import { element } from "./dom.js";

export const SHARE_ORIGIN = "https://trainrot.vercel.app";

export async function writeClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// Without clipboard access, offer the text selected for a manual copy.
export async function copyResults(text: string, status: HTMLElement) {
  if (await writeClipboard(text)) {
    status.textContent = "Copied";
    return;
  }
  const area = element("textarea", undefined, "rot-copy");
  area.setAttribute("aria-label", "Results to copy");
  area.value = text;
  area.readOnly = true;
  status.replaceChildren(area);
  area.focus();
  area.select();
}
