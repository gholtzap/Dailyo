import { ciWidths, ciColorSchemes, ciShared } from "./ci-parts.mjs";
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
const ciArgs = process.argv.slice(2).filter((arg) => arg.startsWith("--ci-"));
const variant = ciArgs
  .map((arg) => arg.replace("--ci-", "-").replace("=", "-"))
  .join("");
const day = "2026-12-03",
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
async function auditPage(page) {
  try {
    return await checkPage(page, policy);
  } catch (error) {
    // WebKit does not expose overflowClipMargin; retain the failed audit while
    // continuing the independent gameplay checks. This run exits incomplete.
    if (
      !safari ||
      !String(error).includes(
        "undefined is not an object (evaluating 'value.includes')",
      )
    )
      throw error;
    return { findings: [], toolError: String(error) };
  }
}
async function sampleOceanContrast(page, findings) {
  return page.evaluate((findings) => {
    const canvas = document.querySelector(".rare-ocean");
    if (!canvas) return [];
    const context = canvas.getContext("2d");
    const bitmap = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const bounds = canvas.getBoundingClientRect();
    const rgb = (value) =>
      value
        .match(/[\d.]+/g)
        .slice(0, 3)
        .map(Number);
    const light = (c) =>
      c
        .map((n) => {
          const s = n / 255;
          return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        })
        .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    return findings
      .filter((f) => f.rule === "text-contrast" && f.status === "unresolved")
      .map((finding) => {
        const node = document.querySelector(finding.selector);
        if (!node) return null;
        const foreground = light(rgb(getComputedStyle(node).color));
        let solid;
        for (let ancestor = node; ancestor; ancestor = ancestor.parentElement) {
          const color = getComputedStyle(ancestor).backgroundColor;
          if (
            color !== "rgba(0, 0, 0, 0)" &&
            (!color.startsWith("rgba") ||
              Number(color.match(/[\d.]+/g)[3]) === 1)
          ) {
            solid = light(rgb(color));
            break;
          }
          if (ancestor.classList.contains("rare-stage")) break;
        }
        let measured =
          solid === undefined ? Infinity : ratio(foreground, solid);
        if (solid === undefined) {
          const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
          let text;
          while ((text = walker.nextNode())) {
            if (!text.textContent.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(text);
            for (const rect of range.getClientRects())
              for (let y = rect.top; y < rect.bottom; y += 4)
                for (let x = rect.left; x < rect.right; x += 4) {
                  const px = Math.floor(
                      ((x - bounds.left) * canvas.width) / bounds.width,
                    ),
                    py = Math.floor(
                      ((y - bounds.top) * canvas.height) / bounds.height,
                    );
                  if (
                    px < 0 ||
                    py < 0 ||
                    px >= canvas.width ||
                    py >= canvas.height
                  )
                    continue;
                  const at = (py * canvas.width + px) * 4;
                  measured = Math.min(
                    measured,
                    ratio(
                      foreground,
                      light([bitmap[at], bitmap[at + 1], bitmap[at + 2]]),
                    ),
                  );
                }
          }
        }
        return {
          selector: finding.selector,
          ratio: measured,
          required: finding.requiredContrastRatio,
        };
      })
      .filter(Boolean);
  }, findings);
}
try {
  for (const width of widths)
    for (const colorScheme of ciColorSchemes()) {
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
      page.on("response", (response) => {
        if (
          response.url().includes("/assets/oddfish/") &&
          !response.ok() &&
          response.status() !== 304
        )
          errors.push(`Artwork failed: ${response.status()}`);
      });
      await page.clock.install({ time: new Date(`${day}T17:00:00Z`) });
      const inspect = async (state) => {
        if (await page.locator('.rare-stage[data-phase="feedback"]').count()) {
          // The test clock controls gameplay/RAF, while CSS fades use wall time.
          await page.waitForFunction(
            () =>
              getComputedStyle(document.querySelector(".rare-question"))
                .opacity === "1",
          );
        }
        const report = {
          width,
          colorScheme,
          state,
          ...(await auditPage(page)),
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
        report.sampledContrast = await sampleOceanContrast(
          page,
          report.findings,
        );
        for (const sample of report.sampledContrast)
          assert.ok(
            sample.ratio >= sample.required,
            `${state} contrast ${sample.ratio.toFixed(2)} < ${sample.required}: ${sample.selector}`,
          );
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
        .getByRole("link", { name: "Oddfish", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Start dive", exact: true })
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
        .getByRole("button", { name: "Sound off", exact: true })
        .click();
      await page.getByRole("button", { name: "Sound on", exact: true }).click();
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
        .getByRole("button", { name: "Start dive", exact: true })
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
      assert.equal(
        await page.locator(".rare-stage").getAttribute("data-phase"),
        "feedback",
      );
      assert.equal(
        await page
          .locator(".rare-stage")
          .evaluate((node) => node.classList.contains("is-diving")),
        true,
      );
      assert.equal(
        await page
          .getByRole("button", { name: "Dive deeper", exact: true })
          .isDisabled(),
        true,
      );
      await page.clock.fastForward(2600);
      await page.locator(".rare-stage:not(.is-diving)").waitFor();
      await page
        .getByRole("button", { name: "Dive deeper", exact: true })
        .waitFor();
      assert.match(
        await page.locator(".rare-award").textContent(),
        /25 points/,
      );
      await inspect("correct");
      await page.reload();
      await page
        .getByRole("button", { name: "Dive deeper", exact: true })
        .waitFor();
      await page.clock.fastForward(60000);
      assert.equal(
        await page.locator(".rare-track .is-filled").count(),
        1,
        "Feedback never starts the next timer",
      );
      await page
        .getByRole("button", { name: "Dive deeper", exact: true })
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
        "Dive deeper",
      );
      await inspect("timeout");
      await page.reload();
      await page
        .getByRole("button", { name: "Dive deeper", exact: true })
        .click();
      const auto = deck[2].answers.find((a) => a.points === 100);
      await input.fill(auto.aliases[0] ?? auto.name);
      await page.clock.fastForward(25001);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.locator(".rare-stage:not(.is-diving)").waitFor();
      assert.equal(
        await page
          .getByRole("button", { name: "Dive deeper", exact: true })
          .isDisabled(),
        false,
        "Changing motion preference lands the reveal",
      );
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.clock.fastForward(2600);
      await page
        .getByRole("heading", { name: auto.name, exact: true })
        .waitFor();
      assert.match(
        await page.locator(".rare-award").textContent(),
        /100 points/,
      );
      await page
        .getByRole("button", { name: "Dive deeper", exact: true })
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
          .getByRole("button", { name: "Dive deeper", exact: true })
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
            .getByRole("button", { name: "Start dive", exact: true })
            .waitFor();
          await page
            .getByRole("button", { name: "Daily", exact: true })
            .click();
          assert.equal(await input.inputValue(), `  ${text}  `);
        }
        await input.press("Enter");
        await page.clock.fastForward(2600);
        await page.locator(".rare-stage:not(.is-diving)").waitFor();
        expected += answer.points;
      }
      await page
        .getByRole("button", { name: "Surface", exact: true })
        .press("Enter");
      await page
        .getByRole("heading", {
          name: `${(expected * 10).toLocaleString()}m deep`,
          exact: true,
        })
        .waitFor();
      assert.equal(await page.locator(".rare-recap > li").count(), 7);
      await inspect("complete");
      await page.locator(".rare-answers summary").first().click();
      await page
        .locator(".rare-answers[open] .rare-answer-list li")
        .last()
        .waitFor({ state: "attached" });
      assert.equal(
        await page.locator(".rare-answers[open] .rare-answer-list li").count(),
        deck[0].answers.length,
      );
      assert.equal(
        await page.locator(".rare-answers > a").first().getAttribute("href"),
        deck[0].source.url,
      );
      await inspect("answers");
      await page.locator(".rare-answers summary").first().click();
      const completed = await page.evaluate(
        (key) => localStorage.getItem(key),
        dailyKey,
      );
      await page.reload();
      await page
        .getByRole("heading", {
          name: `${(expected * 10).toLocaleString()}m deep`,
          exact: true,
        })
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
        .getByRole("button", { name: "Dive again", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Start dive", exact: true })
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
          .getByRole("button", { name: "Dive deeper", exact: true })
          .click();
        await page.getByRole("button", { name: "Pass", exact: true }).click();
      }
      await page.getByRole("button", { name: "Surface", exact: true }).click();
      await page
        .getByRole("heading", { name: "0m deep", exact: true })
        .waitFor();
      const priorSeed = await page.evaluate(
        () => JSON.parse(localStorage.getItem("dailyo:rare:v1:practice")).seed,
      );
      await page.getByRole("button", { name: "New dive", exact: true }).click();
      await page
        .getByRole("button", { name: "Start dive", exact: true })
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
        .getByRole("heading", {
          name: `${(expected * 10).toLocaleString()}m deep`,
          exact: true,
        })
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
        .getByRole("button", { name: "Start dive", exact: true })
        .waitFor();
      await inspect("recovered");
      await page.clock.setSystemTime(new Date("2026-12-04T17:00:00Z"));
      await page.evaluate(() =>
        document.dispatchEvent(new Event("visibilitychange")),
      );
      await page
        .getByRole("button", { name: "Start dive", exact: true })
        .click();
      assert.equal(
        await page.locator("#rare-title").textContent(),
        rareDeck("2026-12-04")[0].prompt,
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
  if (ciShared()) {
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
        .getByRole("button", { name: "Start dive", exact: true })
        .waitFor();
      await page.evaluate((value) => {
        document.documentElement.style.zoom = String(value);
      }, zoom);
      await page
        .getByRole("button", { name: "Start dive", exact: true })
        .press("Enter");
      await page
        .getByRole("textbox", { name: "Your answer", exact: true })
        .fill("testing larger text");
      reports.push({
        width,
        zoom,
        state: "playing-zoom",
        ...(await auditPage(page)),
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
          (ciArgs.length ? ` ${ciArgs.join(" ")}` : ""),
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
  `${receipts.length} Oddfish journeys passed. Lintapple: ${reports.some((report) => report.toolError) ? "incomplete" : "no confirmed findings"}; ${reports.flatMap((r) => r.findings).filter((f) => f.status === "unresolved").length} unresolved checks retained in the report. Help colors independently meet AA contrast.`,
);

const incomplete = reports.filter((report) => report.toolError);
if (incomplete.length) {
  console.error(
    `${incomplete.length} Safari UI audits did not finish: ${incomplete[0].toolError}`,
  );
  process.exitCode = 2;
}
