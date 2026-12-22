import { cachedRun, releasedPool, seededDeck } from "../daily/puzzles.js";
import type { Coordinate, JsonValue } from "../types.js";
import type {
  RotData,
  RotState,
  RotQuestion,
  RotAnswer,
  RotAction,
  CountryGraph,
  BorderRow,
  Country,
  Place,
  ShapeRow,
  YearEvent,
  YearQuestion,
} from "./rot-types.js";
import type { PracticeDifficulty } from "./difficulty.js";
import { roundCount } from "./game-rules.js";
export { roundCount };
export const EARTH_RADIUS_KM = 6371;

export function borderGraph(data: RotData): CountryGraph {
  if (data.kind !== "borderrot") throw new Error("Border data unavailable");
  return data.graph;
}

const isCoordinate = (
  point: JsonValue | RotAnswer | undefined,
): point is Coordinate =>
  Array.isArray(point) &&
  point.length === 2 &&
  point.every(
    (value, index) =>
      typeof value === "number" &&
      Number.isFinite(value) &&
      Math.abs(value) <= [180, 90][index],
  );
const distinct = (values: readonly JsonValue[]) =>
  new Set(values).size === values.length;

export function distanceKm([lonA, latA]: Coordinate, [lonB, latB]: Coordinate) {
  const radians = Math.PI / 180;
  const arc =
    Math.sin(((latB - latA) * radians) / 2) ** 2 +
    Math.cos(latA * radians) *
      Math.cos(latB * radians) *
      Math.sin(((lonB - lonA) * radians) / 2) ** 2;
  return Math.round(
    2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(Math.min(1, arc))),
  );
}

const maxBorderCountries = 7;

function shortestRoutes(graph: CountryGraph, start: string) {
  const routes = new Map([[start, [start]]]);
  for (const [country, path] of routes) {
    if (path.length === maxBorderCountries) continue;
    for (const neighbour of graph.get(country)!.neighbours) {
      if (!routes.has(neighbour)) routes.set(neighbour, [...path, neighbour]);
    }
  }
  return routes;
}

const outline = (value: JsonValue | undefined) =>
  typeof value === "string" && /^(?:M[\d.,L-]+Z)*$/.test(value);

function prepareShapes(raw: JsonValue): RotData {
  if (
    !raw ||
    Array.isArray(raw) ||
    typeof raw !== "object" ||
    !Array.isArray(raw.countries) ||
    !Array.isArray(raw.shapes) ||
    !Array.isArray(raw.world) ||
    !raw.world.every(outline) ||
    !raw.countries.every(
      (row) =>
        Array.isArray(row) &&
        row.length === 2 &&
        typeof row[0] === "string" &&
        /^[A-Z]{2}$/.test(row[0]) &&
        typeof row[1] === "string" &&
        row[1].trim(),
    )
  )
    throw new Error("Invalid shapes");
  const countries: Country[] = (raw.countries as [string, string][]).map(
    ([id, name]) => ({ id, name, neighbours: [] }),
  );
  const known = new Set(countries.map(({ id }) => id));
  if (
    known.size !== countries.length ||
    !raw.shapes.every(
      (row) =>
        Array.isArray(row) &&
        row.length === 4 &&
        typeof row[0] === "string" &&
        known.has(row[0]) &&
        [1, 2, 3].includes(row[1] as number) &&
        outline(row[2]) &&
        (row[2] as string).length > 0 &&
        outline(row[3]),
    ) ||
    !distinct((raw.shapes as ShapeRow[]).map(([id]) => id))
  )
    throw new Error("Invalid shapes");
  return {
    kind: "shaperot",
    countries,
    items: raw.shapes as ShapeRow[],
    world: raw.world as string[],
  };
}

/** Recognisability tiers each practice level draws from; Daily and Rush use standard. */
const shapeLevels: Record<PracticeDifficulty, number[]> = {
  easy: [1],
  standard: [1, 2],
  hard: [3],
};

/** The outlines a Shapes level can ask. */
export const shapePool = (
  data: Extract<RotData, { kind: "shaperot" }>,
  difficulty: PracticeDifficulty = "standard",
) => data.items.filter(([, level]) => shapeLevels[difficulty].includes(level));

/** The city's name, with its country when another city shares the name. */
export function cityName([city, country]: Place, places: Place[]) {
  return places.filter(([name]) => name === city).length > 1
    ? `${city}, ${country}`
    : city;
}

export function preparePuzzles(kind: string, raw: JsonValue): RotData {
  if (kind === "shaperot") return prepareShapes(raw);
  if (kind === "maprot") {
    if (
      !raw ||
      Array.isArray(raw) ||
      typeof raw !== "object" ||
      typeof raw.land !== "string" ||
      !/^M[MLZ\d.,-]+$/.test(raw.land) ||
      !Array.isArray(raw.places) ||
      raw.places.length < roundCount ||
      !raw.places.every(
        (row) =>
          Array.isArray(row) &&
          row.length === 4 &&
          row
            .slice(0, 2)
            .every((value) => typeof value === "string" && value.trim()) &&
          isCoordinate(row.slice(2)),
      )
    )
      throw new Error("Invalid atlas");
    return { kind: "maprot", land: raw.land, items: raw.places as Place[] };
  }
  if (kind === "yearrot") {
    if (
      !Array.isArray(raw) ||
      raw.length < roundCount + 2 ||
      !raw.every(
        (row) =>
          Array.isArray(row) &&
          row.length === 2 &&
          Number.isInteger(row[0]) &&
          typeof row[1] === "string" &&
          row[1].trim(),
      ) ||
      new Set((raw as YearEvent[]).map((row) => row[0])).size <
        roundCount + 2 ||
      !distinct((raw as YearEvent[]).map((row) => row[1].trim().toLowerCase()))
    )
      throw new Error("Invalid timeline");
    return { kind: "yearrot", items: raw as YearEvent[] };
  }
  if (
    kind !== "borderrot" ||
    !Array.isArray(raw) ||
    !raw.every(
      (row) =>
        Array.isArray(row) &&
        row.length === 3 &&
        typeof row[0] === "string" &&
        /^[A-Z]{2}$/.test(row[0]) &&
        typeof row[1] === "string" &&
        row[1].trim() &&
        Array.isArray(row[2]) &&
        distinct(row[2]),
    )
  ) {
    throw new Error("Invalid land borders");
  }
  const rows = raw as BorderRow[];
  const graph = new Map(
    rows.map(([id, name, neighbours]) => [id, { id, name, neighbours }]),
  );
  if (
    graph.size !== raw.length ||
    rows.some(([id, , neighbours]) =>
      neighbours.some(
        (next) => next === id || !graph.get(next)?.neighbours.includes(id),
      ),
    )
  ) {
    throw new Error("Invalid land borders");
  }
  const items = [];
  for (const country of graph.keys()) {
    for (const [target, route] of shortestRoutes(graph, country)) {
      if (country < target && route.length >= 4) items.push(route);
    }
  }
  if (items.length < roundCount) throw new Error("No land routes");
  return { kind: "borderrot", graph, items };
}

function uniqueYears(events: YearEvent[]): YearEvent[] {
  const years = new Set<number>();
  return events.filter(([year]) => {
    if (years.has(year)) return false;
    years.add(year);
    return true;
  });
}

// All event variants participate in the seeded shuffle. Keep one per year in
// each run so the timeline, future questions and Rush offsets remain unambiguous.
export function puzzleDeck(kind: string, data: RotData, seed: string) {
  return cachedRun(data, `${kind}:${seed}`, () => {
    if (data.kind === "shaperot") return seededDeck(seed, shapePool(data));
    const deck = seededDeck<Place | YearEvent | string[]>(
      seed,
      releasedPool<Place | YearEvent | string[]>(kind, data.items, seed),
    );
    return kind === "yearrot" ? uniqueYears(deck as YearEvent[]) : deck;
  });
}

export function makeSet(
  kind: string,
  data: RotData,
  seed: string,
  offset = 0,
  difficulty: PracticeDifficulty = "standard",
  preparedDeck?: Array<RotData["items"][number]>,
): RotQuestion[] {
  if (data.kind === "shaperot")
    return (
      (preparedDeck as ShapeRow[] | undefined) ??
      seededDeck(seed, shapePool(data, difficulty))
    ).slice(offset, offset + roundCount);
  const deck = (preparedDeck ?? puzzleDeck(kind, data, seed)) as (
    Place | YearEvent | string[]
  )[];
  const questions = deck.slice(offset, offset + roundCount);
  if (kind === "yearrot") {
    const anchors = [0, 1].map(
      (index) =>
        deck[(offset + questions.length + index) % deck.length] as YearEvent,
    );
    const available =
      difficulty === "standard"
        ? []
        : uniqueYears(data.items as YearEvent[])
            .filter(
              (row) => !(questions as YearEvent[]).some((q) => q[0] === row[0]),
            )
            .sort((a, b) => a[0] - b[0]);
    return (questions as YearEvent[]).map((event, index) => {
      const previous = (questions as YearEvent[]).slice(0, index);
      if (difficulty === "standard")
        return {
          event,
          timeline: [...anchors, ...previous].sort((a, b) => a[0] - b[0]),
        };
      let selected: YearEvent[];
      if (difficulty === "easy") {
        selected = [
          available[Math.floor((available.length - 1) * 0.25)],
          available[Math.ceil((available.length - 1) * 0.75)],
        ];
      } else {
        const before = available.filter((row) => row[0] < event[0]).at(-1);
        const after = available.find((row) => row[0] > event[0]);
        selected =
          before && after
            ? [before, after]
            : [...available]
                .sort(
                  (a, b) =>
                    Math.abs(a[0] - event[0]) - Math.abs(b[0] - event[0]),
                )
                .slice(0, 2);
      }
      return {
        event,
        timeline: [...selected, ...previous].sort((a, b) => a[0] - b[0]),
      };
    });
  }
  if (kind === "borderrot") {
    return (questions as string[][]).map((route, index) =>
      index % 2 ? [...route].reverse() : route,
    );
  }
  return questions as Place[];
}

export const newSession = (seed: string): RotState => ({
  seed,
  index: 0,
  answers: [],
  draft: [],
});
export const phase = (state: RotState) =>
  state.index === roundCount
    ? "complete"
    : state.answers.length > state.index
      ? "review"
      : "guess";

function validPath(
  graph: CountryGraph,
  question: string[],
  path: JsonValue | RotAnswer,
): path is string[] {
  if (
    !Array.isArray(path) ||
    path.length >= graph.size ||
    !path.every((country): country is string => typeof country === "string") ||
    !distinct([question[0], ...path])
  )
    return false;
  const countries = path as string[];
  return countries.every(
    (country, index) =>
      graph
        .get(index ? countries[index - 1] : question[0])
        ?.neighbours.includes(country) &&
      (country !== question.at(-1) || index === path.length - 1),
  );
}

export function restoreSession(
  kind: string,
  data: RotData,
  questions: RotQuestion[],
  candidate: RotState | null,
  seed: string,
): RotState {
  if (
    !candidate ||
    candidate.seed !== seed ||
    !Number.isInteger(candidate.index) ||
    candidate.index < 0 ||
    candidate.index > roundCount ||
    !Array.isArray(candidate.answers) ||
    !Array.isArray(candidate.draft) ||
    candidate.answers.length < candidate.index ||
    candidate.answers.length > Math.min(candidate.index + 1, roundCount)
  )
    return newSession(seed);
  const valid = candidate.answers.every((answer, index) => {
    const question = questions[index];
    if (data.kind === "shaperot")
      return (
        answer === null ||
        (typeof answer === "string" &&
          data.countries.some(({ id }) => id === answer))
      );
    if (kind === "maprot") return isCoordinate(answer);
    if (kind === "yearrot")
      return (
        typeof answer === "number" &&
        Number.isInteger(answer) &&
        answer >= 0 &&
        answer <= (question as YearQuestion).timeline.length
      );
    return (
      answer === null ||
      (validPath(borderGraph(data), question as string[], answer) &&
        answer.at(-1) === (question as string[]).at(-1))
    );
  });
  const draft = candidate.draft;
  const validDraft =
    draft.length === 0 ||
    (phase(candidate) === "guess" &&
      (kind === "maprot"
        ? isCoordinate(draft)
        : kind === "borderrot" &&
          validPath(
            borderGraph(data),
            questions[candidate.index] as string[],
            draft,
          ) &&
          draft.at(-1) !== (questions[candidate.index] as string[]).at(-1)));
  return valid && validDraft ? candidate : newSession(seed);
}

export function transition(
  kind: string,
  data: RotData,
  questions: RotQuestion[],
  state: RotState,
  action: RotAction,
): RotState {
  const current = phase(state);
  if (current === "review" && action.type === "next")
    return { ...state, index: state.index + 1 };
  if (current !== "guess") return state;
  const question = questions[state.index];
  const submit = (answer: RotAnswer): RotState => ({
    ...state,
    answers: [...state.answers, answer],
    draft: [],
  });

  if (data.kind === "shaperot") {
    if (action.type === "skip") return submit(null);
    if (
      action.type === "name" &&
      data.countries.some(({ id }) => id === action.country)
    )
      return submit(action.country);
  } else if (kind === "maprot") {
    if (action.type === "clear-position" && state.draft.length)
      return { ...state, draft: [] };
    if (action.type === "position" && isCoordinate(action.point))
      return { ...state, draft: action.point };
    if (action.type === "submit" && isCoordinate(state.draft))
      return submit(state.draft);
  } else if (kind === "yearrot") {
    if (
      action.type === "place" &&
      Number.isInteger(action.slot) &&
      action.slot >= 0 &&
      action.slot <= (question as YearQuestion).timeline.length
    )
      return submit(action.slot);
  } else {
    if (action.type === "skip") return submit(null);
    if (action.type === "undo" && state.draft.length)
      return { ...state, draft: state.draft.slice(0, -1) };
    if (action.type === "add") {
      const path = [...(state.draft as string[]), action.country];
      if (validPath(borderGraph(data), question as string[], path)) {
        return action.country === (question as string[]).at(-1)
          ? submit(path)
          : { ...state, draft: path };
      }
    }
  }
  return state;
}

export function scoreAnswer(
  kind: string,
  question: RotQuestion,
  answer: RotAnswer,
): number {
  if (kind === "maprot")
    return distanceKm(
      (question as Place).slice(2) as Coordinate,
      answer as Coordinate,
    );
  if (kind === "shaperot") return Number(answer === (question as ShapeRow)[0]);
  if (kind === "yearrot") {
    const q = question as YearQuestion;
    return Number(
      answer === q.timeline.filter(([year]) => year < q.event[0]).length,
    );
  }
  return Number(
    Array.isArray(answer) &&
      answer.length === (question as string[]).length - 1,
  );
}

export function rankingPuzzle(kind: string, questions: RotQuestion[]) {
  if (kind === "maprot") {
    // Retain the existing ranking identity for the same city and coordinates.
    return JSON.stringify(
      (questions as Place[]).map(([name, country, ...point]) => [
        name === "Astana" && country === "Kazakhstan" ? "Nur-Sultan" : name,
        country,
        ...point,
      ]),
    );
  }
  if (kind === "borderrot") return JSON.stringify([2, questions]);
  // Outlines are data; the countries asked identify the puzzle.
  if (kind === "shaperot")
    return JSON.stringify((questions as ShapeRow[]).map(([id]) => id));
  return JSON.stringify(
    kind === "yearrot"
      ? (questions as YearQuestion[]).map(({ event, timeline }) => [
          event[0],
          ...timeline.map(([year]) => year),
        ])
      : questions,
  );
}

export function scoreSet(
  kind: string,
  questions: RotQuestion[],
  answers: RotAnswer[],
) {
  const scores = answers.map((answer, index) =>
    scoreAnswer(kind, questions[index], answer),
  );
  return { scores, total: scores.reduce((sum, score) => sum + score, 0) };
}
