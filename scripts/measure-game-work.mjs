// Serve a completed build, then compare it with an earlier committed browser
// build: TRAINROT_TEST_URL=http://127.0.0.1:4173 node scripts/measure-game-work.mjs <ref>
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import { chromium } from "playwright";
const ref = process.argv[2];
if (!ref)
  throw new Error("Pass the baseline Git ref to compare with the served build");
const base = process.env.TRAINROT_TEST_URL ?? "http://127.0.0.1:4173";
const browser = await chromium.launch();
const receipts = {};
try {
  for (const variant of ["before", "after"]) {
    const page = await browser.newPage();
    if (variant === "before")
      for (const name of [
        "quick-puzzles",
        "chess-puzzles",
        "board-game",
        "price-ruler",
        "rare-sea",
      ]) {
        const body = execFileSync(
          "git",
          ["show", `${ref}:dist/games/${name}.js`],
          { encoding: "utf8" },
        );
        await page.route(`**/games/${name}.js*`, (route) =>
          route.fulfill({ contentType: "application/javascript", body }),
        );
      }
    await page.goto(base);
    const calculations = await page.evaluate(async () => {
      const NativeSet = globalThis.Set;
      let permutationSets = 0;
      globalThis.Set = class extends NativeSet {
        constructor(items) {
          if (
            Array.isArray(items) &&
            items.length === 4 &&
            items.every((n) => Number.isInteger(n) && n >= 0 && n < 4)
          )
            permutationSets++;
          super(items);
        }
      };
      const started = performance.now();
      const quick = await import("/games/quick-puzzles.js?measurement");
      const quickImportMs = performance.now() - started;
      globalThis.Set = NativeSet;
      const raw = await (
        await fetch("/games/data/wordguess-guesses.json")
      ).json();
      const nativeSort = Array.prototype.sort;
      let dictionarySorts = 0;
      Array.prototype.sort = function (...args) {
        if (
          this.length === 5 &&
          this.every((c) => typeof c === "string" && c.length === 1)
        )
          dictionarySorts++;
        return nativeSort.apply(this, args);
      };
      quick.withAnagramAnswers(quick.anagramPuzzle("measurement", 0), raw);
      dictionarySorts = 0;
      quick.withAnagramAnswers(quick.anagramPuzzle("measurement", 1), raw);
      const secondDictionarySorts = dictionarySorts;
      dictionarySorts = 0;
      quick.withAnagramAnswers(quick.anagramPuzzle("measurement", 2), raw);
      const sixLetterDictionarySorts = dictionarySorts;
      Array.prototype.sort = nativeSort;
      const chess = await import("/games/chess-puzzles.js");
      const data = chess.prepareChess(
        await (await fetch("/games/data/chessrot.json")).json(),
      );
      const puzzles = chess.chessSet(data, "2026-12-01");
      const answers = puzzles.map((p) => ({
        moves: p.solution.filter((_, i) => i % 2 === 0),
        revealed: false,
      }));
      const nativeFilter = Array.prototype.filter;
      let legalGenerations = 0;
      Array.prototype.filter = function (...args) {
        if (
          this[0] &&
          typeof this[0] === "object" &&
          "from" in this[0] &&
          "piece" in this[0]
        )
          legalGenerations++;
        return nativeFilter.apply(this, args);
      };
      const score = chess.gradeChess(puzzles, answers);
      Array.prototype.filter = nativeFilter;
      const { money } = await import("/games/price-ruler.js");
      const NativeFormat = Intl.NumberFormat;
      let currencyConstructions = 0;
      Intl.NumberFormat = function (...args) {
        currencyConstructions++;
        return new NativeFormat(...args);
      };
      for (let i = 0; i < 1000; i++) money(i);
      Intl.NumberFormat = NativeFormat;
      return {
        permutationSets,
        quickImportMs,
        bankSizes: [quick.anagramDeck.length, quick.numberDeck.length],
        secondDictionarySorts,
        sixLetterDictionarySorts,
        score,
        legalGenerations,
        currencyConstructions,
      };
    });
    await page.goto(`${base}/wordguess/`);
    await page.locator(".wordguess-key").first().waitFor();
    await page.evaluate(() => {
      const create = document.createElement;
      window.createdForDraft = 0;
      document.createElement = function (...args) {
        window.createdForDraft++;
        return create.apply(this, args);
      };
    });
    await page.keyboard.press("a");
    calculations.nodesPerLetter = await page.evaluate(
      () => window.createdForDraft,
    );
    await page.addInitScript(() => {
      window.styleReads = 0;
      window.canvasPaints = 0;
      const style = getComputedStyle;
      window.getComputedStyle = function (...args) {
        window.styleReads++;
        return style.apply(this, args);
      };
      const clear = CanvasRenderingContext2D.prototype.clearRect;
      CanvasRenderingContext2D.prototype.clearRect = function (...args) {
        window.canvasPaints++;
        return clear.apply(this, args);
      };
    });
    await page.goto(`${base}/rare/`);
    await page.locator("#rare-depth").waitFor();
    await page.evaluate(() => {
      window.styleReads = 0;
      window.canvasPaints = 0;
    });
    await page.waitForTimeout(1000);
    Object.assign(
      calculations,
      await page.evaluate(() => ({
        stylesPerSecond: window.styleReads,
        paintsPerSecond: window.canvasPaints,
      })),
    );
    receipts[variant] = calculations;
    await page.close();
  }
} finally {
  await browser.close();
}
const receipt = {
  baseline: execFileSync("git", ["rev-parse", ref], {
    encoding: "utf8",
  }).trim(),
  candidate: execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim(),
  base,
  runtime: process.version,
  ...receipts,
};
await fs.mkdir("test-results/game-work", { recursive: true });
await fs.writeFile(
  "test-results/game-work/receipt.json",
  JSON.stringify(receipt, null, 2) + "\n",
);
console.log(JSON.stringify(receipt, null, 2));
