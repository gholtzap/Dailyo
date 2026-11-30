import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { base, collectErrors } from "./browser-helpers.mjs";

const output = "test-results/anagram-answers";
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
  for (const { failFirst, runSuffix, word } of [
    { failFirst: false, runSuffix: "026", word: "TEARS" },
    { failFirst: true, runSuffix: "026", word: "TEARS" },
    { failFirst: false, runSuffix: "123", word: "TOOLS" },
  ]) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    page.setDefaultTimeout(10000);
    const errors = collectErrors(page);
    await page.clock.setFixedTime(new Date("2030-03-11T17:00:00Z"));
    await page.addInitScript((suffix) => {
      if (window === window.parent)
        crypto.randomUUID = () => `00000000-0000-4000-8000-000000000${suffix}`;
    }, runSuffix);
    let unavailable = failFirst;
    await page.route("**/games/data/wordguess-guesses.json", (route) =>
      unavailable
        ? route.fulfill({ status: 503, body: "Unavailable" })
        : route.continue(),
    );
    await page.goto(`${base}/rush/anagram/`);
    if (failFirst) {
      await page.getByText("Anagram couldn’t load", { exact: true }).waitFor();
      unavailable = false;
      await page.getByRole("button", { name: "Retry", exact: true }).click();
    }
    const frame = page.frameLocator('iframe[title="anagram"]:not([hidden])');
    await frame.locator(".quick-play").waitFor();
    const rack = (
      await frame.locator(".quick-rack [data-tile]").allTextContents()
    ).join("");
    if (runSuffix === "123")
      assert.ok(
        !["TOOLS", "STOOL", "LOOTS", "SLOOT"].includes(rack),
        "The rack starts scrambled",
      );
    await frame.locator("#quick-title").focus();
    await page.keyboard.type(word);
    await page.keyboard.press("Enter");
    await page.locator("#rush-status").filter({ hasText: "Correct" }).waitFor();
    await page
      .getByRole("button", { name: "Keep answer", exact: true })
      .click();
    await page.screenshot({
      path: `${output}/${runSuffix}-${failFirst ? "retry" : "alternate"}.png`,
      fullPage: true,
    });
    assert.deepEqual(errors, []);
    await page.close();
  }
  await fs.writeFile(
    `${output}/receipt.json`,
    JSON.stringify(
      {
        input: "TEARS for AERST",
        expected: "Correct",
        actual: "Correct",
        recovery: "503 → Retry → same puzzle accepts TEARS",
        command: "node tests/anagram-answers.mjs",
      },
      null,
      2,
    ),
  );
  console.log(
    "Anagram accepts alternate words and recovers from an unavailable dictionary.",
  );
} finally {
  await browser.close();
}
