// Capitals: region-based choices, multi-capital notes, review flags,
// practice difficulty by how well known the country is, and Capitals Rush.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import { base, collectErrors } from "./browser-helpers.mjs";
import { ciWidths } from "./ci-parts.mjs";
import { quizDeck } from "../dist/daily/puzzles.js";

const capitals = JSON.parse(
  await fs.readFile("dist/games/data/capitalrot.json", "utf8"),
);
const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
const out = "test-results/capitals";
await fs.mkdir(out, { recursive: true });
const byCountry = (country) => capitals.find((x) => x.country === country);
const byCapital = (name) => capitals.find((x) => x.name === name);

// The first day from December 2026 whose daily set includes a country with several capitals.
let day = new Date("2026-12-01T17:00:00Z");
while (
  !quizDeck(capitals, "capitalrot", day.toISOString().slice(0, 10)).some(
    (x) => x.note,
  )
)
  day = new Date(day.getTime() + 86400000);
const date = day.toISOString().slice(0, 10);
const deck = quizDeck(capitals, "capitalrot", date);
const receipts = [];

async function uiCheck(page, state, width) {
  const report = await checkPage(page, policy);
  receipts.push({ width, state, findings: report.findings.length });
  assert.deepEqual(
    report.findings.filter((finding) => finding.status !== "unresolved"),
    [],
    `${state} at ${width}px`,
  );
}

const browser = await chromium.launch();
try {
  for (const width of ciWidths([390, 1440])) {
    const context = await browser.newContext({
      viewport: { width, height: 844 },
      colorScheme: "light",
    });
    const page = await context.newPage();
    const errors = collectErrors(page);
    await page.clock.setFixedTime(day);
    await page.goto(`${base}/capitalrot/`);
    await page.locator(".choice").first().waitFor();
    assert.equal(await page.title(), "Capitals | dailyo");
    await uiCheck(page, "daily-question", width);

    // Every question offers the answer and three capitals from its region.
    for (const item of deck) {
      await page
        .getByRole("heading", { name: item.country, exact: true })
        .waitFor();
      assert.equal(await page.locator(".capital-country").count(), 1);
      const options = await page.locator(".choice").allTextContents();
      assert.equal(options.length, 4);
      assert.ok(options.includes(item.name));
      for (const option of options.filter((name) => name !== item.name))
        assert.equal(
          byCapital(option).region,
          item.region,
          `${option} for ${item.country}`,
        );
      // Miss the noted questions so the reveal and its note are both checked.
      const pick = item.note
        ? options.find((name) => name !== item.name)
        : item.name;
      await page.getByRole("button", { name: pick, exact: true }).click();
      await page.locator("#next").waitFor();
      if (item.note) {
        const choice = (name) =>
          page.getByRole("button", { name, exact: true });
        assert.match(
          await choice(item.name).getAttribute("class"),
          /\bcorrect\b/,
        );
        assert.match(await choice(pick).getAttribute("class"), /\bwrong\b/);
        assert.equal(await page.locator(".feedback").innerText(), item.note);
        await page.screenshot({
          path: `${out}/${width}-missed-note.png`,
          fullPage: true,
        });
        await uiCheck(page, "missed-with-note", width);
        await page.reload();
        assert.equal(await page.locator(".feedback").innerText(), item.note);
      } else assert.equal(await page.locator(".feedback").count(), 0);
      await page.locator("#next").click();
    }
    const missed = deck.filter((item) => item.note).length;
    assert.equal(
      await page.locator(".result h2").innerText(),
      `${5 - missed} out of 5`,
    );
    await page.getByText("Review answers", { exact: true }).click();
    const reviews = page.locator(".answer-review details");
    for (const [index, item] of deck.entries()) {
      const review = reviews.nth(index);
      await review.locator("summary").click();
      assert.match(
        await review.locator("summary").innerText(),
        new RegExp(`^${index + 1}\\. ${item.country}`),
      );
      assert.equal(
        await review.locator("img.review-flag").getAttribute("src"),
        `/games/flags/${item.id}.svg`,
      );
      const text = await review.innerText();
      assert.match(text, new RegExp(`Capital: ${item.name}`));
      if (item.note) {
        assert.match(text, /Your answer: /);
        assert.ok(text.includes(item.note));
      }
    }
    await page
      .locator("body")
      .evaluate(() =>
        Promise.all([...document.images].map((image) => image.decode())),
      );
    await page.screenshot({
      path: `${out}/${width}-review.png`,
      fullPage: true,
    });
    await uiCheck(page, "daily-review", width);

    // Practice levels draw from countries of that level and keep separate progress.
    await page.getByRole("button", { name: "Play practice" }).click();
    const difficulty = page.getByLabel("Difficulty");
    assert.equal(await difficulty.inputValue(), "standard");
    await difficulty.selectOption("easy");
    const nextCountry = async (previous) => {
      await page.waitForFunction(
        (previous) =>
          document.querySelectorAll(".capital-country").length === 1 &&
          document.querySelector(".capital-country").textContent !== previous,
        previous,
      );
      return byCountry(await page.locator(".capital-country").innerText());
    };
    let shown = "";
    for (let i = 0; i < 6; i++) {
      const item = await nextCountry(shown);
      shown = item.country;
      assert.equal(item.level, "easy", item.country);
      await page.getByRole("button", { name: item.name, exact: true }).click();
      await page.locator("#next").click();
    }
    assert.match(await page.locator(".round-head").innerText(), /6 correct/);
    await page.reload();
    await page.locator(".capital-country").waitFor();
    assert.equal(await difficulty.inputValue(), "easy");
    assert.match(await page.locator(".round-head").innerText(), /6 correct/);
    await difficulty.selectOption("hard");
    // A fresh set has nothing to score yet, so only the question number shows.
    assert.equal(
      (await page.locator(".round-head").innerText()).trim(),
      "Question 1",
    );
    shown = "";
    for (let i = 0; i < 3; i++) {
      const item = await nextCountry(shown);
      shown = item.country;
      assert.equal(item.level, "hard", item.country);
      await page.getByRole("button", { name: item.name, exact: true }).click();
      await page.locator("#next").click();
    }
    await page.screenshot({
      path: `${out}/${width}-practice-hard.png`,
      fullPage: true,
    });
    await uiCheck(page, "practice-hard", width);
    await difficulty.selectOption("easy");
    assert.match(await page.locator(".round-head").innerText(), /6 correct/);
    await page.getByRole("button", { name: "Daily", exact: true }).click();
    assert.equal(await difficulty.isVisible(), false);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    assert.deepEqual(errors, []);
    await context.close();

    // Capitals Rush: a correct answer advances; a miss reveals the capital and ends the run.
    const rush = await browser.newPage({ viewport: { width, height: 844 } });
    const rushErrors = collectErrors(rush);
    await rush.goto(`${base}/rush/capitalrot/`);
    assert.equal(await rush.title(), "Capitals Rush | dailyo");
    const frame = () =>
      rush.frameLocator('iframe[title="capitalrot"]:not([inert])');
    const round = async (n) =>
      rush
        .locator("#rush-status")
        .filter({ hasText: `Round ${n}` })
        .waitFor();
    await round(1);
    let item = byCountry(await frame().locator(".capital-country").innerText());
    await frame().getByRole("button", { name: item.name, exact: true }).click();
    await round(2);
    item = byCountry(await frame().locator(".capital-country").innerText());
    const wrong = (await frame().locator(".choice").allTextContents()).find(
      (name) => name !== item.name,
    );
    await frame().getByRole("button", { name: wrong, exact: true }).click();
    await frame()
      .locator(".choice.correct")
      .filter({ hasText: item.name })
      .waitFor();
    await rush.screenshot({ path: `${out}/${width}-rush-miss.png` });
    await rush.getByRole("button", { name: "See recap", exact: true }).click();
    await rush.getByText("Capitals · 1 correct").waitFor({ state: "attached" });
    assert.deepEqual(rushErrors, []);
    await rush.close();
    console.log(
      `Capitals ${width}px: daily ${date}, review, practice levels and Rush passed`,
    );
  }
} finally {
  await browser.close();
  await fs.writeFile(
    `${out}/receipt.json`,
    JSON.stringify({ date, receipts }, null, 2),
  );
}
