import type { JsonValue } from "./types.js";

type Preparation = "json" | "visual" | "rot" | "extra" | "chess";
type Transport = () => Promise<Response>;
type Host = Window & {
  dailyoDataset?: typeof cachedDataset;
  dailyoRushPuzzle?: typeof prepareRushPuzzle;
};
const datasets = new Map<string, Promise<unknown>>();

async function readDataset(
  path: string,
  preparation: Preparation,
  transport: Transport,
) {
  const response = await transport();
  if (!response.ok) throw new Error("Game data unavailable");
  // Parse in the host's realm so cached data does not retain a removed iframe.
  const raw = JSON.parse(await response.text()) as JsonValue;
  const game = path
    .split("/")
    .at(-1)!
    .replace(/\.json$/, "");
  if (preparation === "visual") {
    const { isVisualGame, prepareVisual } =
      await import("./games/visual-puzzles.js");
    if (!isVisualGame(game)) throw new Error("Unknown visual game");
    return prepareVisual(game, raw);
  }
  if (preparation === "rot") {
    const { preparePuzzles } = await import("./games/rot-puzzles.js");
    return preparePuzzles(game, raw);
  }
  if (preparation === "chess") {
    const { prepareChess } = await import("./games/chess-puzzles.js");
    return prepareChess(raw);
  }
  if (preparation === "extra") {
    const { prepareExtra } = await import("./games/extra-puzzles.js");
    const dictionary =
      game === "ladderrot"
        ? await cachedDataset("/games/data/ladder-words.json", "json")
        : undefined;
    return prepareExtra(game, raw, dictionary as JsonValue);
  }
  return raw;
}

function cachedDataset(
  path: string,
  preparation: Preparation = "json",
  transport: Transport = () => fetch(path),
): Promise<unknown> {
  const key = `${preparation}:${path}`;
  const saved = datasets.get(key);
  if (saved) return saved;
  const pending = readDataset(path, preparation, transport).catch((error) => {
    if (datasets.get(key) === pending) datasets.delete(key);
    throw error;
  });
  // One host page owns at most 32 datasets; navigation clears the cache.
  if (datasets.size >= 32) datasets.delete(datasets.keys().next().value!);
  datasets.set(key, pending);
  return pending;
}

export function enableDatasetCache() {
  (window as Host).dailyoDataset = cachedDataset;
  (window as Host).dailyoRushPuzzle = prepareRushPuzzle;
}

// Select in the host's realm as well as loading there: cached decks must not
// retain the window of a discarded round. Run caches are bounded at their owner.
async function prepareRushPuzzle(
  game: string,
  seed: string,
  round: number,
): Promise<unknown> {
  if (game === "anagram" || game === "numbertarget") {
    const { anagramPuzzle, numberPuzzle, withAnagramAnswers } =
      await import("./games/quick-puzzles.js");
    if (game === "numbertarget") return numberPuzzle(seed, round);
    const puzzle = anagramPuzzle(seed, round);
    return puzzle.letters.length === 5
      ? withAnagramAnswers(
          puzzle,
          await cachedDataset("/games/data/wordguess-guesses.json"),
        )
      : puzzle;
  }
  if (game === "chessrot") {
    const { chessSet } = await import("./games/chess-puzzles.js");
    return chessSet(
      (await cachedDataset(
        "/games/data/chessrot.json",
        "chess",
      )) as import("./games/chess-puzzles.js").ChessData,
      seed,
      { rush: round },
    );
  }
  const { isVisualGame, visualSet } = await import("./games/visual-puzzles.js");
  if (isVisualGame(game)) {
    const rows = (await cachedDataset(
      `/games/data/${game}.json`,
      "visual",
    )) as import("./games/visual-puzzles.js").VisualItem[];
    return visualSet(game, rows, seed, true, round);
  }
  if (["maprot", "yearrot", "borderrot", "shaperot"].includes(game)) {
    const { puzzleDeck, makeSet, roundCount } =
      await import("./games/rot-puzzles.js");
    const data = (await cachedDataset(
      `/games/data/${game}.json`,
      "rot",
    )) as import("./games/rot-types.js").RotData;
    const deck = puzzleDeck(game, data, seed);
    const position = round % deck.length,
      index = position % roundCount;
    return makeSet(game, data, seed, position - index, "standard", deck)[index];
  }
  if (["flags", "languages", "vocabulary", "capitalrot"].includes(game)) {
    const { cachedRun, shuffle, quizPool } = await import("./daily/puzzles.js");
    const items = (await cachedDataset(
      `/games/data/${game}.json`,
    )) as import("./types.js").QuizItem[];
    const deck = cachedRun(items, `${game}:${seed}`, () =>
      shuffle(quizPool(items, game, seed), seed),
    );
    return deck[round % deck.length];
  }
  throw new Error("Unknown Rush game");
}

export function loadRushPuzzle<T>(
  game: string,
  seed: string,
  round: number,
): Promise<T> {
  return (datasetHost().dailyoRushPuzzle ?? prepareRushPuzzle)(
    game,
    seed,
    round,
  ) as Promise<T>;
}

function datasetHost(): Host {
  try {
    if (
      window.parent !== window &&
      window.parent.location.origin === location.origin
    )
      return window.parent as Host;
  } catch {}
  return window as Host;
}

export function loadDataset<T = JsonValue>(
  path: string,
  preparation: Preparation = "json",
): Promise<T> {
  const host = datasetHost();
  // Let the first child reuse its HTML preload. Preparation and cache ownership
  // stay in the host; later rounds share the same in-flight or fulfilled promise.
  return (
    host.dailyoDataset
      ? host.dailyoDataset(path, preparation, () => fetch(path))
      : readDataset(path, preparation, () => fetch(path))
  ) as Promise<T>;
}
