import { ciWidths, ciGames } from "./ci-parts.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import { visualSet } from "../dist/games/visual-puzzles.js";
import { extraPuzzle, prepareExtra } from "../dist/games/extra-puzzles.js";
import { base } from "./browser-helpers.mjs";
const read = async (name) =>
  JSON.parse(
    await fs.readFile(
      new URL(`../dist/games/data/${name}.json`, import.meta.url),
      "utf8",
    ),
  );
const policy = JSON.parse(
  await fs.readFile(new URL("../ui-policy.json", import.meta.url), "utf8"),
);
const onlyDifficulty = process.argv
  .find((arg) => arg.startsWith("--ci-difficulty="))
  ?.split("=")[1];
assert.ok(!onlyDifficulty || ["standard", "hard"].includes(onlyDifficulty));
const partArg = process.argv.find((arg) => arg.startsWith("--ci-part="));
const partMatch = partArg?.match(/^--ci-part=(\d+)\/(\d+)$/);
assert.ok(!partArg || partMatch, "Use --ci-part=index/count");
const part = partMatch ? Number(partMatch[1]) : 1;
const parts = partMatch ? Number(partMatch[2]) : 1;
assert.ok(part >= 1 && part <= parts, "Invalid photo partition");
const receiptPart =
  process.argv
    .slice(2)
    .map((arg) => arg.replace(/[^a-zA-Z0-9_.-]/g, "-"))
    .join("-") || "all";
const receiptSuffix = receiptPart === "all" ? "" : `-${receiptPart}`;
const ui = process.argv.includes("--ui"),
  reports = [],
  checks = [],
  errors = [];
const out = new URL("../test-results/puzzle-pools/", import.meta.url);
await fs.mkdir(out, { recursive: true });
function seedPractice({ game, seed, difficulty, once }) {
  if (once) {
    if (sessionStorage.getItem("test:photo-pool:seeded")) return;
    sessionStorage.setItem("test:photo-pool:seeded", "1");
  }
  localStorage.setItem(`dailyo:${game}:v1:mode`, JSON.stringify("practice"));
  localStorage.setItem(
    `dailyo:${game}:v1:difficulty`,
    JSON.stringify(difficulty),
  );
  localStorage.setItem(
    `dailyo:${game}:v1:practice${difficulty === "standard" ? "" : ":" + difficulty}`,
    JSON.stringify({ seed }),
  );
}
const browser = await chromium.launch();
let currentPage;
try {
  for (const viewport of policy.viewports.filter((v) =>
    ciWidths(policy.viewports.map((v) => v.width)).includes(v.width),
  )) {
    const context = await browser.newContext({
      viewport,
      colorScheme: "dark",
      reducedMotion: "reduce",
    });
    const practiceSubmissions = [];
    let dailyScoreMock = false;
    context.on("request", (request) => {
      if (
        !dailyScoreMock &&
        new URL(request.url()).pathname === "/api/daily-score"
      )
        practiceSubmissions.push(request.url());
    });
    const page = await context.newPage();
    const captureSession = await context.newCDPSession(page);
    // The caller has decoded the image and awaited fonts in reduced motion.
    // Keep every full-page PNG, using Chromium's lossless fast encoder.
    const captureQuestion = async (path) => {
      const { cssContentSize } = await captureSession.send(
        "Page.getLayoutMetrics",
      );
      const { data } = await captureSession.send("Page.captureScreenshot", {
        format: "png",
        optimizeForSpeed: true,
        captureBeyondViewport: true,
        clip: {
          x: 0,
          y: 0,
          width: cssContentSize.width,
          height: cssContentSize.height,
          scale: 1,
        },
      });
      await fs.writeFile(path, Buffer.from(data, "base64"));
    };
    currentPage = page;
    page.on("pageerror", (e) => errors.push(e.message));
    await page.clock.setFixedTime(new Date("2026-11-19T16:00:00Z"));
    for (const game of ciGames(["skyrot", "skylinerot", "zoomrot"])) {
      const rows = await read(game),
        old = game === "zoomrot" ? 11 : 12,
        seeds = new Map(),
        candidateSeeds = [];
      for (let i = 0; seeds.size < rows.length && i < 10000; i++) {
        const seed = `practice:expanded-${i}`,
          q = visualSet(game, rows, seed)[0];
        candidateSeeds.push(seed);
        if (!seeds.has(q.item.id)) seeds.set(q.item.id, seed);
      }
      const wanted = rows.filter(
        (row, index) => index >= old || row.image.endsWith(".webp"),
      );
      const byId = new Map(rows.map((row) => [row.id, row]));
      for (const row of wanted)
        assert.ok(
          seeds.has(row.id),
          "Every subject remains reachable as the opening question",
        );
      for (const difficulty of ["standard", "hard"].filter(
        (value) => !onlyDifficulty || value === onlyDifficulty,
      )) {
        // Cover the complete catalog with real five-question practice games.
        // Assign each subject to one batch so screenshots and receipts stay unique.
        const remaining = new Set(wanted.map((row) => row.id));
        // Every seed was already scanned for opening-question reachability.
        // Reuse all of them to cover more new subjects per complete game.
        const candidates = candidateSeeds.map((seed) => ({
          seed,
          deck: visualSet(game, rows, seed, false, 0, difficulty),
        }));
        const batches = [];
        const gain = (batch) =>
          batch.deck.filter((q) => remaining.has(q.item.id));
        while (remaining.size) {
          const best = candidates.reduce((best, next) =>
            gain(next).length > gain(best).length ? next : best,
          );
          const targets = gain(best).map((q) => q.item.id);
          assert.ok(
            targets.length,
            "Every required photo subject must be covered",
          );
          batches.push({ ...best, targets });
          for (const id of targets) remaining.delete(id);
        }
        assert.ok(parts <= batches.length, "Select a nonempty photo partition");
        const selected = batches.filter(
          (_, index) => index % parts === part - 1,
        );
        const expected = new Set(selected.flatMap((batch) => batch.targets));
        const seen = new Set();
        for (const batch of selected) {
          // Prepare these five fixture files concurrently; the game still loads
          // and decodes every image through its own normal browser request.
          await Promise.all(
            batch.deck.map(async ({ item }) => {
              const response = await page.request.get(
                new URL(item.image, base).href,
              );
              assert.equal(
                response.status(),
                200,
                "Every clue image must be available",
              );
              await response.dispose();
            }),
          );
          const practice = { game, seed: batch.seed, difficulty };
          if (page.url() === "about:blank")
            await page.addInitScript(seedPractice, { ...practice, once: true });
          else await page.evaluate(seedPractice, practice);
          await page.goto(`${base}/${game}/?practice=1`);
          await page.evaluate(() => document.fonts.ready);
          for (const [index, q] of batch.deck.entries()) {
            const row = byId.get(q.item.id);
            const capture = batch.targets.includes(row.id);
            await page.waitForFunction(
              (src) =>
                document
                  .querySelector(".visual-viewport img")
                  ?.getAttribute("src") === src,
              row.image,
            );
            const image = page.locator(".visual-viewport img");
            await image.evaluate((i) => i.decode());
            assert.equal(await image.getAttribute("src"), row.image);
            assert.ok(
              await page.evaluate(
                () => document.documentElement.scrollWidth <= innerWidth,
              ),
            );
            assert.equal(await page.locator(".visual-choice").count(), 4);
            if (capture && (row === rows[old] || row.image.endsWith(".webp"))) {
              if (ui)
                reports.push({
                  game,
                  difficulty,
                  width: viewport.width,
                  state: "question",
                  ...(await checkPage(page, policy)),
                });
              await captureQuestion(
                new URL(
                  `${game}-${row.id}-${difficulty}-${viewport.width}.png`,
                  out,
                ).pathname,
              );
            }
            // The decoded reduced-motion question is ready. Send real pointer
            // input without repeating Playwright's two-frame stability wait.
            await page.locator("#visual-feedback").waitFor({ state: "hidden" });
            await page
              .getByRole("button", { name: row.name, exact: true })
              .click({ force: true });
            await page
              .locator("#visual-feedback")
              .filter({ hasText: "100 / 100 points" })
              .waitFor();
            await image.evaluate((i) => i.decode());
            assert.equal(await image.getAttribute("alt"), row.name);
            await page.locator(".visual-source summary").click({ force: true });
            assert.equal(
              await page
                .locator(".visual-source")
                .evaluate((node) => node.open),
              true,
            );
            assert.equal(
              await page
                .locator(".visual-source a")
                .first()
                .getAttribute("href"),
              row.source,
            );
            if (
              capture &&
              (row === rows[old] || row.image.endsWith(".webp")) &&
              ui
            )
              reports.push({
                game,
                difficulty,
                width: viewport.width,
                state: "answer and source",
                ...(await checkPage(page, policy)),
              });
            if (capture) {
              checks.push({
                game,
                id: row.id,
                difficulty,
                width: viewport.width,
                passed: true,
              });
              seen.add(row.id);
            }
            await page
              .getByRole("button", {
                name: index === 4 ? "See results" : "Next",
                exact: true,
              })
              .click({ force: true });
          }
          await page
            .getByRole("heading", { name: "500 / 500 points", exact: true })
            .waitFor();
        }
        assert.deepEqual(seen, expected);
        console.log(
          "PHOTO_POOL_COVERAGE " +
            JSON.stringify({
              width: viewport.width,
              game,
              difficulty,
              part,
              parts,
              ids: [...seen].sort(),
              recap: part === 1,
              ladder:
                part === 1 &&
                game === "skyrot" &&
                (!onlyDifficulty || onlyDifficulty === "standard"),
            }),
        );
      }
      if (part === 1) {
        // Routing disables the entire browser cache. Practice never submits a
        // Daily score; intercept only the Daily journey that needs this mock.
        dailyScoreMock = true;
        await context.route("**/api/daily-score", (route) =>
          route.fulfill({ status: 404 }),
        );
        // A complete expanded Daily set exercises future selection, scoring and saved recap.
        await page.evaluate((game) => {
          localStorage.setItem(
            `dailyo:${game}:v1:mode`,
            JSON.stringify("daily"),
          );
        }, game);
        await page.goto(`${base}/${game}/`);
        await page.locator("#question-title").waitFor();
        const scoreResponse = page.waitForResponse("**/api/daily-score");
        for (const [i, q] of visualSet(game, rows, "2026-11-19").entries()) {
          await page
            .getByRole("button", { name: q.item.name, exact: true })
            .click();
          await page
            .locator("#visual-feedback")
            .filter({ hasText: "100 / 100 points" })
            .waitFor();
          await page
            .getByRole("button", {
              name: i === 4 ? "See results" : "Next",
              exact: true,
            })
            .click();
        }
        await page
          .getByRole("heading", { name: "500 / 500 points", exact: true })
          .waitFor();
        assert.equal((await scoreResponse).status(), 404);
        const restoredScoreResponse =
          page.waitForResponse("**/api/daily-score");
        await page.reload();
        await page
          .getByRole("heading", { name: "500 / 500 points", exact: true })
          .waitFor();
        assert.equal((await restoredScoreResponse).status(), 404);
        await context.unroute("**/api/daily-score");
        dailyScoreMock = false;
      }
    }
    console.log(
      `${viewport.width}px: assigned photo subjects and practice scoring passed.`,
    );
    if (
      part === 1 &&
      ciGames(["skyrot", "skylinerot", "zoomrot"]).includes("skyrot") &&
      (!onlyDifficulty || onlyDifficulty === "standard")
    ) {
      const ladders = await read("ladderrot"),
        data = prepareExtra("ladderrot", ladders, await read("ladder-words"));
      for (const index of [29, 128, 129, 500, 999]) {
        const token = `practice:deck:${index}:expanded-check`,
          puzzle = extraPuzzle("ladderrot", data, token);
        await page.evaluate(
          (token) =>
            localStorage.setItem(
              "dailyo:ladderrot:v1:practice",
              JSON.stringify({ token, puzzle: "", moves: [] }),
            ),
          token,
        );
        await page.goto(`${base}/ladderrot/?practice=1`);
        await page.locator("#extra-title").waitFor();
        assert.equal(
          (await page.locator("#extra-title").innerText()).toLowerCase(),
          `${puzzle.start} to ${puzzle.goal}`,
        );
        for (const word of puzzle.solution.slice(1)) {
          await page.getByLabel("Next word").fill(word);
          await page
            .getByRole("button", { name: "Add word", exact: true })
            .click();
        }
        await page
          .getByRole("button", { name: "New puzzle", exact: true })
          .waitFor();
        checks.push({
          game: "ladderrot",
          id: puzzle.id,
          width: viewport.width,
          passed: true,
        });
      }
    }
    assert.deepEqual(
      practiceSubmissions,
      [],
      "Practice must not submit Daily scores",
    );
    await context.close();
  }
  assert.deepEqual(errors, []);
} catch (error) {
  if (currentPage && !currentPage.isClosed()) {
    await currentPage.screenshot({
      path: new URL(`failure${receiptSuffix}.png`, out).pathname,
      fullPage: true,
    });
    await fs.writeFile(
      new URL(`failure${receiptSuffix}.json`, out),
      JSON.stringify(
        {
          url: currentPage.url(),
          text: await currentPage.locator("body").innerText(),
          storage: await currentPage
            .evaluate(() => ({ ...localStorage }))
            .catch(() => null),
        },
        null,
        2,
      ),
    );
  }
  throw error;
} finally {
  await browser.close();
  await fs.writeFile(
    new URL(`browser${receiptSuffix}.json`, out),
    JSON.stringify({ base, checks, errors }, null, 2),
  );
  if (ui)
    await fs.writeFile(
      new URL(`ui${receiptSuffix}.json`, out),
      JSON.stringify(reports, null, 2),
    );
}
console.log(
  `${checks.length} expanded-photo and ladder browser checks passed.`,
);
if (
  ui &&
  reports.some(
    (r) => r.violations?.length || r.issues?.length || r.findings?.length,
  )
)
  process.exitCode = 1;
