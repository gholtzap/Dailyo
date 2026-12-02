import { boardGames } from "../games/board-catalog.js";
import { compareGamePopularity } from "../game-order.js";
import { SHARE_ORIGIN } from "../share.js";
import { encodeLineup } from "./lineup-code.js";

export type FeedGame = { id: string; label: string; path: string };

/** Daily games available to add, in the shared discovery order. */
export const feedCatalog: FeedGame[] = [
  { id: "train", label: "trainrot", path: "/trainrot/" },
  { id: "flags", label: "flagrot", path: "/flags/" },
  { id: "languages", label: "langrot", path: "/languages/" },
  { id: "vocabulary", label: "Vocabulary", path: "/vocabulary/" },
  { id: "maprot", label: "maprot", path: "/maprot/" },
  { id: "yearrot", label: "yearrot", path: "/yearrot/" },
  { id: "borderrot", label: "borderrot", path: "/borderrot/" },
  { id: "ladderrot", label: "ladderrot", path: "/ladderrot/" },
  { id: "cluerot", label: "cluerot", path: "/cluerot/" },
  { id: "skyrot", label: "skyrot", path: "/skyrot/" },
  { id: "pricerot", label: "pricerot", path: "/pricerot/" },
  { id: "skylinerot", label: "skylinerot", path: "/skylinerot/" },
  { id: "zoomrot", label: "zoomrot", path: "/zoomrot/" },
  { id: "orderrot", label: "orderrot", path: "/orderrot/" },
  { id: "capitalrot", label: "capitalrot", path: "/capitalrot/" },
  { id: "chessrot", label: "chessrot", path: "/chessrot/" },
  { id: "shaperot", label: "shaperot", path: "/shaperot/" },
  { id: "rare", label: "rare", path: "/rare/" },
  ...boardGames.map(({ id }) => ({ id, label: id, path: `/${id}/` })),
].sort((a, b) =>
  compareGamePopularity(a.path.split("/")[1]!, b.path.split("/")[1]!),
);

/** What a new player's feed starts with until they choose their own games. */
export const defaultLineup = ["wordguess", "groups", "hive", "rare"];

const key = "dailyo:feed:lineup";

/** The player's games in the order they play them; never empty. */
export function readLineup(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Array.isArray(ids)) {
      const known = [
        ...new Set(
          ids.filter(
            (id): id is string =>
              typeof id === "string" &&
              feedCatalog.some((game) => game.id === id),
          ),
        ),
      ];
      if (known.length) return known;
    }
  } catch {}
  return [...defaultLineup];
}

export function saveLineup(ids: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(ids));
  } catch {}
}

export function lineupGames(ids: string[]) {
  return ids.map((id) => feedCatalog.find((game) => game.id === id)!);
}

/** A recurring lineup: the recipient plays today's puzzles, in this order. */
export function lineupLink(ids: readonly string[]) {
  return `${SHARE_ORIGIN}/#${encodeLineup(ids)}`;
}
