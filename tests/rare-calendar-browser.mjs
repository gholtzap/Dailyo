import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { ciWidths } from "./ci-parts.mjs";
import {
  rareCalendar,
  rareCalendarCategories,
} from "../dist/games/rare-calendar.js";
import { rareDeck } from "../dist/games/rare-state.js";
import { rareVocabularyCategories } from "../dist/games/rare-vocabulary.js";
const currentCalendar = rareCalendar.map((row) => ({
  ...row,
  questions: rareDeck(row.date).map((c) => c.id),
}));
const started = performance.now();
const calendarPart = process.argv
  .find((arg) => arg.startsWith("--ci-calendar="))
  ?.split("=")[1];
if (calendarPart !== undefined) assert.match(calendarPart, /^[0-5]$/);
const historyOnly = process.argv.includes("--ci-history");
const rows = historyOnly
  ? []
  : calendarPart === undefined
    ? currentCalendar
    : currentCalendar.slice(
        Number(calendarPart) * 5,
        Number(calendarPart) * 5 + 5,
      );
const base = process.env.TRAINROT_TEST_URL ?? "http://127.0.0.1:4187",
  output = "test-results/rare-calendar";
await fs.mkdir(output, { recursive: true });
const cases = new Map(
  (await fs.readFile("tests/fixtures/rare-calendar-answers.txt", "utf8"))
    .trim()
    .split("\n")
    .map((line) => {
      const [id, answer] = line.split("=");
      const [input, expected] = answer.split(">");
      return [id, { input, expected }];
    }),
);
assert.equal(cases.size, 170);
const byId = new Map(
  [...rareCalendarCategories, ...rareVocabularyCategories].map((c) => [
    c.id,
    c,
  ]),
);
for (const line of (
  await fs.readFile("tests/fixtures/rare-vocabulary-answers.txt", "utf8")
)
  .trim()
  .split("\n")) {
  const [id, answer] = line.split("=");
  const [input, expected] = answer.split(">");
  cases.set(id, { input, expected });
}
// This journey uses reduced motion and waits for each named control. Preserve
// physical hit testing without repeating Playwright's two-frame stability wait.
const activate = async (control) => {
  await control.waitFor({ state: "visible" });
  assert.equal(await control.isEnabled(), true);
  await control.click({ force: true });
};
const receipts = [];
let activePage;
const browser = await chromium.launch();
try {
  for (const width of ciWidths([390, 1440])) {
    const context = await browser.newContext({
      viewport: { width, height: 844 },
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    activePage = page;
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.clock.install({ time: new Date("2026-12-02T17:00:00Z") });
    await page.goto(`${base}/rare/`);
    const seen = new Set();
    for (const row of rows) {
      await page.clock.setSystemTime(new Date(`${row.date}T17:00:00Z`));
      await page.reload();
      await page
        .getByRole("button", { name: "Start dive", exact: true })
        .click();
      for (const [i, id] of row.questions.entries()) {
        const category = byId.get(id),
          example = cases.get(id) ?? {
            input: category.answers[0].name.toLowerCase(),
            expected: category.answers[0].name,
          };
        await page
          .getByRole("heading", { name: category.prompt, exact: true })
          .waitFor();
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
        );
        if (width === 390)
          await page
            .locator(".rare-question")
            .screenshot({ path: `${output}/${id}-question.png` });
        await page
          .getByRole("textbox", { name: "Your answer", exact: true })
          .fill(example.input);
        await page
          .getByRole("textbox", { name: "Your answer", exact: true })
          .press("Enter");
        await page
          .getByRole("heading", { name: example.expected, exact: true })
          .waitFor();
        const fit = await page.locator(".rare-question").evaluate((node) => {
          const a = node.getBoundingClientRect(),
            dock = document.querySelector(".rare-dock").getBoundingClientRect();
          return a.left >= 0 && a.right <= innerWidth && a.bottom < dock.top;
        });
        assert.ok(fit, `${width}: ${id} feedback fits above the action`);
        receipts.push({
          width,
          date: row.date,
          id,
          input: example.input,
          expected: example.expected,
          actual: await page.locator("#rare-title").textContent(),
        });
        seen.add(id);
        await page
          .getByRole("button", {
            name: i === 6 ? "Surface" : "Dive deeper",
            exact: true,
          })
          .click();
      }
      await page
        .getByRole("heading", { name: "Dive log", exact: true })
        .waitFor();
    }
    assert.equal(seen.size, rows.length * 7);
    if (calendarPart === undefined) {
      await page.goto(`${base}/rare/?practice=1`);
      await page
        .getByRole("button", { name: "Start dive", exact: true })
        .waitFor();
      const practice = [];
      for (let n = 0; n < 31; n++) {
        await activate(
          page.getByRole("button", { name: "Start dive", exact: true }),
        );
        const ids = await page.evaluate(
          () =>
            JSON.parse(localStorage.getItem("dailyo:rare:v1:practice"))
              .questions,
        );
        assert.equal(ids.length, 7);
        assert.ok(
          !practice
            .slice(-29)
            .flat()
            .some((id) => ids.includes(id)),
          "Recent practice questions do not repeat",
        );
        if (n === 0) {
          await page
            .getByRole("textbox", { name: "Your answer", exact: true })
            .fill("my unfinished answer");
          const history = await page.evaluate(() =>
            localStorage.getItem("dailyo:rare:calendar1:recent"),
          );
          // Simulate another tab clearing/replacing recent history mid-dive.
          await page.evaluate(() =>
            localStorage.setItem("dailyo:rare:calendar1:recent", "[]"),
          );
          await page.reload();
          assert.equal(
            await page
              .getByRole("textbox", { name: "Your answer", exact: true })
              .inputValue(),
            "my unfinished answer",
          );
          assert.deepEqual(
            await page.evaluate(
              () =>
                JSON.parse(localStorage.getItem("dailyo:rare:v1:practice"))
                  .questions,
            ),
            ids,
          );
          assert.equal(
            await page.evaluate(() =>
              localStorage.getItem("dailyo:rare:calendar1:recent"),
            ),
            "[]",
            "Reload keeps pinned questions and does not reserve another dive",
          );
          await page.evaluate(
            (history) =>
              localStorage.setItem("dailyo:rare:calendar1:recent", history),
            history,
          );
        }
        practice.push(ids);
        for (let i = 0; i < 7; i++) {
          await activate(
            page.getByRole("button", { name: "Pass", exact: true }),
          );
          await activate(
            page.getByRole("button", {
              name: i === 6 ? "Surface" : "Dive deeper",
              exact: true,
            }),
          );
        }
        await activate(
          page.getByRole("button", { name: "New dive", exact: true }),
        );
      }
      assert.equal(new Set(practice.slice(0, 30).flat()).size, 210);
      // Invalid pinned IDs must reset safely, never reconstruct a different scored dive.
      await page.evaluate(() => {
        const key = "dailyo:rare:v1:practice",
          save = JSON.parse(localStorage.getItem(key));
        save.questions = ["bad"];
        save.state = {
          phase: "complete",
          results: Array(7).fill({ answer: "bad", reason: "answer" }),
        };
        localStorage.setItem(key, JSON.stringify(save));
      });
      await page.reload();
      await page
        .getByRole("button", { name: "Start dive", exact: true })
        .waitFor();
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
} catch (error) {
  console.error(await activePage?.locator("body").innerText());
  throw error;
} finally {
  await browser.close();
  const variant =
    process.argv.find((a) => a.startsWith("--ci-width="))?.split("=")[1] ??
    "all";
  await fs.writeFile(
    `${output}/browser-${variant}-${calendarPart ?? (historyOnly ? "history" : "all")}.json`,
    JSON.stringify(
      {
        command: `TRAINROT_TEST_URL=${base} node tests/rare-calendar-browser.mjs`,
        receipts,
        elapsedMs: performance.now() - started,
      },
      null,
      2,
    ),
  );
}
console.log(
  `${receipts.length} calendar question checks passed${calendarPart === undefined ? ", plus 31 Practice selections with 29-dive repeat avoidance per viewport and pinned-save recovery" : ""}.`,
);
