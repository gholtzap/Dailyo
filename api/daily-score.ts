import type { WorldCity } from "../src/types.js";
import {
  visualGames,
  isVisualGame,
  prepareVisual,
  visualSet,
  visualPuzzle,
  gradeVisual,
} from "../src/games/visual-puzzles.js";
import type {
  VisualGame,
  VisualItem,
  VisualQuestion,
} from "../src/games/visual-puzzles.js";
import {
  chessPuzzleId,
  chessSet,
  gradeChess,
  prepareChess,
} from "../src/games/chess-puzzles.js";
import type { ChessData, ChessPuzzle } from "../src/games/chess-puzzles.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import type {
  Network,
  Challenge,
  TrainState,
  DraftLeg,
  QuizItem,
  JsonValue,
  RankResponse,
} from "../src/types.js";
import type { ExtraData, ExtraPuzzle } from "../src/games/extra-types.js";
import type {
  RotData,
  RotQuestion,
  RotAnswer,
} from "../src/games/rot-types.js";
type CachedPuzzle =
  | { id: string; questions: VisualQuestion[] }
  | { id: string; puzzles: ChessPuzzle[] }
  | { id: string; challenge: Challenge }
  | ExtraPuzzle
  | { id: string; questions: RotQuestion[] }
  | { id: string; deck: QuizItem[] };
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  scorePool,
  takeScoreRequest,
  recordScore,
  logScoreFailure,
} from "../lib/score-store.js";
import { jsonReply } from "../lib/json-reply.js";
import { createRouter, MAX_GUESSES } from "../src/router.js";
import { trainTransition } from "../src/verified/train-state.js";
import {
  dailyDate,
  dailyChallenge,
  worldDailyChallenge,
  quizDeck,
  quizOptions,
  quizPuzzle,
  trainPuzzle,
} from "../src/daily/puzzles.js";
import {
  makeSet,
  preparePuzzles,
  rankingPuzzle,
  restoreSession,
  roundCount,
  scoreSet,
} from "../src/games/rot-puzzles.js";

import {
  admissionKey,
  browserOriginAllowed,
  burstRetryAfter,
  clientNetwork,
  cookieIdentity,
  playerCookie,
  readScoreBody,
  requestNetworkKey,
  secondsUntilPeriodEnd,
} from "../lib/score-protection.js";
import {
  extraGames,
  extraPuzzle,
  lowerIsBetter,
  prepareExtra,
  replayExtra,
} from "../src/games/extra-puzzles.js";

const rotGames = ["maprot", "yearrot", "borderrot", "shaperot"];
const games = [
  "train",
  "flags",
  "languages",
  "vocabulary",
  "capitalrot",
  ...rotGames,
  ...extraGames,
  ...visualGames,
  "chessrot",
];
const data = new Map<string, Network | Challenge[] | QuizItem[] | JsonValue>();
const visualData = new Map<VisualGame, VisualItem[]>();
let chessData: ChessData | undefined;
const rotData = new Map<string, RotData | ExtraData>();
const dailyPuzzles = new Map<string, { day: string; puzzle: CachedPuzzle }>();
let train:
  | {
      network: Network;
      challenges: Challenge[];
      router: ReturnType<typeof createRouter>;
    }
  | undefined;
const worldTrains = new Map<
  string,
  {
    network: Network;
    challenges: Challenge[];
    router: ReturnType<typeof createRouter>;
  }
>();
let lastAdmissionCleanup: number | undefined;

function readJson<T>(path: string): T {
  return JSON.parse(
    readFileSync(new URL("../dist/" + path, import.meta.url), "utf8"),
  ) as T;
}

function readData<T = JsonValue>(path: string): T {
  if (!data.has(path)) data.set(path, readJson(path));
  return data.get(path) as T;
}

function puzzleFor<T extends CachedPuzzle>(
  game: string,
  day: string,
  prepare: () => T,
): T {
  const cached = dailyPuzzles.get(game);
  if (cached?.day === day) return cached.puzzle as T;
  const puzzle = prepare();
  dailyPuzzles.set(game, { day, puzzle });
  return puzzle;
}

export function grade(
  puzzle: string,
  game: string,
  day: string,
  answers: JsonValue[],
): number | undefined {
  if (isVisualGame(game)) {
    if (!visualData.has(game))
      visualData.set(
        game,
        prepareVisual(game, readData(`games/data/${game}.json`)),
      );
    const expected = puzzleFor(game, day, () => {
      const questions = visualSet(game, visualData.get(game)!, day);
      return { id: visualPuzzle(questions), questions };
    });
    if (puzzle !== expected.id) return;
    return gradeVisual(game, expected.questions, answers);
  }
  if (game === "chessrot") {
    chessData ??= prepareChess(readData("games/data/chessrot.json"));
    const expected = puzzleFor(game, day, () => {
      const puzzles = chessSet(chessData!, day);
      return { id: chessPuzzleId(puzzles), puzzles };
    });
    if (puzzle !== expected.id) return;
    return gradeChess(expected.puzzles, answers);
  }
  if (game === "train") {
    const defaultTrain = () => {
      if (!train) {
        const network = readData<Network>("data/network.json");
        train = {
          network,
          challenges: readData<Challenge[]>("data/challenges.json"),
          router: createRouter(network),
        };
      }
      return train;
    };
    let selected: NonNullable<typeof train>;
    let city: WorldCity | undefined;
    let version: unknown;
    try {
      version = JSON.parse(puzzle)?.[0];
    } catch {
      return;
    }
    if (typeof version === "string" && version.startsWith("world-")) {
      city = readData<WorldCity[]>("world-data/cities.json").find(
        (item) => item.feedVersion === version,
      );
      if (!city) return;
      if (!worldTrains.has(city.slug)) {
        if (worldTrains.size >= 3)
          worldTrains.delete(worldTrains.keys().next().value!);
        const original =
          city.slug === "nyc"
            ? readData<Network>("data/network.json")
            : readJson<Network>(`world-data/${city.slug}/network.json`);
        const network = {
          ...original,
          metadata: { ...original.metadata, feedVersion: city.feedVersion },
        };
        const challenges =
          city.slug === "nyc"
            ? readData<Challenge[]>("data/challenges.json")
            : readJson<Challenge[]>(`world-data/${city.slug}/challenges.json`);
        worldTrains.set(city.slug, {
          network,
          challenges,
          router: createRouter(network),
        });
      }
      selected = worldTrains.get(city.slug)!;
    } else selected = defaultTrain();
    const { network, challenges, router } = selected;
    const { id, challenge } = puzzleFor(
      city ? `train-world:${city.slug}` : game,
      day,
      () => {
        const challenge = city
          ? worldDailyChallenge(challenges, day, city!.slug)
          : dailyChallenge(challenges, day);
        return { id: trainPuzzle(network, challenge), challenge };
      },
    );
    if (puzzle !== id || answers.length < 1 || answers.length > MAX_GUESSES)
      return;
    let state: TrainState = { phase: "planning", challenge, legs: [] };
    for (const guess of answers) {
      if (
        !Array.isArray(guess) ||
        !guess.length ||
        guess.length > 6 ||
        state.phase !== "planning"
      )
        return;
      const draft: DraftLeg[] = [];
      for (const leg of guess) {
        if (
          !leg ||
          typeof leg !== "object" ||
          Array.isArray(leg) ||
          typeof leg.route !== "string" ||
          !Object.hasOwn(network.routes, leg.route)
        )
          return;
        if (leg.to === undefined) draft.push({ route: leg.route });
        else {
          if (
            typeof leg.to !== "string" ||
            !Object.hasOwn(network.stations, leg.to)
          )
            return;
          draft.push({ route: leg.route, to: leg.to });
        }
      }
      const next = trainTransition(state, { type: "submit", draft }, router);
      if (next === state) return;
      state = next;
    }
    return state.phase === "revealed" ? state.result?.score : undefined;
  }

  if (extraGames.includes(game)) {
    if (!rotData.has(game))
      rotData.set(
        game,
        prepareExtra(
          game,
          readData("games/data/" + game + ".json"),
          game === "ladderrot"
            ? readData("games/data/ladder-words.json")
            : undefined,
        ),
      );
    const expected = puzzleFor(game, day, () =>
      extraPuzzle(game, rotData.get(game) as ExtraData, day),
    );
    if (puzzle !== expected.id) return;
    const completed = replayExtra(game, expected, answers);
    if (completed?.phase === "complete" && completed.score !== null)
      return completed.score;
    return;
  }

  const items = readData<JsonValue | QuizItem[]>(
    "games/data/" + game + ".json",
  );
  if (rotGames.includes(game)) {
    if (!rotData.has(game))
      rotData.set(game, preparePuzzles(game, items as JsonValue));
    const prepared = rotData.get(game) as RotData;
    const { id, questions } = puzzleFor(game, day, () => {
      const questions = makeSet(game, prepared, day);
      return { id: rankingPuzzle(game, questions), questions };
    });
    if (puzzle !== id) return;
    const candidate = {
      seed: day,
      index: roundCount,
      answers: answers as RotAnswer[],
      draft: [],
    };
    if (
      restoreSession(game, prepared, questions, candidate, day).index !==
      roundCount
    )
      return;
    return scoreSet(game, questions, answers as RotAnswer[]).total;
  }
  const { id, deck } = puzzleFor(game, day, () => {
    const deck = quizDeck(items as QuizItem[], game, day);
    return { id: quizPuzzle(deck), deck };
  });
  if (puzzle !== id || answers.length !== deck.length) return;
  let score = 0;
  for (const [index, item] of deck.entries()) {
    const options = quizOptions(
      items as QuizItem[],
      game,
      item,
      `daily:${game}:${day}:${index}`,
    );
    if (!options.some((option) => option.id === answers[index])) return;
    if (answers[index] === item.id) score++;
  }
  return score;
}

async function admitPlayer(secret: string, network: string, hour: number) {
  const pool = scorePool();
  if (lastAdmissionCleanup !== hour) {
    await pool.query("DELETE FROM daily_score_admissions WHERE hour < $1", [
      hour - 1,
    ]);
    lastAdmissionCleanup = hour;
  }
  const { rowCount } = await pool.query(
    `
    INSERT INTO daily_score_admissions (hour, network, admitted) VALUES ($1, $2, 1)
    ON CONFLICT (hour, network) DO UPDATE SET admitted = daily_score_admissions.admitted + 1
      WHERE daily_score_admissions.admitted < 60
    RETURNING admitted`,
    [hour, admissionKey(secret, hour, network)],
  );
  return (rowCount ?? 0) > 0;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  const reply = jsonReply<RankResponse | { error: string }>(res);
  const throttle = (seconds: number) => {
    res.setHeader("Retry-After", String(seconds));
    return reply(429, { error: "Too many score submissions" });
  };
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return reply(405, { error: "Use POST" });
  }
  if (!process.env.DATABASE_URL)
    return reply(404, { error: "Rankings disabled" });
  const secret = process.env.DAILY_SCORE_SECRET;
  if (!secret || secret.length < 32)
    return reply(503, { error: "Daily ranking unavailable" });
  if (!browserOriginAllowed(req))
    return reply(403, { error: "Cross-origin request" });
  if (
    req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !==
      "application/json" ||
    (req.headers["content-encoding"] !== undefined &&
      req.headers["content-encoding"] !== "identity")
  ) {
    return reply(415, { error: "Expected uncompressed JSON" });
  }
  const network = clientNetwork(req);
  if (!network) return reply(503, { error: "Daily ranking unavailable" });
  const now = Date.now();
  const retry = burstRetryAfter(network, now);
  if (retry) return throttle(retry);
  const parsed = await readScoreBody(req);
  if (parsed.status === 413) return reply(413, { error: "Result too large" });
  if (parsed.status === 400) return reply(400, { error: "Invalid JSON" });

  const body = parsed.body;
  if (!body || typeof body !== "object" || Array.isArray(body))
    return reply(400, { error: "Expected a result object" });
  const { game, day, puzzle, answers } = body;
  if (
    typeof game !== "string" ||
    !games.includes(game) ||
    typeof day !== "string" ||
    day !== dailyDate() ||
    typeof puzzle !== "string" ||
    !Array.isArray(answers)
  ) {
    return reply(400, { error: "Expected a result for today’s puzzle" });
  }

  try {
    if (!(await takeScoreRequest(requestNetworkKey(secret, network))))
      return throttle(secondsUntilPeriodEnd(now, 60));
    const score = grade(puzzle, game, day, answers);
    if (score === undefined || !Number.isInteger(score))
      return reply(400, { error: "Invalid daily result" });

    const pool = scorePool();

    const identity = cookieIdentity(req.headers.cookie, secret);
    let player = identity.player;
    if (!player) {
      if (identity.legacy) {
        const existing = await pool.query(
          "SELECT 1 FROM daily_scores WHERE player = $1 LIMIT 1",
          [identity.legacy],
        );
        if (existing.rowCount) player = identity.legacy;
      }
      if (!player) {
        const hour = Math.floor(now / 3_600_000);
        if (!(await admitPlayer(secret, network, hour)))
          return throttle(secondsUntilPeriodEnd(now, 3600));
        player = randomUUID();
      }
      res.setHeader("Set-Cookie", playerCookie(player, secret));
    }
    const rank = await recordScore(
      [game, day, puzzle, player],
      score,
      lowerIsBetter(game),
    );
    return reply(200, rank);
  } catch (error) {
    logScoreFailure(error, "Daily score failed");
    return reply(503, { error: "Daily ranking unavailable" });
  }
}
