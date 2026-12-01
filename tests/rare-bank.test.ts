import { test } from "node:test";
import assert from "node:assert/strict";
import {
  rareConsumerCategories,
  rareAnswerForms,
} from "../src/games/rare-bank.js";
import { rareDeck, gradeRare, normalizeRare } from "../src/games/rare-state.js";

// These exhaustive data/compatibility checks protect cases a handful of browser
// journeys cannot cover: conflicting aliases, a changed issued deck, and rotation.
test("40 consumer questions have unambiguous answer forms and a range of discoveries", () => {
  assert.equal(rareConsumerCategories.length, 40);
  assert.equal(new Set(rareConsumerCategories.map((c) => c.id)).size, 40);
  for (const category of rareConsumerCategories) {
    assert.ok(category.answers.length >= 30, category.id);
    assert.deepEqual(
      new Set(category.answers.map((a) => a.points)),
      new Set([25, 50, 75, 100]),
      category.id,
    );
    const forms = new Map<string, string>();
    for (const answer of category.answers)
      for (const form of rareAnswerForms(category, answer)) {
        const key = normalizeRare(form);
        assert.ok(
          !forms.has(key) || forms.get(key) === answer.name,
          `${category.id}: ${form} names two answers`,
        );
        forms.set(key, answer.name);
        assert.equal(
          gradeRare(category, form)?.name,
          answer.name,
          `${category.id}: ${form}`,
        );
      }
  }
});
test("new daily decks have four distinct everyday topics and one of each other group", () => {
  const previous = new Map<string, Set<string>>();
  for (let i = 0; i < 90; i++) {
    const day = new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10);
    const deck = rareDeck(day);
    assert.deepEqual(deck, rareDeck(day));
    assert.equal(new Set(deck.map((c) => c.id)).size, 7);
    assert.equal(deck[0].group, "everyday");
    assert.equal(deck.filter((c) => c.group === "everyday").length, 4);
    assert.equal(
      new Set(deck.filter((c) => c.group === "everyday").map((c) => c.topic))
        .size,
      4,
    );
    for (const group of ["nature", "entertainment", "wildcard"])
      assert.equal(deck.filter((c) => c.group === group).length, 1);
    for (const c of deck) {
      assert.ok(
        !previous.get(c.group!)?.has(c.id),
        `${day}: immediate repeat ${c.id}`,
      );
    }
    for (const group of ["everyday", "nature", "entertainment", "wildcard"])
      previous.set(
        group,
        new Set(deck.filter((c) => c.group === group).map((c) => c.id)),
      );
  }
});
test("issued daily and saved practice decks retain the original questions and scores", () => {
  assert.deepEqual(
    rareDeck("2026-11-30").map((c) => c.id),
    [
      "greek",
      "zodiac",
      "prefixes",
      "constellations",
      "states",
      "canada",
      "folio",
    ],
  );
  assert.deepEqual(
    rareDeck("practice:keep-my-dive").map((c) => c.id),
    ["states", "eu", "folio", "zodiac", "parks", "prefixes", "constellations"],
  );
  assert.equal(gradeRare(rareDeck("2026-11-30")[0], "Xi")?.points, 100);
  assert.equal(rareDeck("practice:everyday1-new-dive")[0].group, "everyday");
});
test("matching accepts everyday language and safe typos without guessing ambiguous or short words", () => {
  const get = (id: string) => rareConsumerCategories.find((c) => c.id === id)!;
  for (const input of ["A MELON BALLER", "melon ballers", "melon baler"])
    assert.equal(gradeRare(get("kitchen-tools"), input)?.name, "Melon baller");
  assert.equal(gradeRare(get("vegetables"), "aubergines")?.name, "Eggplant");
  assert.equal(
    gradeRare(get("clothing"), "welly boots")?.name,
    "Wellington boots",
  );
  assert.equal(gradeRare(get("birds"), "pengiun")?.name, "Penguin");
  assert.equal(gradeRare(get("instruments"), "a guitar")?.name, "Guitar");
  assert.equal(gradeRare(get("instruments"), "the"), undefined);
  assert.equal(gradeRare(get("fruit"), "pear")?.name, "Pear");
  assert.equal(gradeRare(get("fruit"), "bear"), undefined);
  assert.equal(gradeRare(get("instruments"), "car"), undefined);
  assert.equal(gradeRare(get("kitchen-tools"), "coaster"), undefined);
  const ambiguous = {
    ...get("kitchen-tools"),
    answers: [
      { name: "Spade", aliases: [], points: 25 },
      { name: "Shade", aliases: [], points: 50 },
    ],
  };
  assert.equal(gradeRare(ambiguous, "stade"), undefined);
});

// New edition risks: an incomplete calendar, related/repeated adjacent questions,
// changed issued puzzles, conflicting aliases, and history affecting a saved dive.
// Exhaustive data/calendar coverage complements the real-browser journeys.
import {
  rareCalendar,
  rareCalendarCategories,
  rareCalendarDeck,
  rarePracticeDeck,
  restoreRarePracticeDeck,
  rememberRarePractice,
} from "../src/games/rare-calendar.js";
test("calendar edition has 210 distinct questions and complete, unambiguous answer sets", () => {
  assert.equal(rareCalendarCategories.length, 210);
  assert.equal(new Set(rareCalendarCategories.map((c) => c.id)).size, 210);
  assert.equal(
    rareCalendarCategories.filter((c) => c.group === "everyday").length,
    120,
  );
  for (const group of ["nature", "entertainment", "wildcard"])
    assert.equal(
      rareCalendarCategories.filter((c) => c.group === group).length,
      30,
    );
  for (const c of rareCalendarCategories) {
    assert.ok(c.answers.length >= 30, c.id);
    assert.equal(
      new Set(c.answers.map((a) => a.name)).size,
      c.answers.length,
      `duplicate answer: ${c.id}`,
    );
    assert.deepEqual(
      new Set(c.answers.map((a) => a.points)),
      new Set([25, 50, 75, 100]),
      c.id,
    );
    for (const answer of c.answers)
      for (const form of rareAnswerForms(c, answer))
        assert.equal(gradeRare(c, form)?.name, answer.name, `${c.id}: ${form}`);
  }
});
test("every rolling 30-day calendar window uses all questions once and separates adjacent everyday topics", () => {
  assert.equal(rareCalendar.length, 30);
  for (let day = 0; day < 365; day++) {
    const date = new Date(Date.UTC(2026, 11, 3 + day))
      .toISOString()
      .slice(0, 10);
    const deck = rareCalendarDeck(date);
    assert.deepEqual(deck, rareCalendarDeck(date));
    assert.equal(deck.length, 7);
    assert.equal(deck[0].group, "everyday");
    assert.equal(deck.filter((c) => c.group === "everyday").length, 4);
    for (const group of ["nature", "entertainment", "wildcard"])
      assert.equal(deck.filter((c) => c.group === group).length, 1);
    assert.equal(
      new Set(deck.filter((c) => c.group === "everyday").map((c) => c.topic))
        .size,
      4,
    );
    const window = Array.from({ length: 30 }, (_, i) =>
      rareCalendarDeck(
        new Date(Date.UTC(2026, 11, 3 + day + i)).toISOString().slice(0, 10),
      ),
    ).flat();
    assert.equal(new Set(window.map((c) => c.id)).size, 210, date);
    const next = rareCalendarDeck(
      new Date(Date.UTC(2026, 11, 4 + day)).toISOString().slice(0, 10),
    );
    const topics = new Set(
      deck.filter((c) => c.group === "everyday").map((c) => c.topic),
    );
    assert.ok(
      next
        .filter((c) => c.group === "everyday")
        .every((c) => !topics.has(c.topic)),
      date,
    );
    const families = new Set(
      deck.filter((c) => c.group !== "everyday").map((c) => c.family),
    );
    assert.ok(
      next
        .filter((c) => c.group !== "everyday")
        .every((c) => !families.has(c.family)),
      `related adjacent topics: ${date}`,
    );
  }
});
test("new practice avoids the last 29 dives and pins a restorable question set", () => {
  let history: unknown = [];
  const sets: string[][] = [];
  for (let n = 0; n < 65; n++) {
    const deck = rarePracticeDeck(`practice:calendar1-${n}`, history);
    assert.equal(deck.length, 7);
    const ids = deck.map((c) => c.id);
    assert.deepEqual(
      restoreRarePracticeDeck(ids)?.map((c) => c.id),
      ids,
    );
    assert.ok(
      !sets
        .slice(-29)
        .flat()
        .some((id) => ids.includes(id)),
    );
    history = rememberRarePractice(history, deck);
    assert.ok(Array.isArray(history) && history.length <= 203);
    sets.push(ids);
  }
  assert.deepEqual(
    rarePracticeDeck("practice:calendar1-safe", { broken: true }),
    rarePracticeDeck("practice:calendar1-safe", []),
  );
  assert.equal(restoreRarePracticeDeck(["not-a-question"]), undefined);
  assert.equal(restoreRarePracticeDeck(Array(7).fill("fruit")), undefined);
  assert.equal(
    restoreRarePracticeDeck(
      rareCalendarCategories
        .filter((c) => c.group === "everyday")
        .slice(0, 7)
        .map((c) => c.id),
    ),
    undefined,
  );
});
test("the 40-question edition remains fixed after introducing the calendar", () => {
  assert.deepEqual(
    rareDeck("2026-12-01").map((c) => c.id),
    [
      "vegetables",
      "mammals",
      "sports",
      "instruments",
      "clothing",
      "pairs",
      "wheels",
    ],
  );
  assert.deepEqual(
    rareDeck("practice:everyday1-keep-my-dive").map((c) => c.id),
    [
      "toys",
      "mammals",
      "vegetables",
      "fictional-animals",
      "clothing",
      "pairs",
      "sports",
    ],
  );
  assert.equal(
    gradeRare(rareDeck("practice:everyday1-keep-my-dive")[0], "Cup and ball")
      ?.points,
    100,
  );
});
