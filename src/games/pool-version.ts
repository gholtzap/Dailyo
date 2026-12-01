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
