import { shuffle } from "../daily/puzzles.js";
import {
  rareCategories,
  type RareCategory,
  type RareAnswer,
} from "./rare-data.js";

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
export function rareDeck(seed: string) {
  return shuffle(rareCategories, `rare:v1:${seed}`).slice(0, rareRounds);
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
  let text = value.trim();
  if (category.id === "parks")
    text = text.replace(/\s+national\s+park(?:\s+and\s+preserve)?$/i, "");
  const key = normalizeRare(text);
  return key
    ? category.answers.find((a) =>
        [a.name, ...a.aliases].some((v) => normalizeRare(v) === key),
      )
    : undefined;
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
