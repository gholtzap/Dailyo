// Shapes: name a country from its bare outline. Plays the real page on phone
// and desktop: daily answers by typing, a choice and Show answer, reload,
// review, copy, practice levels, Rush, and that nothing names the answer early.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import { makeSet, preparePuzzles } from "../dist/games/rot-puzzles.js";
import { assertEditorialUI } from "./editorial-helpers.mjs";
import { base, collectErrors } from "./browser-helpers.mjs";

const out = "test-results/shape-games";
await fs.mkdir(out, { recursive: true });
const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
const raw = JSON.parse(
  await fs.readFile("dist/games/data/shaperot.json", "utf8"),
);
const data = preparePuzzles("shaperot", raw);
const name = (id) => data.countries.find((c) => c.id === id).name;
const day = "2030-03-11";
const questions = makeSet("shaperot", data, day);
const ids = questions.map(([id]) => id);
const level = (id) => data.items.find(([country]) => country === id)[1];
const browser = await chromium.launch();
const receipts = [];

// While a question is open, the answer must not be readable anywhere a player
// can look without solving it: text, attributes, or requested URLs.
async function assertHidden(page, id, requests) {
  const exposed = await page.evaluate(
    ([answer, code]) => {
      const html = document.documentElement.outerHTML;
      const matchesOnly = [
        ...document.querySelectorAll(".rot-choices button"),
      ].map((b) => b.textContent);
      const scrubbed = html.replace(
        /<div class="choices rot-choices"[\s\S]*?<\/div>/,
        "",
      );
      return {
        name:
          scrubbed.includes(`>${answer}<`) || scrubbed.includes(`"${answer}"`),
        flag: html.includes(`/flags/${code.toLowerCase()}.svg`),
        matchesOnly,
      };
    },
    [name(id), id],
  );
  assert.equal(exposed.name, false, `${name(id)} is in the page`);
  assert.equal(exposed.flag, false, `${id} flag is in the page`);
  assert.ok(
    requests.every(
      (url) =>
        !url.toLowerCase().includes(`/${id.toLowerCase()}.`) &&
        !decodeURIComponent(url).includes(name(id)),
    ),
    `A request names ${id}`,
  );
}

try {
  for (const viewport of policy.viewports) {
    const mobile = viewport.width < 700;
    for (const colorScheme of ["dark", "light"]) {
      const context = await browser.newContext({
        viewport,
        isMobile: mobile,
        hasTouch: mobile,
        colorScheme,
        permissions: ["clipboard-read", "clipboard-write"],
      });
      const page = await context.newPage();
      const errors = collectErrors(page);
      const requests = [];
      page.on("request", (r) => requests.push(r.url()));
      await page.clock.install({ time: new Date(`${day}T16:00:00Z`) });
      await page.goto(`${base}/shaperot/`);
      const heading = page.locator("#round-title");
      await heading.filter({ hasText: "Which country is this?" }).waitFor();
      // Dark by default under either system preference.
      assert.equal(
        await page.evaluate(() => getComputedStyle(document.body).colorScheme),
        "dark",
      );
      const input = page.getByRole("searchbox", { name: "Your answer" });
      const shot = (state) =>
        page.screenshot({
          path: `${out}/${viewport.width}-${colorScheme}-${state}.png`,
          fullPage: true,
        });
      async function inspect(state) {
        await assertEditorialUI(page);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          `${state} overflows`,
        );
        if (colorScheme === "dark") {
          const report = await checkPage(page, policy);
          assert.deepEqual(
            report.findings.filter((f) => f.status !== "unresolved"),
            [],
            `${state}: ${JSON.stringify(report.findings)}`,
          );
          receipts.push({ viewport, state, findings: report.findings.length });
        }
        await shot(state);
      }
      // The outline is painted, not described.
      const painted = await page.locator(".shape-canvas").evaluate((canvas) => {
        const pixels = canvas
          .getContext("2d")
          .getImageData(0, 0, canvas.width, canvas.height).data;
        let filled = 0;
        for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) filled++;
        return filled / (pixels.length / 4);
      });
      assert.ok(painted > 0.05 && painted < 0.9, `Outline covers ${painted}`);
      assert.equal(
        await page.locator(".shape-canvas").getAttribute("aria-label"),
        "Country outline",
      );
      await assertHidden(page, ids[0], requests);
      await inspect("question");

      // 1: type the full name; an unambiguous name commits by itself.
      await input.fill(name(ids[0]));
      await page
        .locator(".round-verdict")
        .filter({ hasText: "Correct" })
        .waitFor();
      assert.equal(await heading.innerText(), name(ids[0]));
      assert.ok(
        await page
          .locator(".rot-next")
          .evaluate((n) => n === document.activeElement),
      );
      await page.reload();
      await page
        .locator(".round-verdict")
        .filter({ hasText: "Correct" })
        .waitFor();
      await inspect("correct");
      await page.getByRole("button", { name: "Next", exact: true }).click();

      // 2: a wrong country, chosen from the matches, settles the round.
      await heading.filter({ hasText: "Which country is this?" }).waitFor();
      await assertHidden(page, ids[1], requests);
      const wrong = ids[1] === "FR" ? "Spain" : "France";
      await input.fill(wrong.slice(0, 3));
      await page
        .getByRole("group", { name: "Matching countries" })
        .getByRole("button", { name: wrong, exact: true })
        .click();
      await page
        .locator(".round-verdict")
        .filter({ hasText: "Missed" })
        .waitFor();
      assert.equal(
        await page.locator(".round-verdict-detail").innerText(),
        `You said ${wrong}`,
      );
      await inspect("missed");
      await page.getByRole("button", { name: "Next", exact: true }).click();

      // 3: reveal without guessing; reload mid-question keeps the place.
      await heading.filter({ hasText: "Which country is this?" }).waitFor();
      await page.reload();
      assert.equal(
        await page.locator(".game-progress").innerText(),
        "Question 3 of 5",
      );
      await page
        .getByRole("button", { name: "Show answer", exact: true })
        .click();
      await page
        .locator(".round-verdict")
        .filter({ hasText: "Answer shown" })
        .waitFor();
      await page.getByRole("button", { name: "Next", exact: true }).click();

      // 4 and 5: keyboard only — a prefix, then Enter on an exact name.
      for (const id of ids.slice(3)) {
        await heading.filter({ hasText: "Which country is this?" }).waitFor();
        await input.focus();
        await page.keyboard.type(name(id).slice(0, -1));
        if (!(await page.locator(".round-verdict").count())) {
          await page.keyboard.type(name(id).slice(-1));
          if (!(await page.locator(".round-verdict").count()))
            await page.keyboard.press("Enter");
        }
        await page
          .locator(".round-verdict")
          .filter({ hasText: "Correct" })
          .waitFor();
        await page.keyboard.press("Enter");
      }
      await heading.filter({ hasText: "3 out of 5" }).waitFor();
      await page.reload();
      await heading.filter({ hasText: "3 out of 5" }).waitFor();
      const review = page.getByRole("region", { name: "Review answers" });
      assert.deepEqual(
        await review.locator("summary").allInnerTexts(),
        ids.map(
          (id, i) =>
            `${name(id)}\n${["Correct", "Missed", "Answer shown", "Correct", "Correct"][i]}`,
        ),
      );
      await review.locator("summary").nth(1).click();
      await review.locator(".shape-canvas").waitFor();
      await inspect("results");
      await page
        .getByRole("button", { name: "Copy results", exact: true })
        .click();
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      assert.equal(
        copied,
        `Shapes ${day}\n3 out of 5\n🟩⬛⬛🟩🟩\nhttps://trainrot.vercel.app/shaperot/`,
      );
      assert.ok(ids.every((id) => !copied.includes(name(id))));

      // Practice levels draw from their own outlines and keep their place.
      if (colorScheme === "dark") {
        await page.getByRole("button", { name: "Play practice" }).click();
        const difficulty = page.getByLabel("Difficulty");
        for (const [choice, allowed] of [
          ["easy", [1]],
          ["hard", [3]],
        ]) {
          await difficulty.selectOption(choice);
          await page.getByRole("button", { name: "Show answer" }).click();
          const shown = await heading.innerText();
          const id = data.countries.find((c) => c.name === shown).id;
          assert.ok(allowed.includes(level(id)), `${choice} asked ${shown}`);
        }
        await inspect("practice-review");
      }
      assert.deepEqual(errors, []);
      await context.close();
    }

    // Rush: one outline per round; a right name moves on, the clock ends it.
    const rush = await browser.newPage({
      viewport,
      isMobile: mobile,
      hasTouch: mobile,
      colorScheme: "dark",
    });
    const rushErrors = collectErrors(rush);
    const italyOnly = {
      ...raw,
      shapes: raw.shapes.filter(([id]) => id === "IT"),
    };
    await rush.route("**/games/data/shaperot.json", (r) =>
      r.fulfill({ json: italyOnly }),
    );
    const time = new Date("2030-03-11T17:00:00Z");
    await rush.clock.install({ time });
    await rush.clock.pauseAt(new Date(+time + 1000));
    await rush.goto(`${base}/rush/shaperot/`);
    assert.equal(await rush.title(), "Shapes Rush | dailyo");
    const status = rush.locator("#rush-status");
    await status.filter({ hasText: "Round 1" }).waitFor();
    const child = rush.frameLocator('iframe[title="shaperot"]');
    await child.getByRole("searchbox", { name: "Your answer" }).fill("Italy");
    await status.filter({ hasText: "Correct" }).waitFor();
    await rush.screenshot({
      path: `${out}/${viewport.width}-rush-correct.png`,
    });
    await rush.clock.resume();
    await rush.getByRole("button", { name: "Next", exact: true }).click();
    await status.filter({ hasText: "Round 2" }).waitFor();
    await child
      .locator("#round-title")
      .filter({ hasText: "Which country" })
      .waitFor();
    // With a keyboard the clock's round starts in the answer field.
    if (!mobile) await child.locator("#country-search:focus").waitFor();
    else assert.equal(await child.locator("#country-search:focus").count(), 0);
    await rush.clock.pauseAt(await rush.evaluate(() => Date.now() + 100));
    await rush.clock.runFor(13_000);
    await status.filter({ hasText: "Time’s up" }).waitFor();
    await child
      .locator(".round-verdict")
      .filter({ hasText: "Time’s up" })
      .waitFor();
    assert.equal(await child.locator("#round-title").innerText(), "Italy");
    await rush.screenshot({
      path: `${out}/${viewport.width}-rush-timeout.png`,
    });
    assert.deepEqual(rushErrors, []);
    await rush.close();
  }
} finally {
  await browser.close();
  await fs.writeFile(
    `${out}/results.json`,
    JSON.stringify({ day, questions: ids, receipts }, null, 2),
  );
}
console.log(
  "Shapes: phone/desktop, dark under both preferences; typed, chosen, shown and keyboard answers; reload; review; copy; practice levels; Rush correct and timeout; answer hidden while playing.",
);
