import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import { base, collectErrors } from "./browser-helpers.mjs";
import { ciWidths } from "./ci-parts.mjs";

const out = "test-results/feed-personalization";
await fs.mkdir(out, { recursive: true });
const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
const browser = await chromium.launch();
const receipts = [];
try {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 1000 },
  ].filter((v) => ciWidths([390, 1440]).includes(v.width)))
    for (const colorScheme of ["light", "dark"]) {
      const context = await browser.newContext({
        viewport,
        colorScheme,
        hasTouch: viewport.width === 390,
      });
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      const errors = collectErrors(page);
      await page.clock.setFixedTime(new Date("2026-11-30T17:00:00Z"));
      await page.goto(base + "/");
      const showing = () =>
        page.locator("#feed-game iframe[title]:not(.feed-loading)");
      await page
        .frameLocator('iframe[title="wordguess"]')
        .locator(".wordguess-key")
        .first()
        .waitFor();
      assert.equal(await page.locator("#feed-progress").innerText(), "1 of 3");
      await page
        .getByRole("button", { name: "Edit games", exact: true })
        .press("Enter");
      const editor = page.getByRole("dialog", { name: "Your games" });
      assert.deepEqual(await editor.locator(".lineup-name").allTextContents(), [
        "Word guess",
        "Groups",
        "Letter hive",
      ]);
      assert.deepEqual(
        (await editor.locator(".lineup-add button").allTextContents()).slice(
          0,
          5,
        ),
        ["Mini crossword", "Path", "Mini Sudoku", "Crowns", "Balance"],
        "Add games follows the shared directory ranking",
      );
      for (const name of ["Shapes", "Balance", "Chess"])
        await editor
          .getByRole("button", { name: `Add ${name}`, exact: true })
          .press("Enter");
      for (const name of ["Groups"])
        await editor
          .getByRole("button", { name: `Remove ${name}`, exact: true })
          .press("Enter");
      await editor
        .getByRole("button", { name: "Move Letter hive up", exact: true })
        .press("Enter");
      for (let i = 0; i < 2; i++)
        await editor
          .getByRole("button", { name: "Move Word guess down", exact: true })
          .press("Enter");
      assert.deepEqual(await editor.locator(".lineup-name").allTextContents(), [
        "Letter hive",
        "Shapes",
        "Balance",
        "Word guess",
        "Chess",
      ]);
      const saveBox = await editor
        .getByRole("button", { name: "Save", exact: true })
        .boundingBox();
      assert.ok(
        saveBox.y >= 0 &&
          saveBox.y + saveBox.height <= viewport.height &&
          saveBox.x >= 0 &&
          saveBox.x + saveBox.width <= viewport.width,
        "Save remains visible while editing",
      );
      assert.ok(
        await editor.evaluate((n) => n.scrollWidth <= n.clientWidth),
        "Editor has no horizontal overflow",
      );
      const names = await editor.locator(".lineup-name").evaluateAll((ns) =>
        ns.map((n) => ({
          text: n.textContent,
          height: n.getBoundingClientRect().height,
        })),
      );
      assert.ok(
        names.every((n) => n.height < 30),
        JSON.stringify(names),
      );
      const editorReport = await checkPage(page, policy);
      assert.deepEqual(
        editorReport.findings.filter((f) => f.status !== "unresolved"),
        [],
        JSON.stringify(editorReport.findings),
      );
      await page.screenshot({
        path: `${out}/${viewport.width}-${colorScheme}-editor.png`,
      });
      await editor
        .getByRole("button", { name: "Save", exact: true })
        .press("Enter");
      await page
        .frameLocator('iframe[title="hive"]')
        .locator(".hive-cell")
        .first()
        .waitFor();
      const chosen = await page.evaluate(() =>
        JSON.parse(localStorage.getItem("dailyo:feed:lineup")),
      );
      assert.deepEqual(chosen, [
        "hive",
        "shaperot",
        "balance",
        "wordguess",
        "chessrot",
      ]);
      await page
        .getByRole("button", { name: "Edit games", exact: true })
        .press("Enter");
      await editor
        .getByRole("button", { name: "Remove Balance", exact: true })
        .press("Enter");
      await page.keyboard.press("Escape");
      assert.deepEqual(
        await page.evaluate(() =>
          JSON.parse(localStorage.getItem("dailyo:feed:lineup")),
        ),
        chosen,
      );
      await page.goto("about:blank");
      await page.goto(base + "/");
      const hive = page.frameLocator('iframe[title="hive"]');
      await hive.locator(".hive-cell").first().waitFor();
      await page.screenshot({
        path: `${out}/${viewport.width}-${colorScheme}-home.png`,
      });
      await hive.getByText("Finish puzzle", { exact: true }).press("Enter");
      await hive
        .getByRole("button", { name: "Show missed words", exact: true })
        .press("Enter");
      await page
        .getByRole("button", { name: "Next game", exact: true })
        .press("Enter");
      const shapes = page.frameLocator('iframe[title="shaperot"]');
      for (let i = 0; i < 5; i++) {
        await shapes
          .getByRole("button", { name: "Show answer", exact: true })
          .press("Enter");
        await shapes
          .getByRole("button", {
            name: i === 4 ? "See results" : "Next",
            exact: true,
          })
          .press("Enter");
      }
      await page
        .getByRole("button", { name: "Next game", exact: true })
        .press("Enter");
      await page
        .frameLocator('iframe[title="balance"]')
        .locator(".balance-grid")
        .waitFor();
      await page.reload();
      await page
        .frameLocator('iframe[title="balance"]')
        .locator(".balance-grid")
        .waitFor();
      assert.equal(await page.locator("#feed-progress").innerText(), "3 of 5");
      assert.equal(await showing().getAttribute("title"), "balance");
      const resumed = await checkPage(page, policy);
      assert.deepEqual(
        resumed.findings.filter((f) => f.status !== "unresolved"),
        [],
        JSON.stringify(resumed.findings),
      );
      await page.screenshot({
        path: `${out}/${viewport.width}-${colorScheme}-resumed.png`,
      });
      assert.deepEqual(errors, []);
      receipts.push({
        viewport,
        colorScheme,
        chosen,
        progress: "3 of 5",
        errors,
        reports: [editorReport, resumed],
      });
      await context.close();
    }
} finally {
  await browser.close();
  await fs.writeFile(
    `${out}/receipts${process.argv.slice(2).join("")}.json`,
    JSON.stringify(receipts, null, 2),
  );
}
console.log(
  "Personal Daily feed: home, add/remove/order, keyboard, cancel, save, reload, completion and resume passed on phone/desktop under both preferences.",
);
