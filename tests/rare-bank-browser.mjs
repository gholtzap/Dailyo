import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { rareConsumerCategories } from "../dist/games/rare-bank.js";
import { rareDeck } from "../dist/games/rare-state.js";
import { ciWidths } from "./ci-parts.mjs";
const base = process.env.TRAINROT_TEST_URL ?? "http://127.0.0.1:4187";
const output = "test-results/rare-bank";
await fs.mkdir(output, { recursive: true });
// Independently chosen ordinary language, regional variants and typos, submitted
// through the real input. Expected labels/scores do not come from the matcher.
const cases = new Map([
  ["kitchen-tools", ["melon baler", "Melon baller", 100]],
  ["cooking-methods", ["bbq", "Barbecuing", 25]],
  ["pasta", ["bow ties", "Farfalle", 50]],
  ["fruit", ["strawberries", "Strawberry", 25]],
  ["vegetables", ["aubergines", "Eggplant", 50]],
  ["seasonings", ["za'atar", "Za’atar", 100]],
  ["furniture", ["couches", "Sofa", 25]],
  ["bathroom", ["Q-tips", "Cotton bud", 50]],
  ["clothing", ["welly boots", "Wellington boots", 75]],
  ["cleaning", ["bicarbonate of soda", "Baking soda", 75]],
  ["stationery", ["paper clips", "Paper clip", 50]],
  ["hotel-room", ["do not disturb sign", "Do not disturb sign", 100]],
  ["transport", ["aeroplanes", "Airplane", 25]],
  ["jobs", ["apiarist", "Beekeeper", 100]],
  ["shops", ["chemist", "Pharmacy", 25]],
  ["garden-tools", ["weed whacker", "Strimmer", 50]],
  ["sports", ["ping pong", "Table tennis", 50]],
  ["travel-bag", ["sun cream", "Sunscreen", 50]],
  ["hobbies", ["crocheting", "Crochet", 50]],
  ["collections", ["keychains", "Keyring", 50]],
  ["craft-materials", ["papier mache", "Papier-mâché", 75]],
  ["toys", ["jacobs ladder", "Jacob’s ladder", 100]],
  ["wheels", ["pizza cutters", "Pizza cutter", 75]],
  ["handles", ["cash boxes", "Cash box", 100]],
  ["birds", ["pengiun", "Penguin", 25]],
  ["mammals", ["people", "Human", 25]],
  ["sea-animals", ["dumbo octopus", "Dumbo octopus", 100]],
  ["insects", ["ladybirds", "Ladybug", 25]],
  ["flowers", ["forget-me-nots", "Forget me not", 75]],
  ["trees", ["banyan", "Banyan", 100]],
  ["instruments", ["thermin", "Theremin", 100]],
  ["fictional-animals", ["perry", "Perry the Platypus", 75]],
  ["board-games", ["cluedo", "Clue", 25]],
  ["superpowers", ["walking through walls", "Intangibility", 75]],
  [
    "animated-films",
    [
      "The Pirates Band of Misfits",
      "The Pirates! In an Adventure with Scientists!",
      100,
    ],
  ],
  ["floating", ["styrofoam", "Expanded polystyrene", 100]],
  ["folding", ["paper aeroplanes", "Paper airplane", 75]],
  ["stripes", ["candy canes", "Candy cane", 25]],
  ["pairs", ["feet", "Foot", 50]],
  ["opening", ["zipper", "Zip", 100]],
]);
assert.equal(cases.size, 40);
assert.deepEqual(
  new Set(rareConsumerCategories.map((c) => c.id)),
  new Set(cases.keys()),
);
const remaining = new Set(cases.keys()),
  seeds = [];
const candidates = Array.from(
  { length: 300 },
  (_, i) => `practice:everyday1-browser-${i}`,
);
while (remaining.size) {
  const seed = candidates.reduce(
    (best, seed) =>
      rareDeck(seed).filter((c) => remaining.has(c.id)).length >
      rareDeck(best).filter((c) => remaining.has(c.id)).length
        ? seed
        : best,
    candidates[0],
  );
  const gain = rareDeck(seed).filter((c) => remaining.has(c.id));
  assert.ok(
    gain.length,
    "Every legacy question remains reachable in its issued practice bank",
  );
  seeds.push(seed);
  for (const c of gain) remaining.delete(c.id);
}
const partArg = process.argv.find((arg) => arg.startsWith("--ci-part="));
const partMatch = partArg?.match(/^--ci-part=(\d+)\/(\d+)$/);
if (partArg) assert.ok(partMatch, "Use --ci-part=index/count");
const part = partMatch ? Number(partMatch[1]) : 1;
const parts = partMatch ? Number(partMatch[2]) : 1;
assert.ok(
  part >= 1 && part <= parts && parts <= seeds.length,
  "Select a nonempty bank partition",
);
const selectedSeeds = seeds.filter((_, index) => index % parts === part - 1);
const expectedIds = new Set(
  selectedSeeds.flatMap((seed) =>
    rareDeck(seed).map((category) => category.id),
  ),
);
const browser = await chromium.launch();
const receipts = [];
try {
  for (const width of ciWidths([390, 1440])) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.clock.install({ time: new Date("2026-12-01T17:00:00Z") });
    await page.goto(`${base}/rare/?practice=1`);
    if (part === 1) {
      // An unopened legacy ready screen has no work to preserve: Start dive
      // should introduce the new bank, not strand this player on old questions.
      await page.evaluate(() =>
        localStorage.setItem(
          "dailyo:rare:v1:practice",
          JSON.stringify({
            seed: "practice:old-ready",
            state: { phase: "ready" },
          }),
        ),
      );
      await page.reload();
      assert.match(
        await page.evaluate(
          () =>
            JSON.parse(localStorage.getItem("dailyo:rare:v1:practice")).seed,
        ),
        /^practice:calendar1-/,
      );
    }
    const seen = new Set();
    for (const seed of selectedSeeds) {
      // Ready practice screens upgrade editions; an issued dive retains its bank.
      await page.evaluate(
        (seed) =>
          localStorage.setItem(
            "dailyo:rare:v1:practice",
            JSON.stringify({
              seed,
              state: {
                phase: "playing",
                results: [],
                deadline: Date.now() + 25000,
                draft: "",
                notice: "",
              },
            }),
          ),
        seed,
      );
      await page.reload();
      await page
        .getByRole("textbox", { name: "Your answer", exact: true })
        .waitFor();
      let total = 0;
      const deck = rareDeck(seed);
      for (const [i, category] of deck.entries()) {
        const [input, expected, points] = cases.get(category.id);
        await page
          .getByRole("heading", { name: category.prompt, exact: true })
          .waitFor();
        if (!seen.has(category.id))
          await page.screenshot({
            path: `${output}/${width}-part-${part}-${category.id}-question.png`,
          });
        await page
          .getByRole("textbox", { name: "Your answer", exact: true })
          .fill(input);
        await page
          .getByRole("button", { name: "Send answer", exact: true })
          .click();
        await page
          .getByRole("heading", { name: expected, exact: true })
          .waitFor();
        assert.match(
          await page.locator(".rare-award").textContent(),
          new RegExp(`\\+${points} points`),
        );
        total += points;
        assert.equal(
          await page.locator("#rare-depth").textContent(),
          `${(total * 10).toLocaleString()}m`,
        );
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
        );
        if (!seen.has(category.id)) {
          await page.screenshot({
            path: `${output}/${width}-part-${part}-${category.id}-answer.png`,
          });
          receipts.push({
            width,
            seed,
            question: category.prompt,
            input,
            expected,
            points,
            actual: await page.locator("#rare-title").textContent(),
          });
          seen.add(category.id);
        }
        await page
          .getByRole("button", {
            name: i === 6 ? "Surface" : "Dive deeper",
            exact: true,
          })
          .click();
      }
      await page
        .getByRole("heading", {
          name: `${(total * 10).toLocaleString()}m deep`,
          exact: true,
        })
        .waitFor();
      await page.reload();
      await page
        .getByRole("heading", {
          name: `${(total * 10).toLocaleString()}m deep`,
          exact: true,
        })
        .waitFor();
    }
    assert.deepEqual(seen, expectedIds);
    if (part === 1) {
      // An issued v1 practice must retain its questions, draft and score after v2.
      await page.evaluate(() =>
        localStorage.setItem(
          "dailyo:rare:v1:practice",
          JSON.stringify({
            seed: "practice:keep-my-dive",
            state: {
              phase: "playing",
              results: [{ answer: "Delaware", reason: "answer" }],
              deadline: Date.now() + 25000,
              draft: "Malta",
              notice: "",
            },
          }),
        ),
      );
      await page.reload();
      await page
        .getByRole("heading", {
          name: "Name an EU country (January 2025).",
          exact: true,
        })
        .waitFor();
      assert.equal(
        await page
          .getByRole("textbox", { name: "Your answer", exact: true })
          .inputValue(),
        "Malta",
      );
      assert.equal(await page.locator("#rare-depth").textContent(), "1,000m");
      await page
        .getByRole("textbox", { name: "Your answer", exact: true })
        .press("Enter");
      await page.reload();
      await page.getByRole("heading", { name: "Malta", exact: true }).waitFor();
      assert.equal(await page.locator("#rare-depth").textContent(), "2,000m");
      // Issued daily results still render against the exact original seven banks.
      await page.clock.setSystemTime(new Date("2026-11-30T17:00:00Z"));
      await page.evaluate(() =>
        localStorage.setItem(
          "dailyo:rare:v1:daily:2026-11-30",
          JSON.stringify({
            seed: "2026-11-30",
            state: {
              phase: "complete",
              results: [
                "Nu",
                "Ox",
                "Zepto",
                "Antlia",
                "Delaware",
                "Nunavut",
                "All's Well That Ends Well",
              ].map((answer) => ({ answer, reason: "answer" })),
            },
          }),
        ),
      );
      await page.getByRole("button", { name: "Daily", exact: true }).click();
      await page.goto(`${base}/rare/`);
      await page
        .getByRole("heading", { name: "7,000m deep", exact: true })
        .waitFor();
      assert.equal(
        await page.locator(".rare-final-score").textContent(),
        "700 / 700 points",
      );
    }
    assert.deepEqual(errors, []);
    console.log(
      "RARE_BANK_COVERAGE " +
        JSON.stringify({
          width,
          part,
          parts,
          seeds: selectedSeeds,
          ids: [...seen].sort(),
          legacy: part === 1,
        }),
    );
    await context.close();
  }
} finally {
  await browser.close();
  await fs.writeFile(
    `${output}/receipt-${process.argv.find((a) => a.startsWith("--ci-width="))?.split("=")[1] ?? "all"}-part-${part}-of-${parts}.json`,
    JSON.stringify(
      {
        command: `TRAINROT_TEST_URL=${base} node tests/rare-bank-browser.mjs`,
        seeds: selectedSeeds,
        part,
        parts,
        receipts,
      },
      null,
      2,
    ),
  );
}
console.log(
  `${receipts.length} consumer question/answer checks passed${part === 1 ? "; old Daily and Practice saves restored" : ""}.`,
);
