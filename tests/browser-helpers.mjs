import { readFileSync } from "node:fs";

// `bun run dev` serves dist/ here; CI and deployments pass TRAINROT_TEST_URL.
export const base = process.env.TRAINROT_TEST_URL ?? "http://127.0.0.1:4173";

export function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

const tokens = JSON.parse(
  readFileSync(new URL("../design/tokens.json", import.meta.url), "utf8"),
);

export const tokenColor = (name) => tokens.color[name];

// Computed-style form of a hex colour token, e.g. "rgb(23, 15, 64)".
export function tokenRgb(name) {
  const hex = tokenColor(name).slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

// The full 16-game Daily mix, chosen the way a player would in Edit games.
export const classicLineup = [
  "train",
  "flags",
  "languages",
  "vocabulary",
  "maprot",
  "yearrot",
  "borderrot",
  "ladderrot",
  "cluerot",
  "skyrot",
  "pricerot",
  "skylinerot",
  "zoomrot",
  "orderrot",
  "capitalrot",
  "shaperot",
];
export async function useLineup(target, ids = classicLineup) {
  await target.addInitScript((ids) => {
    try {
      if (!localStorage.getItem("dailyo:feed:lineup"))
        localStorage.setItem("dailyo:feed:lineup", JSON.stringify(ids));
    } catch {}
  }, ids);
}
