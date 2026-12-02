// Public wire IDs: append new games only. Never reorder, rename, or reuse a
// slot, even after retiring a game. Discovery/popularity order is independent.
export const lineupLinkIds = [
  "wordguess",
  "groups",
  "hive",
  "crossword",
  "path",
  "sudoku",
  "crowns",
  "balance",
  "flags",
  "shaperot",
  "zoomrot",
  "wordgrid",
  "capitalrot",
  "pricerot",
  "skylinerot",
  "maprot",
  "skyrot",
  "chessrot",
  "yearrot",
  "vocabulary",
  "languages",
  "orderrot",
  "cluerot",
  "ladderrot",
  "train",
  "borderrot",
  "rare",
] as const;

const alphabet =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
// Frozen first block: keep all short queues over the launch catalog short.
// Never change this boundary when appending games to the registry.
const initialCatalogSize = 26;
// P(n,k) ordered selections and Q(n) all nonempty queues over n games.
const permutations: bigint[][] = [[1n]];
const queueCounts = [0n];
for (let n = 1; n <= lineupLinkIds.length; n++) {
  const row = [1n];
  for (let k = 1; k <= n; k++) row.push(row[k - 1] * BigInt(n - k + 1));
  permutations.push(row);
  queueCounts.push(row.slice(1).reduce((sum, count) => sum + count, 0n));
}
function base64(rank: bigint) {
  let code = "";
  do {
    code = alphabet[Number(rank % 64n)] + code;
    rank /= 64n;
  } while (rank);
  return code;
}
const maxCodeLength = base64(queueCounts.at(-1)! - 1n).length;

/**
 * The first 26 games use length, then permutation rank. Later games append
 * blocks by greatest wire ID, length, that ID's position, and the remaining
 * permutation. Existing ranks stay fixed. Ranks have no gaps, so the worst-
 * case length is minimal for a base-64 number without a database/version prefix.
 */
export function encodeLineup(ids: readonly string[]): string {
  const indices = ids.map((id) =>
    lineupLinkIds.indexOf(id as (typeof lineupLinkIds)[number]),
  );
  if (
    !indices.length ||
    indices.includes(-1) ||
    new Set(indices).size !== indices.length
  )
    throw new Error("A lineup must contain distinct known games.");
  const greatest = Math.max(...indices);
  const initial = greatest < initialCatalogSize;
  const size = initial ? initialCatalogSize : greatest;
  const remaining = Array.from({ length: size }, (_, i) => i);
  let rank = 0n;
  for (const index of indices) {
    if (!initial && index === greatest) continue;
    const digit = remaining.indexOf(index);
    rank = rank * BigInt(remaining.length) + BigInt(digit);
    remaining.splice(digit, 1);
  }
  if (!initial)
    rank +=
      queueCounts[greatest] +
      BigInt(indices.indexOf(greatest)) *
        permutations[greatest][indices.length - 1];
  for (let k = 1; k < indices.length; k++)
    rank += initial
      ? permutations[size][k]
      : BigInt(k) * permutations[size][k - 1];
  return base64(rank);
}

/** Reject malformed, noncanonical, oversized, and not-yet-supported ranks. */
export function decodeLineup(code: string): string[] | null {
  if (
    !code.length ||
    code.length > maxCodeLength ||
    (code.length > 1 && code[0] === "A")
  )
    return null;
  let rank = 0n;
  for (const char of code) {
    const digit = alphabet.indexOf(char);
    if (digit < 0) return null;
    rank = rank * 64n + BigInt(digit);
  }
  if (rank >= queueCounts.at(-1)!) return null;
  let size = initialCatalogSize,
    length = 1,
    position: number | undefined;
  if (rank < queueCounts[initialCatalogSize]) {
    while (rank >= permutations[size][length]) {
      rank -= permutations[size][length];
      length++;
    }
  } else {
    while (rank >= queueCounts[size + 1]) size++;
    rank -= queueCounts[size];
    while (rank >= BigInt(length) * permutations[size][length - 1]) {
      rank -= BigInt(length) * permutations[size][length - 1];
      length++;
    }
    const block = permutations[size][length - 1];
    position = Number(rank / block);
    rank %= block;
    length--;
  }
  const remaining = Array.from({ length: size }, (_, i) => i);
  const indices: number[] = [];
  for (let i = 0; i < length; i++) {
    const weight = permutations[size - i - 1][length - i - 1];
    const digit = Number(rank / weight);
    rank %= weight;
    indices.push(remaining.splice(digit, 1)[0]);
  }
  if (position !== undefined) indices.splice(position, 0, size);
  return indices.map((i) => lineupLinkIds[i]);
}
