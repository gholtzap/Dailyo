import type { DailyMessage } from "../types.js";

type Checkpoint = NonNullable<DailyMessage["save"]>;
type SavedProgress = Checkpoint &
  ({ phase: "playing" } | { phase: "complete"; result: string });
export type DailyProgress = Record<string, SavedProgress>;
const key = (day: string) => `dailyo:feed:v1:daily:${day}`;

export function unchanged(
  save: Checkpoint | undefined,
  day: string,
): save is Checkpoint {
  if (
    !save ||
    typeof save.key !== "string" ||
    save.key.length > 300 ||
    !/^(?:dailyo|trainrot)[-:]/.test(save.key) ||
    !save.key.endsWith(`:${day}`) ||
    (save.value !== null && typeof save.value !== "string")
  )
    return false;
  try {
    return localStorage.getItem(save.key) === save.value;
  } catch {
    return false;
  }
}

export function readProgress(day: string, version: string): DailyProgress {
  if (!version) return {};
  try {
    const saved = JSON.parse(localStorage.getItem(key(day)) ?? "null");
    if (
      saved?.protocol !== 2 ||
      saved.version !== version ||
      !saved.games ||
      typeof saved.games !== "object"
    )
      return {};
    const games: DailyProgress = {};
    for (const [id, value] of Object.entries(saved.games)) {
      const entry = value as SavedProgress;
      if (
        (entry?.phase === "playing" ||
          (entry?.phase === "complete" &&
            typeof entry.result === "string" &&
            entry.result.length < 1000)) &&
        unchanged(entry, day)
      )
        games[id] = entry;
    }
    return games;
  } catch {
    return {};
  }
}

// Consecutive days with at least one Daily mix game completed. Kept apart
// from the dated saves, which are pruned after 90 days.
const streakKey = "dailyo:streak:v1";
type Streak = { day: string; count: number };
const previousDay = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);

function storedStreak(): Streak | null {
  try {
    const saved = JSON.parse(localStorage.getItem(streakKey) ?? "null");
    return typeof saved?.day === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(saved.day) &&
      Number.isSafeInteger(saved.count) &&
      saved.count > 0
      ? { day: saved.day, count: saved.count }
      : null;
  } catch {
    return null;
  }
}

/** The streak including `day`, or 0 when nothing was completed that day. */
export function readStreak(day: string) {
  const saved = storedStreak();
  return saved?.day === day ? saved.count : 0;
}

export function recordStreak(day: string) {
  const saved = storedStreak();
  if (saved?.day === day) return;
  const count = saved?.day === previousDay(day) ? saved.count + 1 : 1;
  try {
    localStorage.setItem(streakKey, JSON.stringify({ day, count }));
  } catch {}
}

export function saveProgress(
  day: string,
  version: string,
  games: DailyProgress,
) {
  if (!version) return;
  try {
    localStorage.setItem(
      key(day),
      JSON.stringify({ protocol: 2, version, games }),
    );
  } catch {}
}
