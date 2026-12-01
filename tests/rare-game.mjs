import { ciWidths } from "./ci-parts.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { checkPage } from "lintapple";
import { rareDeck } from "../dist/games/rare-state.js";

const base = process.env.TRAINROT_TEST_URL ?? "http://127.0.0.1:4187";
const tokens = JSON.parse(await fs.readFile("design/tokens.json", "utf8"));
const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
const output = "test-results/rare-game";
await fs.mkdir(output, { recursive: true });
const safari = process.argv.includes("--webkit");
const browser = await (safari ? webkit : chromium).launch();
const reports = [],
  receipts = [];
const ciWidth = process.argv.find((arg) => arg.startsWith("--ci-width="));
const variant = ciWidth ? `-${ciWidth.split("=")[1]}` : "";
const day = "2026-11-30",
  dailyKey = `dailyo:rare:v1:daily:${day}`;
const widths = process.argv.includes("--quick") ? [390] : ciWidths([390, 1440]);
function luminance(rgb) {
  const channels = rgb
    .match(/[\d.]+/g)
    .slice(0, 3)
    .map(Number)
    .map((n) => {
      const s = n / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
try {
  for (const width of widths)
    for (const colorScheme of ["light", "dark"]) {
      const context = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 1000 },
        colorScheme,
        hasTouch: width === 390,
        permissions: safari ? [] : ["clipboard-read", "clipboard-write"],
      });
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.clock.install({ time: new Date(`${day}T17:00:00Z`) });
      const inspect = async (state) => {
        const report = {
          width,
          colorScheme,
          state,
          ...(await checkPage(page, policy)),
        };
        if (state === "help") {
          // Axe can report overlapping content behind a native top-layer dialog.
          // Keep that unresolved finding and separately verify its actual paints.
          report.helpContrast = await page
            .getByRole("dialog")
            .locator("p")
            .evaluateAll((nodes) =>
              nodes.map((node) => {
                const style = getComputedStyle(node);
                return {
                  foreground: style.color,
                  background: style.backgroundColor,
                };
              }),
            );
          for (const paint of report.helpContrast) {
            const a = luminance(paint.foreground),
              b = luminance(paint.background);
            paint.ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
            assert.ok(paint.ratio >= 4.5, "Help text meets AA contrast");
          }
        }
        reports.push(report);
        await page.screenshot({
          path: `${output}/${safari ? "webkit-" : ""}${width}-${colorScheme}-${state}.png`,
          fullPage: true,
        });
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
          `${state} has no horizontal overflow`,
        );
      };
      await page.goto(base);
      await page.locator(".site-more summary").click();
      await page
        .getByRole("navigation", { name: "Games", exact: true })
        .getByRole("link", { name: "Rare answers", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Start game", exact: true })
        .waitFor();
      assert.equal(new URL(page.url()).pathname, "/rare/");
      assert.equal(
        await page.evaluate(
          () => getComputedStyle(document.documentElement).colorScheme,
        ),
        "dark",
      );
      assert.equal(
        await page.locator('meta[name="theme-color"]').getAttribute("content"),
        tokens.color.paper,
      );
      await inspect("ready");
      await page
        .getByRole("button", { name: "How to play", exact: true })
        .press("Enter");
      await page.getByRole("dialog").waitFor();
      assert.match(
        await page.getByRole("dialog").textContent(),
        /curated difficulty ratings/,
      );
      await inspect("help");
      await page.keyboard.press("Escape");
      assert.equal(
        await page.evaluate(() => document.activeElement.id),
        "help",
      );
      await page
        .getByRole("button", { name: "Start game", exact: true })
        .press("Enter");
      const deck = rareDeck(day);
      assert.equal(new Set(deck.map((c) => c.id)).size, 7);
      const input = page.getByRole("textbox", {
        name: "Your answer",
        exact: true,
      });
      await input.waitFor();
      assert.equal(
        await page.evaluate(() => document.activeElement.id),
        "rare-answer",
      );
      await inspect("playing");
      await input.fill("not a valid answer");
      await input.press("Enter");
      assert.match(
        await page.locator("#rare-notice").textContent(),
        /Try another answer/,
      );
      await inspect("invalid");
      const first = deck[0].answers.find((a) => a.points === 25);
      await input.fill(first.name.toUpperCase());
      const deadline = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)).state.deadline,
        dailyKey,
      );
      await page.clock.fastForward(5000);
      await page.reload();
      assert.equal(await input.inputValue(), first.name.toUpperCase());
      assert.equal(
        await page.evaluate(
          (key) => JSON.parse(localStorage.getItem(key)).state.deadline,
          dailyKey,
        ),
        deadline,
      );
      assert.ok(
        Number(
          (await page.locator("#rare-clock").textContent()).split(" ")[0],
        ) <= 20,
      );
      // Help must preserve the draft; the deadline remains active while it is open.
      await page
        .getByRole("button", { name: "How to play", exact: true })
        .click();
      await page.clock.fastForward(1000);
      await page.keyboard.press("Escape");
      assert.equal(await input.inputValue(), first.name.toUpperCase());
      await input.press("Enter");
      await page
        .getByRole("button", { name: "Next prompt", exact: true })
        .waitFor();
      assert.match(
        await page.locator(".rare-award").textContent(),
        /25 points/,
      );
      await inspect("correct");
      await page.locator(".rare-answers summary").click();
      assert.equal(
        await page.locator(".rare-answer-list li").count(),
        deck[0].answers.length,
      );
      assert.equal(
        await page.locator(".rare-answers > a").getAttribute("href"),
        deck[0].source.url,
      );
      await inspect("answers");
      await page.reload();
      await page
        .getByRole("button", { name: "Next prompt", exact: true })
        .waitFor();
      await page.clock.fastForward(60000);
      assert.equal(
        await page.locator(".rare-track .is-filled").count(),
        1,
        "Feedback never starts the next timer",
      );
      await page
        .getByRole("button", { name: "Next prompt", exact: true })
        .press("Enter");
      await input.fill("invalid at deadline");
      await page.clock.fastForward(25001);
      await page
        .getByRole("heading", { name: "Time’s up", exact: true })
        .waitFor();
      assert.equal(
        await page.evaluate(() => document.activeElement.id),
        "rare-title",
      );
      // Safari's default macOS Tab setting skips buttons; Option-Tab includes them.
      await page.keyboard.press(safari ? "Alt+Tab" : "Tab");
      assert.equal(
        await page.evaluate(() => document.activeElement.textContent),
        "Next prompt",
      );
      await inspect("timeout");
      await page.reload();
      await page
        .getByRole("button", { name: "Next prompt", exact: true })
        .click();
      const auto = deck[2].answers.find((a) => a.points === 100);
      await input.fill(auto.aliases[0] ?? auto.name);
      await page.clock.fastForward(25001);
      await page
        .getByRole("heading", { name: auto.name, exact: true })
        .waitFor();
      assert.match(
        await page.locator(".rare-award").textContent(),
        /100 points/,
      );
      await page
        .getByRole("button", { name: "Next prompt", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Pass", exact: true })
        .press("Enter");
      await page
        .getByRole("heading", { name: "Passed", exact: true })
        .waitFor();
      await inspect("passed");
      let expected = 125;
      for (let i = 4; i < 7; i++) {
        await page
          .getByRole("button", { name: "Next prompt", exact: true })
          .click();
        const answer = deck[i].answers.find(
          (a) => a.points === [50, 75, 100][i - 4],
        );
        const text = (answer.aliases[0] ?? answer.name)
          .normalize("NFKD")
          .replace(/[\u0300-\u036f]/g, "");
        await input.fill(`  ${text}  `);
        if (i === 4) {
          await page
            .getByRole("button", { name: "Practice", exact: true })
            .click();
          await page
            .getByRole("button", { name: "Start game", exact: true })
            .waitFor();
          await page
            .getByRole("button", { name: "Daily", exact: true })
            .click();
          assert.equal(await input.inputValue(), `  ${text}  `);
        }
        await input.press("Enter");
        expected += answer.points;
      }
      await page
        .getByRole("button", { name: "See results", exact: true })
        .press("Enter");
      await page
        .getByRole("heading", { name: `${expected} / 700 points`, exact: true })
        .waitFor();
      assert.equal(await page.locator(".rare-recap > li").count(), 7);
      await inspect("complete");
      const completed = await page.evaluate(
        (key) => localStorage.getItem(key),
        dailyKey,
      );
      await page.reload();
      await page
        .getByRole("heading", { name: `${expected} / 700 points`, exact: true })
        .waitFor();
      if (safari)
        await page.evaluate(() =>
          Object.defineProperty(navigator, "clipboard", { value: undefined }),
        );
      await page
        .getByRole("button", { name: "Copy results", exact: true })
        .click();
      const copied = safari
        ? await page
            .getByRole("textbox", { name: "Results to copy" })
            .inputValue()
        : await page.evaluate(() => navigator.clipboard.readText());
      assert.match(copied, new RegExp(`${expected} / 700 points`));
      assert.ok(
        !copied.includes(first.name),
        "Sharing does not reveal today's answers",
      );
      await page
        .getByRole("button", { name: "Play practice", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Start game", exact: true })
        .click();
      await input.fill("practice draft");
      await page.reload();
      assert.equal(await input.inputValue(), "practice draft");
      assert.equal(
        await page
          .getByRole("button", { name: "Practice", exact: true })
          .getAttribute("aria-pressed"),
        "true",
      );
      await inspect("practice");
      assert.equal(
        await page.evaluate((key) => localStorage.getItem(key), dailyKey),
        completed,
      );
      // Leaving an active game must not reset its deadline or start later rounds.
      await page.goto(`${base}/rare/?practice=1`);
      await input.waitFor();
      await page.goto(`${base}/flags/`);
      await page.clock.fastForward(26000);
      await page.goto(`${base}/rare/?practice=1`);
      await page
        .getByRole("heading", { name: "Time’s up", exact: true })
        .waitFor();
      for (let i = 1; i < 7; i++) {
        await page
          .getByRole("button", { name: "Next prompt", exact: true })
          .click();
        await page.getByRole("button", { name: "Pass", exact: true }).click();
      }
      await page
        .getByRole("button", { name: "See results", exact: true })
        .click();
      await page
        .getByRole("heading", { name: "0 / 700 points", exact: true })
        .waitFor();
      const priorSeed = await page.evaluate(
        () => JSON.parse(localStorage.getItem("dailyo:rare:v1:practice")).seed,
      );
      await page.getByRole("button", { name: "New game", exact: true }).click();
      await page
        .getByRole("button", { name: "Start game", exact: true })
        .waitFor();
      assert.notEqual(
        await page.evaluate(
          () =>
            JSON.parse(localStorage.getItem("dailyo:rare:v1:practice")).seed,
        ),
        priorSeed,
      );
      await page.getByRole("button", { name: "Daily", exact: true }).click();
      await page.goto(`${base}/rare/`);
      await page
        .getByRole("heading", { name: `${expected} / 700 points`, exact: true })
        .waitFor();
      // Reject malformed storage rather than crash, invent a score, or lock the game.
      await page.evaluate(
        (key) =>
          localStorage.setItem(
            key,
            JSON.stringify({
              seed: "bad",
              state: {
                phase: "complete",
                results: [{ reason: "answer", answer: "invented" }],
              },
            }),
          ),
        dailyKey,
      );
      await page.reload();
      await page
        .getByRole("button", { name: "Start game", exact: true })
        .waitFor();
      await inspect("recovered");
      await page.clock.setSystemTime(new Date("2026-12-01T17:00:00Z"));
      await page.evaluate(() =>
        document.dispatchEvent(new Event("visibilitychange")),
      );
      await page
        .getByRole("button", { name: "Start game", exact: true })
        .click();
      assert.equal(
        await page.locator("#rare-title").textContent(),
        rareDeck("2026-12-01")[0].prompt,
      );
      assert.deepEqual(errors, []);
      receipts.push({
        width,
        colorScheme,
        expected,
        checks: [
          "directory",
          "keyboard",
          "help",
          "invalid-retry",
          "aliases",
          "timer",
          "reload",
          "deadline-draft",
          "pass",
          "review",
          "share",
          "practice",
          "new-game",
          "corrupt-save",
          "rollover",
        ],
      });
      await context.close();
    }
  for (const [width, zoom] of [
    [320, 1],
    [1440, 2],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height: 1000 },
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    await page.goto(`${base}/rare/`);
    await page
      .getByRole("button", { name: "Start game", exact: true })
      .waitFor();
    await page.evaluate((value) => {
      document.documentElement.style.zoom = String(value);
    }, zoom);
    await page
      .getByRole("button", { name: "Start game", exact: true })
      .press("Enter");
    await page
      .getByRole("textbox", { name: "Your answer", exact: true })
      .fill("testing larger text");
    reports.push({
      width,
      zoom,
      state: "playing-zoom",
      ...(await checkPage(page, policy)),
    });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await page.screenshot({
      path: `${output}/${safari ? "webkit-" : ""}${width}-zoom-${zoom}.png`,
      fullPage: true,
    });
    await page.close();
  }
} finally {
  await browser.close();
  await fs.writeFile(
    `${output}/${safari ? "webkit-" : ""}receipt${variant}.json`,
    JSON.stringify(
      {
        command:
          "TRAINROT_TEST_URL=" +
          base +
          " node tests/rare-game.mjs" +
          (safari ? " --webkit" : "") +
          (process.argv.includes("--quick") ? " --quick" : "") +
          (ciWidth ? ` ${ciWidth}` : ""),
        base,
        receipts,
        reports,
      },
      null,
      2,
    ),
  );
}
assert.deepEqual(
  reports.flatMap((r) => r.findings.filter((f) => f.status !== "unresolved")),
  [],
);
console.log(
  `${receipts.length} Rare answers journeys passed. Lintapple: no confirmed findings; ${reports.flatMap((r) => r.findings).filter((f) => f.status === "unresolved").length} unresolved checks retained in the report. Help colors independently meet AA contrast.`,
);
