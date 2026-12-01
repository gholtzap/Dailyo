import type { Challenge, Network, QuizItem } from "../types.js";
// A dataset is immutable for its page/API lifetime. Retain only recent runs;
// changing its identity or seed starts a new selection. Factories are not kept.
const runs = new WeakMap<object, Map<string, unknown>>();
export function cachedRun<T>(source: object, key: string, prepare: () => T): T {
  let entries = runs.get(source);
  if (!entries) runs.set(source, (entries = new Map()));
  if (entries.has(key)) return entries.get(key) as T;
  const value = prepare();
  if (entries.size >= 16) entries.delete(entries.keys().next().value!);
  entries.set(key, value);
  return value;
}
let dailyFormatter: Intl.DateTimeFormat;
export function dailyDate() {
  dailyFormatter ??= new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return dailyFormatter.format(new Date());
}

export function rushDate(value: string | null, today = dailyDate()) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value > today)
    return today;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
    ? value
    : today;
}

// FNV-1a over UTF-16 code units; seeded puzzles depend on these exact bits.
function fnv1a(value: string) {
  let h = 2166136261;
  for (const char of value)
    h = Math.imul(h ^ char.charCodeAt(0), 16777619) >>> 0;
  return h;
}

export function hash(value: string) {
  return fnv1a(value) || 1;
}

// Numerical Recipes LCG; each call returns the next unsigned 32-bit state.
export function lcg(state: number) {
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0);
}

// The deck entry for a YYYY-MM-DD date, cycling by days since 1970-01-01.
function forDay<T>(deck: readonly T[], date: string) {
  const day = Math.floor(Date.parse(date + "T00:00:00Z") / 86400000);
  return deck[((day % deck.length) + deck.length) % deck.length];
}

export function shuffle<T>(list: readonly T[], seed: string) {
  let h = hash(seed);
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    const j = (h >>> 0) % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function seededDeck<T>(seed: string, pool: readonly T[]) {
  const next = lcg(fnv1a(seed));
  const deck = [...pool];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = next() % (i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

// Preserve already-issued daily journeys before expanding the rotation.
export function dailyChallenge(challenges: Challenge[], date: string) {
  const pinned = challenges.filter((challenge) => challenge.daily === true);
  const easy = challenges.filter(
    (challenge) => challenge.difficulty === "easy",
  );
  const previous = date <= "2026-11-14" && pinned.length;
  const deck = seededDeck(
    previous ? "trainrot-daily-v2" : "trainrot-daily-v3",
    previous ? pinned : easy.length ? easy : challenges,
  );
  return forDay(deck, date);
}

export function quizOptions(
  items: QuizItem[],
  kind: string,
  item: QuizItem,
  seed: string,
) {
  if (kind === "vocabulary") {
    const distractors = item.distractors!.map((name, index) => ({
      id: `${item.id}:${index + 1}`,
      name,
    }));
    return shuffle([item, ...distractors], `${seed}:order`);
  }
  if (kind === "capitalrot") {
    // Capitals from the same region are the plausible wrong answers.
    const others = items.filter((x) => x.id !== item.id);
    const near = others.filter((x) => x.region === item.region);
    const far = others.filter((x) => x.region !== item.region);
    const decoys = [
      ...shuffle(near, `${seed}:options`),
      ...shuffle(far, `${seed}:options`),
    ].slice(0, 3);
    return shuffle([item, ...decoys], `${seed}:order`);
  }
  const sameFlags = [
    ["id", "mc"],
    ["ro", "td"],
    ["au", "hm"],
    ["bq", "nl"],
    ["bv", "no", "sj"],
    ["fr", "gf", "gp", "yt", "re", "bl", "mf", "pm", "wf"],
    ["sh", "gb"],
    ["um", "us"],
    ["fi", "ax"],
  ];
  const incompatible = sameFlags.find((g) => g.includes(item.id)) ?? [];
  const others = shuffle(
    items.filter((x) => x.id !== item.id && !incompatible.includes(x.id)),
    `${seed}:options`,
  ).slice(0, 3);
  return shuffle([item, ...others], `${seed}:order`);
}

export const quizDeck = (items: QuizItem[], kind: string, day: string) =>
  shuffle(quizPool(items, kind, day), `daily:${kind}:${day}`).slice(0, 5);
export const quizPuzzle = (deck: QuizItem[]) =>
  JSON.stringify(deck.map((item) => item.id));
export const trainPuzzle = (network: Network, challenge: Challenge) =>
  JSON.stringify([network.metadata.feedVersion, challenge.from, challenge.to]);

export function worldDailyChallenge(
  challenges: Challenge[],
  date: string,
  slug: string,
) {
  const deck = seededDeck(`trainrot-world-daily-v1:${slug}`, challenges);
  return forDay(deck, date);
}

export function languageSample(samples: string[], seed: string) {
  const date = /^(?:daily|rush):languages:(\d{4}-\d{2}-\d{2}):/.exec(seed)?.[1];
  const pool = date && date <= "2026-11-27" ? samples.slice(0, 8) : samples;
  return pool[hash(`${seed}:sample`) % pool.length];
}

export function quizPool(items: QuizItem[], kind: string, seed: string) {
  const date =
    /^(?:daily:[a-z]+:|rush:[a-z]+:)?(\d{4}-\d{2}-\d{2})(?::|$)/.exec(
      seed,
    )?.[1];
  return kind === "vocabulary" && date && date <= "2026-11-27"
    ? items.slice(0, 30)
    : releasedPool(kind, items, seed);
}

// Keep already-issued Daily puzzles and dated Rush decks intact across this expansion.
// Append new rows after these original prefixes. Practice uses the complete pool now.
const originalSizes: Record<string, number> = {
  ladderrot: 29,
  skyrot: 12,
  skylinerot: 12,
  zoomrot: 11,
  pricerot: 12,
};
export function releasedPoolSize(
  game: string,
  length: number,
  seed: string,
): number {
  const legacyDate = /^(?:rush:[a-z]+:)?(\d{4}-\d{2}-\d{2})(?::\d+)?$/.exec(
    seed,
  )?.[1];
  // UUID runs predate this expansion but bypassed the older numeric-run rule.
  const date =
    /^(?:(?:daily|rush):[a-z]+:)?(\d{4}-\d{2}-\d{2})(?::[^:]+){0,2}$/.exec(
      seed,
    )?.[1];
  const size = originalSizes[game];
  const cutoff = game === "pricerot" ? "2026-11-26" : "2026-11-18";
  if (size && legacyDate && legacyDate <= cutoff) return Math.min(length, size);
  // Content added after November 27 must not change already-issued puzzles.
  const novemberPools: Record<string, number> = {
    ladderrot: 129,
    maprot: 214,
    wordboards: 120,
    cluerot: 24,
    yearrot: 54,
    orderrot: 15,
    skyrot: 36,
    skylinerot: 36,
    zoomrot: 36,
  };
  if (novemberPools[game] && date && date <= "2026-11-27")
    return Math.min(length, novemberPools[game]);
  // Append-only content expansion. Issued Daily and dated Rush games keep their
  // exact deck, choices and scoring; practice immediately uses the larger bank.
  const issuedNovemberPools: Record<string, number> = {
    wordboards: 1000,
    groups: 36,
    rare: 10,
    cluerot: 72,
    vocabulary: 122,
    yearrot: 200,
    orderrot: 40,
    skyrot: 60,
    skylinerot: 60,
    zoomrot: 68,
  };
  if (issuedNovemberPools[game] && date && date <= "2026-11-30")
    return Math.min(length, issuedNovemberPools[game]);
  return length;
}

export function releasedPool<T>(game: string, rows: T[], seed: string): T[] {
  const size = releasedPoolSize(game, rows.length, seed);
  return size === rows.length ? rows : rows.slice(0, size);
}
