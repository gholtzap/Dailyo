import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { makeWordGrid } from "../src/games/boards/word-grid.js";
import { makeCrossword } from "../src/games/boards/crossword.js";
import { makeGroups } from "../src/games/boards/groups.js";
import {
  groupChallenges,
  openingGroups,
  openingCategoryNames,
} from "../src/games/boards/group-challenges.js";
import {
  wordBoardAt,
  wordBoardCount,
  wordClues,
} from "../src/games/boards/word-board-data.js";
const wordBoards = Array.from({ length: wordBoardCount }, (_, i) =>
  wordBoardAt(i),
);
import {
  rareCategories as originalRareCategories,
  rareTriviaCategories,
} from "../src/games/rare-data.js";
import { rareDeck, gradeRare, normalizeRare } from "../src/games/rare-state.js";
import {
  prepareVisual,
  visualSet,
  type VisualGame,
} from "../src/games/visual-puzzles.js";
import { prepareExtra, extraPuzzle } from "../src/games/extra-puzzles.js";
import { preparePuzzles, makeSet } from "../src/games/rot-puzzles.js";
import type { YearQuestion } from "../src/games/rot-types.js";
import { quizDeck } from "../src/daily/puzzles.js";
import type { JsonValue, QuizItem } from "../src/types.js";

const rareCategories = [...originalRareCategories, ...rareTriviaCategories];
const read = (name: string): JsonValue =>
  JSON.parse(
    readFileSync(
      new URL(`../dist/games/data/${name}.json`, import.meta.url),
      "utf8",
    ),
  );

test("Timeline accepts different events in one year while every played timeline has no tied years", () => {
  const rows: [number, string][] = Array.from({ length: 20 }, (_, i) => [
    1800 + (i % 10),
    `Distinct milestone ${i}`,
  ]);
  const data = preparePuzzles("yearrot", rows);
  const seen = new Set<string>();
  for (let run = 0; run < 50; run++)
    for (const difficulty of ["easy", "standard", "hard"] as const) {
      const questions = makeSet(
        "yearrot",
        data,
        `practice:ties-${run}`,
        0,
        difficulty,
      ) as YearQuestion[];
      assert.equal(questions.length, 5);
      assert.equal(new Set(questions.map((q) => q.event[0])).size, 5);
      for (const [index, question] of questions.entries()) {
        seen.add(question.event[1]);
        assert.equal(question.timeline.length, index + 2);
        const years = [
          question.event[0],
          ...question.timeline.map((row) => row[0]),
        ];
        assert.equal(new Set(years).size, years.length);
      }
    }
  assert.equal(
    seen.size,
    rows.length,
    "Every same-year variant must be reachable",
  );
  assert.throws(() =>
    preparePuzzles("yearrot", [
      [1900, "One"],
      [1900, "Two"],
      [1901, "Three"],
      [1901, "Four"],
      [1902, "Five"],
      [1902, "Six"],
      [1903, "Seven"],
    ]),
  );
  assert.throws(() => preparePuzzles("yearrot", [...rows, rows[0]]));
});

test("expanded banks preserve every captured issued puzzle and answer", () => {
  const issued = JSON.parse(
    readFileSync(
      new URL("./fixtures/issued-bank-expansion.json", import.meta.url),
      "utf8",
    ),
  );
  for (const [day, expected] of Object.entries(issued)) {
    const actual: Record<string, unknown> = {
      wordgrid: makeWordGrid(day),
      crossword: makeCrossword(day),
      groups: makeGroups(day),
      rare: rareDeck(day),
    };
    for (const game of [
      "skyrot",
      "skylinerot",
      "zoomrot",
      "orderrot",
    ] as VisualGame[])
      actual[game] = visualSet(game, prepareVisual(game, read(game)), day);
    actual.cluerot = extraPuzzle(
      "cluerot",
      prepareExtra("cluerot", read("cluerot")),
      day,
    );
    actual.yearrot = makeSet(
      "yearrot",
      preparePuzzles("yearrot", read("yearrot")),
      day,
    );
    actual.vocabulary = quizDeck(
      read("vocabulary") as unknown as QuizItem[],
      "vocabulary",
      day,
    );
    // Source URLs can be repaired independently of puzzle identity and grading.
    const playable = (value: Record<string, unknown>) => ({
      ...value,
      // Ordering rounds grade tiles; photo choices are never consumed.
      orderrot: (value.orderrot as { options: unknown }[]).map(
        ({ options: _options, ...question }) => question,
      ),
      rare: (value.rare as typeof rareCategories).map(
        ({ source: _source, ...category }) => category,
      ),
    });
    assert.deepEqual(
      playable(actual),
      playable(expected as Record<string, unknown>),
      day,
    );
  }
});

test("Rare answers has a broad bank with unambiguous, graded aliases", () => {
  assert.ok(rareCategories.length >= 100);
  assert.equal(
    new Set(rareCategories.map((c) => c.id)).size,
    rareCategories.length,
  );
  for (const category of rareCategories) {
    assert.ok(category.answers.length >= 4, category.id);
    assert.match(category.source.url, /^https:\/\//);
    const names = new Map<string, string>();
    for (const answer of category.answers) {
      assert.ok([25, 50, 75, 100].includes(answer.points));
      for (const alias of [answer.name, ...answer.aliases]) {
        const key = normalizeRare(alias);
        assert.ok(key, `${category.id}: empty alias`);
        assert.ok(
          !names.has(key) || names.get(key) === answer.name,
          `${category.id}: ambiguous ${alias}`,
        );
        names.set(key, answer.name);
        assert.equal(
          gradeRare(category, alias),
          answer,
          `${category.id}: ${alias}`,
        );
      }
    }
  }
});

test("word banks grow in vocabulary as well as valid, distinct crossing layouts", () => {
  const issued = JSON.parse(
    readFileSync(
      new URL("../scripts/word-board-prefix.json", import.meta.url),
      "utf8",
    ),
  );
  assert.deepEqual(wordBoards.slice(0, issued.length), issued);
  assert.ok(wordBoards.length >= 20000);
  assert.ok(new Set(wordBoards.flat()).size >= 700);
  const boards = new Set<string>();
  for (const words of wordBoards) {
    assert.equal(words.length, 6);
    assert.equal(new Set(words).size, 6);
    const key = words.join("/");
    assert.ok(!boards.has(key), key);
    boards.add(key);
    for (const word of words) {
      assert.match(word, /^[A-Z]{5}$/);
      assert.ok(wordClues[word]?.trim(), word);
    }
    for (let row = 0; row < 3; row++)
      for (let col = 0; col < 3; col++)
        assert.equal(words[row][col * 2], words[col + 3][row * 2], key);
  }
});

test("new factual and authored decks contain unique playable entries", () => {
  const clues = read("cluerot") as unknown as [string, string[], string[]][];
  assert.ok(clues.length >= 250);
  prepareExtra("cluerot", clues);
  assert.equal(
    new Set(clues.map((r) => r[0].toLowerCase().replace(/^the |^an? /, "")))
      .size,
    clues.length,
  );
  for (const [answer, aliases, hints] of clues) {
    assert.equal(hints.length, 5);
    assert.equal(new Set(hints).size, 5, answer);
    assert.ok(aliases.length && aliases.every((s) => s.trim()));
  }
  const vocabulary = read("vocabulary") as unknown as QuizItem[];
  assert.ok(vocabulary.length >= 750);
  assert.equal(new Set(vocabulary.map((r) => r.id)).size, vocabulary.length);
  for (const row of vocabulary) {
    assert.equal(row.distractors?.length, 3, row.id);
    assert.equal(new Set([row.name, ...row.distractors!]).size, 4, row.id);
    assert.ok(row.example?.trim(), row.id);
  }
  const years = read("yearrot");
  assert.ok(Array.isArray(years) && years.length >= 400);
  preparePuzzles("yearrot", years);
  for (const [game, minimum] of [
    ["orderrot", 150],
    ["skyrot", 150],
    ["skylinerot", 150],
    ["zoomrot", 200],
  ] as const) {
    const rows = prepareVisual(game, read(game));
    assert.ok(rows.length >= minimum, `${game}: ${rows.length}`);
    assert.equal(
      new Set(rows.map((r) => r.name.toLowerCase())).size,
      rows.length,
      game,
    );
  }
});

test("Groups reaches every reviewed opening and graded connection", () => {
  const groups = new Map<string, string>();
  const openings = new Set<string>();
  for (let n = 0; n < 3000; n++) {
    const puzzle = makeGroups(`practice:expanded-${n}`);
    openings.add(puzzle.groups[0].name);
    assert.equal(new Set(puzzle.items).size, 16);
    for (const group of puzzle.groups) {
      assert.equal(group.words.length, 4);
      assert.equal(new Set(group.words).size, 4);
      const key = [...group.words].sort().join("/");
      assert.ok(!groups.has(key) || groups.get(key) === group.name, group.name);
      groups.set(key, group.name);
    }
  }
  assert.deepEqual(openings, openingCategoryNames);
  for (const group of [...openingGroups, ...groupChallenges.flat()])
    assert.equal(groups.get([...group.words].sort().join("/")), group.name);
});

test("expanded photos retain attribution, distinct source files, and usable answer choices", () => {
  const approvals = JSON.parse(
    readFileSync(
      new URL("../scripts/photo-bank-approvals.json", import.meta.url),
      "utf8",
    ),
  );
  const recipes = JSON.parse(
    readFileSync(
      new URL("../scripts/visual-photo-sources.json", import.meta.url),
      "utf8",
    ),
  );
  for (const game of ["skyrot", "skylinerot", "zoomrot"] as const) {
    const rows = prepareVisual(game, read(game));
    const sources = new Set<string>(),
      images = new Set<string>();
    for (const row of rows) {
      assert.ok(row.credit?.trim(), `${game}: ${row.id} has no author`);
      assert.match(row.source, /^https:\/\/commons\.wikimedia\.org\//);
      assert.match(
        row.license!,
        /^(?:Public domain|CC0|CC BY(?:-SA)? [\d.]+)$/i,
      );
      const bytes = readFileSync(
        new URL(`../dist${row.image}`, import.meta.url),
      );
      const digest = createHash("sha256").update(bytes).digest("hex");
      assert.ok(!images.has(digest), `${game}: repeated photo ${row.id}`);
      images.add(digest);
      const recipe = recipes[game].find((r: { id: string }) => r.id === row.id);
      assert.ok(recipe, row.id);
      const file = recipe.file.replaceAll("_", " ").toLowerCase();
      assert.ok(!sources.has(file), `${game}: repeated Commons file ${file}`);
      sources.add(file);
    }
    for (const approved of approvals[game]) {
      const row = rows.find((r) => r.id === approved.id)!;
      assert.ok(row, approved.id);
      assert.equal(row.name, approved.name);
      assert.equal(row.source, approved.source);
      assert.equal(row.credit, approved.credit);
      assert.equal(row.license, approved.license);
      assert.equal(row.lookalikes?.length, 3, approved.id);
      if (row.license!.startsWith("CC BY"))
        assert.match(
          row.licenseUrl!,
          /^https?:\/\/creativecommons.org\/licenses\//,
        );
    }
  }
});

test("new facts have attribution and avoid hidden ties or answer-year leaks", () => {
  const rows = prepareVisual("orderrot", read("orderrot"));
  const displayValue = (value: number) =>
    value.toLocaleString(
      "en-US",
      value !== 0 && Math.abs(value) < 0.001
        ? { maximumSignificantDigits: 3 }
        : { maximumFractionDigits: 3 },
    );
  for (const category of rows.slice(40)) {
    const values = category.items!.map((item) => displayValue(item.value));
    assert.equal(
      new Set(values).size,
      values.length,
      `${category.id}: values look tied after formatting`,
    );
  }
  const sources = read("timeline-sources") as unknown as {
    license: string;
    events: {
      year: number;
      text: string;
      pages: { url: string; revision: string }[];
    }[];
  };
  assert.equal(sources.license, "CC BY-SA 4.0");
  const additions = (read("yearrot") as unknown as [number, string][]).slice(
    200,
  );
  assert.deepEqual(
    sources.events.map((event) => [event.year, event.text]),
    additions,
  );
  for (const event of sources.events) {
    assert.ok(event.pages.length);
    assert.ok(!new RegExp(`\\b${event.year}\\b`).test(event.text), event.text);
    for (const page of event.pages) {
      assert.match(page.url, /^https:\/\/en\.wikipedia\.org\/wiki\//);
      assert.match(page.revision, /^\d+$/);
    }
  }
  const vocabulary = read("vocabulary") as unknown as QuizItem[];
  const receipt = JSON.parse(
    readFileSync(
      new URL("../scripts/vocabulary-source-senses.json", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(receipt.entries.length, vocabulary.length - 122);
  for (const entry of receipt.entries) {
    assert.ok(
      vocabulary.some((word) => word.id === entry.word),
      entry.word,
    );
    assert.ok(entry.excludedSenses.includes(entry.correct), entry.word);
    assert.equal(new Set(entry.distractors).size, 3, entry.word);
    assert.ok(
      entry.distractors.every(
        (sense: string) => !entry.excludedSenses.includes(sense),
      ),
      entry.word,
    );
  }
});
