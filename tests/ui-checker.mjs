// Keep the checker honest for single-letter controls and clipped map paint.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import { base } from "./browser-helpers.mjs";
const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
const out = "test-results/ui-checker";
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch();
const reports = [];
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      colorScheme: "dark",
      deviceScaleFactor: 2,
    });
    await page.goto(`${base}/wordguess/`);
    await page.locator(".wordguess-key").first().waitFor();
    await page.setContent(`<html lang="en"><head>
      <link rel="stylesheet" href="${base}/design-system.css">
      <link rel="stylesheet" href="${base}/components.css">
      <style>
        main { padding: var(--space-6); display: grid; gap: var(--space-6); }
        .map { position: relative; height: 120px; overflow: hidden; isolation: isolate; }
        svg { display: block; width: 100%; height: 100%; }
        .covered { position: relative; }
        .covered button { width: 100%; padding-inline: var(--space-4); }
        .cover { position: absolute; inset: 0; background: var(--paper); }
        #bad-contrast { color: var(--well); background: var(--paper); }
      </style></head><body><main>
      <button id="letter" aria-label="B, in the right spot">B</button>
      <button id="word" aria-label="Delete letter">Delete</button>
      <div class="map" aria-hidden="true"><svg><g transform="translate(0,-200)"><path d="M0 0H2000V2000H0Z" fill="white"/></g></svg></div>
      <p id="bad-contrast">This text has insufficient contrast.</p>
      <button id="bad-name" aria-label="Add">Delete</button>
      <button id="bad-letter" aria-label="C">B</button>
      <button id="symbol" aria-label="Close">×</button>
      <div class="covered"><button id="covered">Continue</button><div class="cover"></div></div>
      </main></body></html>`);
    await page.locator("#letter").waitFor();
    const report = await checkPage(page, policy);
    reports.push({ width, ...report });
    await page.screenshot({ path: `${out}/${width}.png`, fullPage: true });
    const ids = await page.evaluate(
      (findings) =>
        Object.fromEntries(
          findings.map((f) => [
            f.selector,
            document.querySelector(f.selector)?.id,
          ]),
        ),
      report.findings,
    );
    const forId = (id) => report.findings.filter((f) => ids[f.selector] === id);
    // Check actual names and browser painting independently of the disputed audit.
    assert.equal(
      await page
        .getByRole("button", { name: "B, in the right spot", exact: true })
        .count(),
      1,
    );
    assert.equal(
      await page.locator("#letter").evaluate((n) => {
        const r = n.getBoundingClientRect();
        return (
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === n
        );
      }),
      true,
    );
    assert.deepEqual(
      forId("letter"),
      [],
      "A named letter is meaningful and the clipped map cannot cover it",
    );
    assert.deepEqual(forId("word"), []);
    assert.ok(
      forId("bad-name").some(
        (f) =>
          f.rule === "label-consistency" && (f.status ?? "failed") === "failed",
      ),
    );
    assert.ok(
      forId("bad-contrast").some(
        (f) =>
          f.rule === "text-contrast" && (f.status ?? "failed") === "failed",
      ),
    );
    assert.ok(
      forId("bad-letter").some(
        (f) => f.rule === "label-consistency" && f.status === "failed",
      ),
    );
    assert.ok(
      forId("symbol").some(
        (f) => f.rule === "label-consistency" && f.status === "unresolved",
      ),
      "Ambiguous symbols still need review",
    );
    assert.ok(
      forId("covered").some((f) => f.rule === "text-contrast"),
      "Real coverage remains a finding",
    );
    if (width === 390) {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto(`${base}/rush/trainrot/`);
      await page
        .getByRole("button", { name: "How to play", exact: true })
        .waitFor();
      await page.evaluate(() => document.fonts.ready);
      const narrowReport = await checkPage(page, policy);
      reports.push({ width: 320, state: "wordmark", ...narrowReport });
      const brandReadings = await page.evaluate(
        (findings) =>
          findings.filter(
            (finding) =>
              document.querySelector(finding.selector) ===
              document.querySelector(".site-brand"),
          ),
        narrowReport.findings,
      );
      assert.ok(
        brandReadings.some(
          (f) => f.rule === "label-consistency" && f.status === "unresolved",
        ),
        "A partial reading of the small full wordmark retains manual review",
      );
      assert.ok(brandReadings.every((f) => f.status !== "failed"));
      await page.screenshot({
        path: `${out}/320-wordmark.png`,
        fullPage: true,
      });
    }
    await page.close();
  }
} finally {
  await browser.close();
  await fs.writeFile(`${out}/reports.json`, JSON.stringify(reports, null, 2));
}
console.log(
  "UI checker: named letters and clipped maps pass; mismatched names, low contrast and covered text remain findings.",
);
