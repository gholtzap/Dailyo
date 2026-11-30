import { hash, lcg } from "../../daily/puzzles.js";

/** "D" is a filled disc, "R" a hollow ring; "" is an empty square. */
export type BalanceSymbol = "D" | "R";
/** A marker on the edge between two neighbouring squares, `a` before `b`. */
export interface BalanceEdge {
  a: number;
  b: number;
  same: boolean;
}
export interface BalancePuzzle {
  kind: "balance";
  size: 6;
  initial: string[];
  solution: string[];
  edges: BalanceEdge[];
}

const SIZE = 6;
// Each row and column holds three of each symbol, never three touching.
const patterns = Array.from({ length: 1 << SIZE }, (_, bits) =>
  Array.from({ length: SIZE }, (_, i) => ((bits >> i) & 1 ? "D" : "R")),
).filter(
  (line) =>
    line.filter((v) => v === "D").length === SIZE / 2 &&
    !/DDD|RRR/.test(line.join("")),
);
const lines = Array.from({ length: SIZE }, (_, n) => [
  Array.from({ length: SIZE }, (_, i) => n * SIZE + i),
  Array.from({ length: SIZE }, (_, i) => i * SIZE + n),
]).flat();

/**
 * Fills every square that row-by-row and column-by-column reasoning can
 * settle: a square is set when every arrangement of its line that fits the
 * symbols and markers already there agrees on it. This is the logic a person
 * uses, so a board this completes needs no guessing and has one answer.
 * Returns null when the board contradicts itself.
 */
export function balanceDeduce(
  initial: readonly string[],
  edges: readonly BalanceEdge[],
): string[] | null {
  const values = [...initial];
  const pairs = lines.map((line) =>
    edges.flatMap((e) => {
      const at = line.indexOf(e.a);
      return at >= 0 && line[at + 1] === e.b ? [{ at, same: e.same }] : [];
    }),
  );
  let changed = true;
  while (changed) {
    changed = false;
    for (const [n, line] of lines.entries()) {
      if (line.every((i) => values[i])) continue;
      const fits = patterns.filter(
        (p) =>
          line.every((cell, i) => !values[cell] || values[cell] === p[i]) &&
          pairs[n].every(({ at, same }) => (p[at] === p[at + 1]) === same),
      );
      if (!fits.length) return null;
      line.forEach((cell, i) => {
        if (!values[cell] && fits.every((p) => p[i] === fits[0][i])) {
          values[cell] = fits[0][i];
          changed = true;
        }
      });
    }
  }
  return values;
}

/** Up to `limit` complete answers, found by exhaustive search. */
export function balanceSolutions(
  p: { initial: readonly string[]; edges: readonly BalanceEdge[] },
  limit = 2,
): string[][] {
  const values = [...p.initial];
  const found: string[][] = [];
  if (!values.every((_, i) => !values[i] || fits(values, p.edges, i)))
    return found;
  function visit(cell: number) {
    if (found.length >= limit) return;
    if (cell === SIZE * SIZE) {
      found.push([...values]);
      return;
    }
    if (p.initial[cell]) return visit(cell + 1);
    for (const v of ["D", "R"]) {
      values[cell] = v;
      if (fits(values, p.edges, cell)) visit(cell + 1);
    }
    values[cell] = "";
  }
  visit(0);
  return found;
}

// Whether the square at `cell` keeps every rule with the squares filled so far.
function fits(
  values: readonly string[],
  edges: readonly BalanceEdge[],
  cell: number,
) {
  const v = values[cell];
  for (const line of lines) {
    const at = line.indexOf(cell);
    if (at < 0) continue;
    if (line.filter((i) => values[i] === v).length > SIZE / 2) return false;
    for (let start = at - 2; start <= at; start++)
      if (
        start >= 0 &&
        start + 2 < SIZE &&
        [0, 1, 2].every((k) => values[line[start + k]] === v)
      )
        return false;
  }
  return edges.every(
    (e) =>
      (e.a !== cell && e.b !== cell) ||
      !values[e.a] ||
      !values[e.b] ||
      (values[e.a] === values[e.b]) === e.same,
  );
}

/**
 * Squares and markers that break a rule outright: three touching in a line,
 * more than three of one symbol in a line, or a filled pair that disagrees
 * with its marker. A square that merely differs from the answer is not
 * marked, so this never gives the answer away.
 */
export function balanceConflicts(
  p: BalancePuzzle,
  values: readonly string[],
): { cells: number[]; edges: number[] } {
  const cells = new Set<number>();
  for (const line of lines) {
    for (let start = 0; start + 2 < SIZE; start++) {
      const run = line.slice(start, start + 3);
      const v = values[run[0]];
      if (v && run.every((i) => values[i] === v))
        run.forEach((i) => cells.add(i));
    }
    for (const v of ["D", "R"]) {
      const held = line.filter((i) => values[i] === v);
      if (held.length > SIZE / 2) held.forEach((i) => cells.add(i));
    }
  }
  const edges = p.edges.flatMap((e, n) =>
    values[e.a] && values[e.b] && (values[e.a] === values[e.b]) !== e.same
      ? [n]
      : [],
  );
  for (const n of edges) cells.add(p.edges[n].a).add(p.edges[n].b);
  return { cells: [...cells].sort((a, b) => a - b), edges };
}

/** Every square filled, the givens kept and no rule broken. */
export function balanceSolved(
  p: BalancePuzzle,
  values: readonly string[],
): boolean {
  if (
    values.length !== SIZE * SIZE ||
    !values.every(
      (v, i) =>
        (v === "D" || v === "R") && (!p.initial[i] || v === p.initial[i]),
    )
  )
    return false;
  const marks = balanceConflicts(p, values);
  return !marks.cells.length && !marks.edges.length;
}

export function formatSolveTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600),
    m = Math.floor(total / 60) % 60,
    s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/**
 * Builds the board for a seed: a random full answer, a few markers taken
 * from it, then every given and marker that logic does not need is removed,
 * in a seeded order. The board left is solvable by reasoning alone.
 */
export function makeBalance(seed: string): BalancePuzzle {
  const next = lcg(hash("balance:" + seed));
  const random = (n: number) => (next() >>> 8) % n;
  const shuffled = <T>(list: readonly T[]) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = random(i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const neighbours = Array.from({ length: SIZE * SIZE }, (_, a) => [
    ...(a % SIZE < SIZE - 1 ? [a + 1] : []),
    ...(a + SIZE < SIZE * SIZE ? [a + SIZE] : []),
  ]).flatMap((list, a) => list.map((b) => ({ a, b })));
  const solved = (initial: string[], edges: BalanceEdge[]) =>
    balanceDeduce(initial, edges)?.every(Boolean) ?? false;
  for (let attempt = 0; attempt < 200; attempt++) {
    const solution = randomAnswer(shuffled);
    let edges = shuffled(neighbours)
      .slice(0, 10)
      .map(({ a, b }) => ({ a, b, same: solution[a] === solution[b] }));
    const initial = [...solution];
    // A few more givens and markers than logic strictly needs keep the
    // board approachable without changing its single answer.
    for (const cell of shuffled(initial.map((_, i) => i))) {
      if (initial.filter(Boolean).length <= 6) break;
      initial[cell] = "";
      if (!solved(initial, edges)) initial[cell] = solution[cell];
    }
    // A marker between two givens tells the player nothing.
    edges = edges.filter((e) => !initial[e.a] || !initial[e.b]);
    for (const edge of shuffled(edges)) {
      if (edges.length <= 4) break;
      const fewer = edges.filter((e) => e !== edge);
      if (solved(initial, fewer)) edges = fewer;
    }
    const givens = initial.filter(Boolean).length;
    if (
      givens >= 6 &&
      givens <= 14 &&
      edges.length >= 3 &&
      edges.some((e) => e.same) &&
      edges.some((e) => !e.same)
    )
      return {
        kind: "balance",
        size: SIZE,
        initial,
        solution,
        // Reading order keeps saved conflict marks and labels stable.
        edges: edges.sort((x, y) => x.a - y.a || x.b - y.b),
      };
  }
  throw new Error("Could not construct a Balance board");
}

function randomAnswer(shuffled: <T>(list: readonly T[]) => T[]): string[] {
  const rows: string[][] = [];
  function place(): boolean {
    if (rows.length === SIZE) return true;
    for (const row of shuffled(patterns)) {
      rows.push(row);
      const ok = Array.from({ length: SIZE }, (_, c) =>
        rows.map((r) => r[c]).join(""),
      ).every(
        (column) =>
          !/DDD|RRR/.test(column) &&
          column.split("D").length - 1 <= SIZE / 2 &&
          column.split("R").length - 1 <= SIZE / 2,
      );
      if (ok && place()) return true;
      rows.pop();
    }
    return false;
  }
  place();
  return rows.flat();
}
