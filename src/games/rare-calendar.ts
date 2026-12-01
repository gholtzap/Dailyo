import { shuffle } from "../daily/puzzles.js";
import { rareCalendarCategories } from "./rare-expansion.js";
import type { CalendarCategory } from "./rare-expansion.js";
import type { RareCategory } from "./rare-data.js";
export { rareCalendarCategories };
// Published calendar1. Each date pins seven question IDs. This 30-day calendar
// repeats until a later dated edition replaces it; never edit issued entries.
export const rareCalendar = [
  {
    date: "2026-12-03",
    questions: [
      "sandwich-fillings",
      "nocturnal",
      "household-lights",
      "film-genres",
      "jewellery",
      "squeezing",
      "school-subjects",
    ],
  },
  {
    date: "2026-12-04",
    questions: [
      "navigation",
      "insects",
      "markets",
      "superheroes",
      "walking-gear",
      "opening",
      "hobbies",
    ],
  },
  {
    date: "2026-12-05",
    questions: [
      "battery-powered",
      "natural-materials",
      "celebrations",
      "cartoon-series",
      "cheeses",
      "stretchy",
      "furniture",
    ],
  },
  {
    date: "2026-12-06",
    questions: [
      "hair-accessories",
      "baby-animals",
      "workplaces",
      "party-games",
      "landmarks",
      "keeping-warm",
      "hardware-shop",
    ],
  },
  {
    date: "2026-12-07",
    questions: [
      "garden-tools",
      "reptiles",
      "sewing-kit",
      "circus",
      "kitchen-electric",
      "pockets",
      "wrapping",
    ],
  },
  {
    date: "2026-12-08",
    questions: [
      "seasonings",
      "animal-movements",
      "hand-tools",
      "magic-tricks",
      "bags",
      "numbers",
      "uniforms",
    ],
  },
  {
    date: "2026-12-09",
    questions: [
      "travel-bag",
      "trees",
      "shop-signs",
      "game-shows",
      "sports",
      "bubbles",
      "painting-supplies",
    ],
  },
  {
    date: "2026-12-10",
    questions: [
      "computer-accessories",
      "nuts-seeds",
      "wedding-items",
      "fictional-animals",
      "vegetables",
      "wings",
      "kitchen-tools",
    ],
  },
  {
    date: "2026-12-11",
    questions: [
      "patterns",
      "water-bodies",
      "stationery",
      "movie-props",
      "watercraft",
      "transparent",
      "personal-care",
    ],
  },
  {
    date: "2026-12-12",
    questions: [
      "gardening-actions",
      "birds",
      "model-making",
      "puzzle-types",
      "sound-devices",
      "rolling",
      "party-activities",
    ],
  },
  {
    date: "2026-12-13",
    questions: [
      "desserts",
      "gemstones",
      "containers",
      "musicals",
      "hats",
      "stripes",
      "jobs",
    ],
  },
  {
    date: "2026-12-14",
    questions: [
      "road-vehicles",
      "shell-animals",
      "retail-packaging",
      "dances",
      "water-sports",
      "bouncing",
      "exercise",
    ],
  },
  {
    date: "2026-12-15",
    questions: [
      "electronic-games",
      "dog-breeds",
      "cakes",
      "animated-films",
      "cooking-methods",
      "inflating",
      "bathroom",
    ],
  },
  {
    date: "2026-12-16",
    questions: [
      "fasteners",
      "landforms",
      "school-bag",
      "fairy-tales",
      "public-transport",
      "locking",
      "shops",
    ],
  },
  {
    date: "2026-12-17",
    questions: [
      "ball-games",
      "sky",
      "photography",
      "video-games",
      "phone-features",
      "stacking",
      "cards",
    ],
  },
  {
    date: "2026-12-18",
    questions: [
      "drinks",
      "flowers",
      "bedroom",
      "sitcoms",
      "body-parts",
      "buttons",
      "office-equipment",
    ],
  },
  {
    date: "2026-12-19",
    questions: [
      "souvenirs",
      "beach-finds",
      "things-rented",
      "superpowers",
      "outdoor-places",
      "spinning",
      "craft-techniques",
    ],
  },
  {
    date: "2026-12-20",
    questions: [
      "cables",
      "mammals",
      "party-decorations",
      "music-genres",
      "breakfast",
      "hanging",
      "home-fabrics",
    ],
  },
  {
    date: "2026-12-21",
    questions: [
      "hairstyles",
      "weather",
      "writing-tools",
      "classic-novels",
      "travel-documents",
      "folding",
      "shopping-basket",
    ],
  },
  {
    date: "2026-12-22",
    questions: [
      "playground",
      "mushrooms",
      "craft-materials",
      "villains",
      "file-types",
      "sticky",
      "festive-food",
    ],
  },
  {
    date: "2026-12-23",
    questions: [
      "breads",
      "fish",
      "cleaning",
      "game-characters",
      "fabrics",
      "colour-change",
      "measuring-tools",
    ],
  },
  {
    date: "2026-12-24",
    questions: [
      "transport",
      "farm-animals",
      "secondhand",
      "mythical-creatures",
      "gardening-containers",
      "keys",
      "collections",
    ],
  },
  {
    date: "2026-12-25",
    questions: [
      "sensors",
      "animal-sounds",
      "flowers-arranging",
      "tv-genres",
      "sauces",
      "shiny",
      "wheels",
    ],
  },
  {
    date: "2026-12-26",
    questions: [
      "footwear",
      "dinosaurs",
      "classroom",
      "art-forms",
      "airport",
      "coiling",
      "shop-workers",
    ],
  },
  {
    date: "2026-12-27",
    questions: [
      "camping",
      "rocks",
      "toys",
      "childrens-songs",
      "communication-apps",
      "teeth",
      "party-food",
    ],
  },
  {
    date: "2026-12-28",
    questions: [
      "fruit",
      "pets",
      "handles",
      "instruments",
      "clothing",
      "floating",
      "ways-to-pay",
    ],
  },
  {
    date: "2026-12-29",
    questions: [
      "holiday-activities",
      "sea-animals",
      "things-repaired",
      "childrens-books",
      "winter-activities",
      "refrigerated",
      "indoor-hobbies",
    ],
  },
  {
    date: "2026-12-30",
    questions: [
      "recording-images",
      "animal-homes",
      "party-costumes",
      "film-jobs",
      "pasta",
      "pairs",
      "hotel-room",
    ],
  },
  {
    date: "2026-12-31",
    questions: [
      "cosmetics",
      "houseplants",
      "books-and-paper",
      "live-performances",
      "accommodation",
      "ringing",
      "services",
    ],
  },
  {
    date: "2027-01-01",
    questions: [
      "sports-equipment",
      "habitats",
      "things-read",
      "board-games",
      "screens",
      "polishing",
      "birthday-gifts",
    ],
  },
] as const;
export const rareCalendarLaunch = rareCalendar[0].date;
export const rareCalendarPracticePrefix = "practice:calendar1-";
const byId = new Map(rareCalendarCategories.map((c) => [c.id, c]));
function fromIds(ids: readonly string[]) {
  return ids.map((id) => byId.get(id)!);
}
export function rareCalendarDeck(date: string): CalendarCategory[] {
  const day = Math.floor(
    (Date.parse(`${date}T00:00:00Z`) -
      Date.parse(`${rareCalendarLaunch}T00:00:00Z`)) /
      86400000,
  );
  return fromIds(rareCalendar[((day % 30) + 30) % 30].questions);
}
const historyLimit = 29 * 7;
function readHistory(raw: unknown): string[] {
  return Array.isArray(raw)
    ? raw
        .slice(-historyLimit)
        .filter((id): id is string => typeof id === "string" && byId.has(id))
    : [];
}
// Practice reserves a complete, balanced dive on Start. The last 29 dives fit
// in history, so an unplayed row is available before any question must repeat.
export function rarePracticeDeck(
  seed: string,
  raw: unknown,
): CalendarCategory[] {
  const recent = new Set(readHistory(raw));
  const rows = shuffle(rareCalendar, seed);
  const row = rows.reduce(
    (best, row) =>
      row.questions.filter((id) => recent.has(id)).length <
      best.questions.filter((id) => recent.has(id)).length
        ? row
        : best,
    rows[0],
  );
  const deck = fromIds(row.questions);
  const everyday = shuffle(
    deck.filter((c) => c.group === "everyday"),
    seed + ":order",
  );
  return [
    everyday[0],
    deck[1],
    everyday[1],
    deck[3],
    everyday[2],
    deck[5],
    everyday[3],
  ];
}
export function restoreRarePracticeDeck(
  raw: unknown,
): CalendarCategory[] | undefined {
  if (
    !Array.isArray(raw) ||
    raw.length !== 7 ||
    new Set(raw).size !== 7 ||
    raw.some((id) => typeof id !== "string" || !byId.has(id))
  )
    return undefined;
  const deck = fromIds(raw);
  const groups = [
    "everyday",
    "nature",
    "everyday",
    "entertainment",
    "everyday",
    "wildcard",
    "everyday",
  ];
  if (
    deck.some((c, i) => c.group !== groups[i]) ||
    new Set(deck.filter((c) => c.group === "everyday").map((c) => c.topic))
      .size !== 4
  )
    return undefined;
  return deck;
}
export function rememberRarePractice(
  raw: unknown,
  deck: RareCategory[],
): string[] {
  const ids = deck.map((c) => c.id).filter((id) => byId.has(id));
  if (ids.length !== 7 || new Set(ids).size !== 7) return readHistory(raw);
  return [...readHistory(raw).filter((id) => !ids.includes(id)), ...ids].slice(
    -historyLimit,
  );
}
