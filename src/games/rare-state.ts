import { shuffle } from "../daily/puzzles.js";
import {
  rareCategories,
  rareTriviaCategories,
  type RareCategory,
  type RareAnswer,
} from "./rare-data.js";

import { rareConsumerCategories, rareAnswerForms } from "./rare-bank.js";
import {
  rareVocabularyLaunch,
  rareVocabularyPracticePrefix,
  rareVocabularyDeck,
  rareVocabularyPracticeDeck,
} from "./rare-vocabulary.js";

import {
  rareCalendarCategories,
  rareCalendarDeck,
  rareCalendarLaunch,
  rareCalendarPracticePrefix,
  rarePracticeDeck,
} from "./rare-calendar.js";

export const rareRounds = 7;
export const rareSeconds = 25;
export const rareMaximum = rareRounds * 100;
export type RareResult = {
  answer: string;
  reason: "answer" | "skip" | "timeout";
};
type Progress = { results: RareResult[] };
export type RareState =
  | { phase: "ready" }
  | (Progress & {
      phase: "playing";
      deadline: number;
      draft: string;
      notice: string;
    })
  | (Progress & { phase: "feedback" | "complete" });
export type RareEvent =
  | { type: "start" | "next" | "skip" | "tick"; now: number }
  | { type: "draft" | "submit"; now: number; value: string };

// Current state | Event / guard | Next state / effect
// ready        | start         | playing, first 25-second deadline
// playing      | draft, before deadline | playing, save text
// playing      | invalid submit, before deadline | playing, retain text and deadline
// playing      | valid submit / skip / expired tick | feedback, append exactly one result
// feedback     | next, fewer than seven results | playing, new deadline
// feedback     | next, seven results | complete
// any          | any other or repeated event | unchanged
// Reload validates this shape and re-grades stored answers. An elapsed deadline
// finishes only the current round; feedback never consumes another round's time.
// Daily editions change only at a date boundary. Existing practice seeds remain
// v1; new practice seeds name their bank so reloads cannot silently change it.
export const rareConsumerLaunch = "2026-12-01";
export const rareConsumerPracticePrefix = "practice:everyday1-";
export const rareExpandedLaunch = "2026-12-02";
export const rareExpandedPracticePrefix = "practice:expanded1-";
export const newRarePracticeSeed = () =>
  `${rareVocabularyPracticePrefix}${crypto.randomUUID()}`;
export function rareDeck(seed: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(seed) && seed >= rareVocabularyLaunch)
    return rareVocabularyDeck(seed);
  if (seed.startsWith(rareVocabularyPracticePrefix))
    return rareVocabularyPracticeDeck(seed, []);
  if (/^\d{4}-\d{2}-\d{2}$/.test(seed) && seed >= rareCalendarLaunch)
    return rareCalendarDeck(seed);
  if (seed.startsWith(rareCalendarPracticePrefix))
    return rarePracticeDeck(seed, []);
  const daily = /^\d{4}-\d{2}-\d{2}$/.test(seed) && seed >= rareConsumerLaunch;
  const expanded =
    (/^\d{4}-\d{2}-\d{2}$/.test(seed) && seed >= rareExpandedLaunch) ||
    seed.startsWith(rareExpandedPracticePrefix);
  if (!daily && !seed.startsWith(rareConsumerPracticePrefix) && !expanded)
    return shuffle(rareCategories, `rare:v1:${seed}`).slice(0, rareRounds);
  const ordinal = Math.floor(
    (Date.parse(`${seed}T00:00:00Z`) -
      Date.parse(`${rareConsumerLaunch}T00:00:00Z`)) /
      86400000,
  );
  const pick = (pool: RareCategory[], key: string) => {
    const ordered = shuffle(
      pool,
      `rare:everyday1:${daily ? key : seed + ":" + key}`,
    );
    return ordered[daily ? ordinal % ordered.length : 0];
  };
  const everyday = shuffle(
    ["kitchen", "home", "out-and-about", "leisure"],
    `rare:everyday1:order:${seed}`,
  ).map((topic) =>
    pick(
      rareConsumerCategories.filter(
        (c) => c.group === "everyday" && c.topic === topic,
      ),
      topic,
    ),
  );
  const other = (group: "nature" | "entertainment" | "wildcard") =>
    pick(
      [
        ...rareConsumerCategories,
        ...(expanded ? rareTriviaCategories : []),
      ].filter((c) => c.group === group),
      expanded && group === "wildcard" ? "wildcard-expanded1" : group,
    );
  return [
    everyday[0],
    other("nature"),
    everyday[1],
    other("entertainment"),
    everyday[2],
    other("wildcard"),
    everyday[3],
  ];
}
export function normalizeRare(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9α-ω]/g, "");
}
export function gradeRare(
  category: RareCategory,
  value: string,
): RareAnswer | undefined {
  if (category.group && !category.id.startsWith("wordnet-"))
    return gradeConsumer(category, value);
  let text = value.trim();
  if (category.id === "parks")
    text = text.replace(/\s+national\s+park(?:\s+and\s+preserve)?$/i, "");
  const key = normalizeRare(text);
  if (!key) return undefined;
  let index = dictionaryIndexes.get(category);
  if (!index) {
    index = new Map();
    for (const answer of category.answers)
      for (const form of [answer.name, ...answer.aliases]) {
        const normalized = normalizeRare(form);
        if (!index.has(normalized)) index.set(normalized, answer);
      }
    dictionaryIndexes.set(category, index);
  }
  return index.get(key);
}
const dictionaryIndexes = new WeakMap<RareCategory, Map<string, RareAnswer>>();
const consumerKey = (value: string) =>
  normalizeRare(value.trim().replace(/^(?:a|an|the)\s+/i, ""));
const formsByCategory = new WeakMap<RareCategory, Map<string, RareAnswer[]>>();
function answerForms(category: RareCategory) {
  let forms = formsByCategory.get(category);
  if (!forms) {
    forms = new Map();
    for (const answer of category.answers)
      for (const form of rareAnswerForms(category, answer)) {
        const key = consumerKey(form);
        const matches = forms.get(key) ?? [];
        if (!matches.some((a) => a.name === answer.name)) matches.push(answer);
        forms.set(key, matches);
      }
    formsByCategory.set(category, forms);
  }
  return forms;
}
// A real answer from another category is not a typo (e.g. coaster -> toaster).
const knownConsumerWords = new Set(
  rareConsumerCategories.flatMap((c) => [...answerForms(c).keys()]),
);
const knownCalendarWords = new Set(
  rareCalendarCategories.flatMap((c) => [...answerForms(c).keys()]),
);
function oneTypo(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a === b) return true;
  let i = 0;
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
  if (a.length === b.length)
    return (
      a.slice(i + 1) === b.slice(i + 1) ||
      (a[i] === b[i + 1] &&
        a[i + 1] === b[i] &&
        a.slice(i + 2) === b.slice(i + 2))
    );
  return a.length > b.length
    ? a.slice(i + 1) === b.slice(i)
    : a.slice(i) === b.slice(i + 1);
}
function gradeConsumer(category: RareCategory, value: string) {
  const key = consumerKey(value);
  if (!key) return undefined;
  const forms = answerForms(category);
  const exact = forms.get(key);
  if (exact) return exact.length === 1 ? exact[0] : undefined;
  // No fuzzy matching of short inputs, digits, other known words or multiple
  // possible concepts. One insertion/deletion/substitution/transposition only.
  if (
    key.length < 5 ||
    /\d/.test(key) ||
    (category.edition ? knownCalendarWords : knownConsumerWords).has(key)
  )
    return undefined;
  const candidates = new Map<string, RareAnswer>();
  for (const [form, answers] of forms)
    if (form.length >= 5 && oneTypo(key, form))
      for (const answer of answers) candidates.set(answer.name, answer);
  return candidates.size === 1 ? [...candidates.values()][0] : undefined;
}
export function rareTotal(deck: RareCategory[], results: RareResult[]) {
  return results.reduce(
    (sum, result, i) =>
      sum +
      (result.reason === "answer"
        ? (gradeRare(deck[i], result.answer)?.points ?? 0)
        : 0),
    0,
  );
}
function finish(
  state: Extract<RareState, { phase: "playing" }>,
  answer: string,
  reason: RareResult["reason"],
): RareState {
  return { phase: "feedback", results: [...state.results, { answer, reason }] };
}
export function stepRare(
  deck: RareCategory[],
  state: RareState,
  event: RareEvent,
): RareState {
  if (state.phase === "ready" && event.type === "start")
    return {
      phase: "playing",
      results: [],
      deadline: event.now + rareSeconds * 1000,
      draft: "",
      notice: "",
    };
  if (state.phase === "feedback" && event.type === "next")
    return state.results.length === rareRounds
      ? { phase: "complete", results: state.results }
      : {
          phase: "playing",
          results: state.results,
          deadline: event.now + rareSeconds * 1000,
          draft: "",
          notice: "",
        };
  if (state.phase !== "playing") return state;
  const category = deck[state.results.length];
  if (event.now >= state.deadline) {
    const answer = gradeRare(category, state.draft);
    return finish(
      state,
      answer?.name ?? state.draft,
      answer ? "answer" : "timeout",
    );
  }
  if (event.type === "draft")
    return { ...state, draft: event.value.slice(0, 120), notice: "" };
  if (event.type === "skip") return finish(state, "", "skip");
  if (event.type === "submit") {
    const answer = gradeRare(category, event.value);
    return answer
      ? finish(state, answer.name, "answer")
      : {
          ...state,
          draft: event.value.slice(0, 120),
          notice: "That one’s not in the logbook. Try another answer.",
        };
  }
  return state;
}
export function restoreRare(
  deck: RareCategory[],
  raw: unknown,
  now: number,
): RareState {
  const ready: RareState = { phase: "ready" };
  if (!raw || typeof raw !== "object") return ready;
  const saved = raw as Record<string, unknown>;
  if (saved.phase === "ready") return ready;
  if (
    !["playing", "feedback", "complete"].includes(String(saved.phase)) ||
    !Array.isArray(saved.results)
  )
    return ready;
  const results: RareResult[] = [];
  if (saved.results.length > rareRounds) return ready;
  for (const [i, value] of saved.results.entries()) {
    if (
      !value ||
      typeof value !== "object" ||
      typeof value.answer !== "string" ||
      value.answer.length > 120 ||
      !["answer", "skip", "timeout"].includes(value.reason)
    )
      return ready;
    if (value.reason === "answer" && !gradeRare(deck[i], value.answer))
      return ready;
    if (value.reason === "skip" && value.answer !== "") return ready;
    results.push({ answer: value.answer, reason: value.reason });
  }
  if (saved.phase === "complete")
    return results.length === rareRounds
      ? { phase: "complete", results }
      : ready;
  if (saved.phase === "feedback")
    return results.length > 0 ? { phase: "feedback", results } : ready;
  if (
    results.length >= rareRounds ||
    typeof saved.deadline !== "number" ||
    !Number.isFinite(saved.deadline) ||
    saved.deadline > now + rareSeconds * 1000 ||
    typeof saved.draft !== "string" ||
    saved.draft.length > 120
  )
    return ready;
  return stepRare(
    deck,
    {
      phase: "playing",
      results,
      deadline: saved.deadline,
      draft: saved.draft,
      notice: "",
    },
    { type: "tick", now },
  );
}
