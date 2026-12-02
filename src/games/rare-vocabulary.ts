import { wordnetRareCategories } from "./rare-wordnet-data.js";
import {
  rareCalendarCategories,
  rareCalendarDeck,
  rarePracticeDeck,
  restoreRarePracticeDeck,
  rememberRarePractice,
} from "./rare-calendar.js";
import type { RareCategory } from "./rare-data.js";

// New edition: preserve the published calendar's subjects and cadence, while
// replacing twenty narrow prompts with broader, dictionary-backed categories.
// Earlier dates and calendar1 practice saves continue to use the issued bank.
export const rareVocabularyLaunch = "2026-12-04";
export const rareVocabularyPracticePrefix = "practice:words-v2-";
const replacements: Record<string, string> = {
  mammals: "animals",
  houseplants: "plants",
  "party-food": "foods",
  drinks: "drinks",
  instruments: "instruments",
  transport: "vehicles",
  clothing: "clothing",
  furniture: "furniture",
  "hand-tools": "tools",
  sports: "sports",
  gemstones: "minerals",
  fabrics: "fabrics",
  accommodation: "buildings",
  landforms: "landforms",
  "body-parts": "body-parts",
  containers: "containers",
  dances: "dances",
  "board-games": "games",
  patterns: "shapes",
  rocks: "rocks",
};
const dictionary = new Map(wordnetRareCategories.map((c) => [c.id, c]));
export const rareVocabularyCategories: RareCategory[] =
  rareCalendarCategories.map((c) => {
    const row = dictionary.get(`wordnet-${replacements[c.id]}`);
    if (!row) return { ...c, edition: "vocabulary1" };
    return {
      ...c,
      id: row.id,
      prompt: row.prompt,
      source: row.source,
      edition: "vocabulary1",
      answers: row.bands.flatMap((band, i) =>
        band
          .split(";")
          .filter(Boolean)
          .map((entry) => {
            const [name, ...aliases] = entry.split("|");
            return { name, aliases, points: (i + 1) * 25 };
          }),
      ),
    };
  });
const currentById = new Map(rareVocabularyCategories.map((c) => [c.id, c]));
const fromOld = new Map(
  rareCalendarCategories.map((c, i) => [c.id, rareVocabularyCategories[i]]),
);
const toOld = new Map(
  rareVocabularyCategories.map((c, i) => [c.id, rareCalendarCategories[i]]),
);
const upgrade = (deck: RareCategory[]) => deck.map((c) => fromOld.get(c.id)!);
export const rareVocabularyDeck = (date: string) =>
  upgrade(rareCalendarDeck(date));
export const rareVocabularyPracticeDeck = (seed: string, history: unknown) =>
  upgrade(rarePracticeDeck(seed, history));
export function restoreVocabularyPracticeDeck(
  raw: unknown,
): RareCategory[] | undefined {
  if (
    !Array.isArray(raw) ||
    raw.some((id) => typeof id !== "string" || !currentById.has(id))
  )
    return undefined;
  const old = restoreRarePracticeDeck(raw.map((id) => toOld.get(id)!.id));
  return old ? upgrade(old) : undefined;
}
export function rememberVocabularyPractice(raw: unknown, deck: RareCategory[]) {
  const old = deck.map((c) => toOld.get(c.id));
  return old.every((c): c is NonNullable<typeof c> => c !== undefined)
    ? rememberRarePractice(raw, old)
    : raw;
}
