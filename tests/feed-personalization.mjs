import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import { base, collectErrors } from "./browser-helpers.mjs";
import { ciWidths } from "./ci-parts.mjs";
import { makeBoard } from "../dist/games/board-factory.js";
import { lineupLink } from "../dist/daily/lineup.js";

const sharedIds = ["hive", "shaperot", "balance", "wordguess", "chessrot"];
const sharedNames = ["Letter hive", "Shapes", "Balance", "Word guess", "Chess"];

const out = "test-results/feed-personalization";
await fs.mkdir(out, { recursive: true });
const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
const browser = await chromium.launch();
const receipts = [];

async function verifyDefault(viewport, colorScheme) {
  const context = await browser.newContext({
    viewport,
    colorScheme,
    reducedMotion: "reduce",
    hasTouch: viewport.width === 390,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = collectErrors(page);
  const reports = [];
  const ids = ["wordguess", "groups", "hive", "rare"];
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text) => {
          window.sharedDefault = text;
        },
      },
    });
  });
  await page.clock.setFixedTime(new Date("2026-12-03T17:00:00Z"));
  await page.goto(base + "/");
  for (const [index, id] of ids.entries()) {
    await page.locator(`iframe[title="${id}"]:not(.feed-loading)`).waitFor();
    assert.equal(
      await page.locator("#feed-progress").innerText(),
      `${index + 1} of 4`,
    );
    if (id !== "rare")
      await page
        .getByRole("button", { name: "Skip game", exact: true })
        .click();
  }
  const rare = page.frameLocator('iframe[title="rare"]');
  const inspect = async (name) => {
    const child = page.frames().find((frame) => frame.url().includes("/rare/"));
    for (const target of [page, ...(child ? [child] : [])]) {
      const report = await checkPage(target, policy);
      reports.push({ name, url: target.url(), ...report });
      assert.deepEqual(
        report.findings.filter((finding) => finding.status !== "unresolved"),
        [],
      );
    }
    await page.screenshot({
      path: `${out}/${viewport.width}-${colorScheme}-default-${name}.png`,
    });
  };
  await rare.getByRole("button", { name: "Start dive", exact: true }).waitFor();
  await inspect("ready");
  await page.reload();
  await rare.getByRole("button", { name: "Start dive", exact: true }).click();
  await rare
    .getByRole("textbox", { name: "Your answer", exact: true })
    .fill("draft");
  await page.reload();
  assert.equal(
    await rare
      .getByRole("textbox", { name: "Your answer", exact: true })
      .inputValue(),
    "draft",
  );
  await inspect("playing");
  for (let index = 0; index < 7; index++) {
    await rare.getByRole("button", { name: "Pass", exact: true }).click();
    if (index === 0) await inspect("feedback");
    await rare
      .getByRole("button", {
        name: index === 6 ? "Surface" : "Dive deeper",
        exact: true,
      })
      .click();
  }
  await rare.locator(".rare-final-score").waitFor();
  await inspect("complete");
  await page.getByRole("button", { name: "See recap", exact: true }).click();
  await page.locator("#feed-recap").waitFor();
  assert.deepEqual(await page.locator("#feed-results li").allTextContents(), [
    "Word guessSkipped",
    "GroupsSkipped",
    "Letter hiveSkipped",
    "Oddfish0/700",
  ]);
  await page.locator("#feed-copy").click();
  await page
    .locator("#feed-copy-status")
    .filter({ hasText: "Copied" })
    .waitFor();
  assert.ok(
    (await page.evaluate(() => window.sharedDefault)).startsWith(
      lineupLink(ids) + "\n",
    ),
  );
  await inspect("recap");
  await page.reload();
  await page.locator("#feed-recap").waitFor();
  assert.deepEqual(errors, []);
  await context.close();
  return { ids, reports, errors };
}

async function verifyRecipient(viewport, colorScheme, link) {
  const context = await browser.newContext({ viewport, colorScheme });
  const page = await context.newPage();
  const errors = collectErrors(page);
  page.setDefaultTimeout(10000);
  await page.clock.setFixedTime(new Date("2026-11-30T17:00:00Z"));
  await page.goto(base);
  await page.evaluate(() =>
    localStorage.setItem("dailyo:feed:lineup", '["groups"]'),
  );
  const saved = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("dailyo:feed:lineup")));
  const editor = page.getByRole("dialog", { name: "Your games" });
  const edit = () =>
    page
      .getByRole("button", { name: "Edit games", exact: true })
      .press("Enter");
  const goShared = () => page.goto(base + "/" + new URL(link).hash);
  await goShared();
  await page
    .frameLocator('iframe[title="hive"]')
    .locator(".hive-cell")
    .first()
    .waitFor();
  assert.equal(await page.locator("#feed-progress").innerText(), "1 of 5");
  assert.deepEqual(
    await saved(),
    ["groups"],
    "Viewing a shared link preserves personal games",
  );
  await edit();
  assert.deepEqual(
    await editor.locator(".lineup-name").allTextContents(),
    sharedNames,
  );
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Skip game", exact: true })
    .press("Enter");
  await page
    .frameLocator('iframe[title="shaperot"]')
    .locator("#round-title")
    .waitFor();
  await page.reload();
  await page
    .frameLocator('iframe[title="shaperot"]')
    .locator("#round-title")
    .waitFor();
  assert.equal(await page.locator("#feed-progress").innerText(), "2 of 5");
  // Fragment navigation must work without a full page navigation; back restores it.
  await page.evaluate(() => {
    location.hash = "A";
  });
  await page
    .frameLocator('iframe[title="wordguess"]')
    .locator(".wordguess-key")
    .first()
    .waitFor();
  assert.equal(await page.locator("#feed-progress").innerText(), "1 of 1");
  await page.goBack();
  await page
    .frameLocator('iframe[title="shaperot"]')
    .locator("#round-title")
    .waitFor();
  await page.evaluate(() => {
    location.hash = "AA";
  });
  await page
    .getByRole("alert")
    .filter({ hasText: "This game link isn’t valid." })
    .waitFor();
  await page
    .frameLocator('iframe[title="groups"]')
    .locator(".puzzle-grid")
    .waitFor();
  assert.deepEqual(await saved(), ["groups"]);
  const invalidReport = await checkPage(page, policy);
  assert.deepEqual(invalidReport.findings, []);
  await page.screenshot({
    path: `${out}/${viewport.width}-${colorScheme}-invalid-link.png`,
  });
  await page.evaluate(() => {
    location.hash = "";
  });
  await page.getByRole("alert").waitFor({ state: "hidden" });
  await goShared();
  await page
    .frameLocator('iframe[title="shaperot"]')
    .locator("#round-title")
    .waitFor();
  await edit();
  // Save explicitly adopts an unchanged shared draft.
  await editor
    .getByRole("button", { name: "Save", exact: true })
    .press("Enter");
  assert.deepEqual(await saved(), sharedIds);
  await edit();
  await editor
    .getByRole("button", { name: "Remove Chess", exact: true })
    .press("Enter");
  await editor
    .getByRole("button", { name: "Save", exact: true })
    .press("Enter");
  const edited = sharedIds.slice(0, -1);
  assert.equal(new URL(page.url()).hash, new URL(lineupLink(edited)).hash);
  await page.reload();
  await page
    .frameLocator('iframe[title="shaperot"]')
    .locator("#round-title")
    .waitFor();
  assert.equal(await page.locator("#feed-progress").innerText(), "2 of 4");
  await edit();
  assert.deepEqual(
    await editor.locator(".lineup-name").allTextContents(),
    sharedNames.slice(0, -1),
  );
  await page.keyboard.press("Escape");
  assert.deepEqual(errors, []);
  await context.close();
  return { link, invalidReport, saved: edited, errors };
}
try {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 1000 },
  ].filter((v) => ciWidths([390, 1440]).includes(v.width)))
    for (const colorScheme of ["light", "dark"]) {
      const defaults = await verifyDefault(viewport, colorScheme);
      const context = await browser.newContext({
        viewport,
        colorScheme,
        hasTouch: viewport.width === 390,
      });
      const page = await context.newPage();
      await context.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", {
          value: {
            writeText: async (text) => {
              window.sharedResult = text;
            },
          },
        });
      });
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
      assert.equal(await page.locator("#feed-progress").innerText(), "1 of 4");
      await page
        .getByRole("button", { name: "Edit games", exact: true })
        .press("Enter");
      const editor = page.getByRole("dialog", { name: "Your games" });
      assert.deepEqual(await editor.locator(".lineup-name").allTextContents(), [
        "Word guess",
        "Groups",
        "Letter hive",
        "Oddfish",
      ]);
      // Removing the penultimate game must retain focus inside the modal.
      for (const name of ["Word guess", "Groups", "Oddfish"])
        await editor
          .getByRole("button", { name: `Remove ${name}`, exact: true })
          .press("Enter");
      assert.equal(
        await editor
          .getByRole("button", { name: "Remove Letter hive" })
          .isDisabled(),
        true,
      );
      assert.equal(
        await editor
          .getByRole("button", { name: "Save", exact: true })
          .evaluate((n) => n === document.activeElement),
        true,
      );
      const minimumReport = await checkPage(page, policy);
      assert.deepEqual(minimumReport.findings, []);
      await page.screenshot({
        path: `${out}/${viewport.width}-${colorScheme}-minimum.png`,
      });
      await page.keyboard.press("Shift+Tab");
      assert.equal(
        await editor.evaluate((n) => n.contains(document.activeElement)),
        true,
      );
      await editor
        .getByRole("button", { name: "Save", exact: true })
        .press("Enter");
      await page
        .frameLocator('iframe[title="hive"]')
        .locator(".hive-cell")
        .first()
        .waitFor();
      await page.reload();
      await page
        .frameLocator('iframe[title="hive"]')
        .locator(".hive-cell")
        .first()
        .waitFor();
      assert.deepEqual(
        await page.evaluate(() =>
          JSON.parse(localStorage.getItem("dailyo:feed:lineup")),
        ),
        ["hive"],
      );
      await page
        .getByRole("button", { name: "Edit games", exact: true })
        .press("Enter");
      for (const name of ["Word guess", "Groups"])
        await editor
          .getByRole("button", { name: `Add ${name}`, exact: true })
          .press("Enter");
      await editor
        .getByRole("button", { name: "Move Letter hive down", exact: true })
        .press("Enter");
      await editor
        .getByRole("button", { name: "Move Letter hive down", exact: true })
        .press("Enter");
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
      const copyLink = editor.getByRole("button", {
        name: "Copy link",
        exact: true,
      });
      await copyLink[viewport.width === 390 ? "tap" : "click"]();
      await editor.getByRole("status").filter({ hasText: "Copied" }).waitFor();
      const link = await page.evaluate(() => window.sharedResult);
      assert.equal(link, lineupLink(sharedIds));
      assert.deepEqual(
        await page.evaluate(() =>
          JSON.parse(localStorage.getItem("dailyo:feed:lineup")),
        ),
        ["hive"],
        "Copying a draft does not save it",
      );
      const copiedReport = await checkPage(page, policy);
      assert.deepEqual(copiedReport.findings, []);
      await page.screenshot({
        path: `${out}/${viewport.width}-${colorScheme}-link-copied.png`,
      });
      const recipient = await verifyRecipient(viewport, colorScheme, link);
      // A denied clipboard offers a selected, read-only link without losing the draft.
      await page.evaluate(() => {
        navigator.clipboard.writeText = async () => {
          throw new Error("denied");
        };
      });
      await copyLink.press("Enter");
      const fallback = editor.getByRole("textbox", {
        name: "Game link to copy",
      });
      await fallback.waitFor();
      assert.equal(await fallback.inputValue(), link);
      assert.equal(
        await fallback.evaluate(
          (n) =>
            n.readOnly &&
            n === document.activeElement &&
            n.selectionStart === 0 &&
            n.selectionEnd === n.value.length,
        ),
        true,
      );
      const fallbackReport = await checkPage(page, policy);
      assert.deepEqual(fallbackReport.findings, []);
      await page.screenshot({
        path: `${out}/${viewport.width}-${colorScheme}-link-fallback.png`,
      });
      // A stale clipboard failure after an edit must not restore feedback or steal focus.
      await page.evaluate(() => {
        navigator.clipboard.writeText = () =>
          new Promise((_, reject) => {
            window.rejectCopy = reject;
          });
      });
      await copyLink.press("Enter");
      assert.equal(await copyLink.isDisabled(), true);
      await editor
        .getByRole("button", { name: "Move Letter hive down", exact: true })
        .press("Enter");
      await page.evaluate(() => window.rejectCopy(new Error("late denial")));
      assert.equal(await fallback.isVisible(), false);
      assert.equal(await editor.getByRole("status").innerText(), "");
      assert.equal(
        await editor
          .getByRole("button", { name: "Move Letter hive down", exact: true })
          .evaluate((n) => n === document.activeElement),
        true,
      );
      await editor
        .getByRole("button", { name: "Move Letter hive up", exact: true })
        .press("Enter");
      await copyLink.press("Enter");
      await page.keyboard.press("Escape");
      await page.evaluate(() => window.rejectCopy(new Error("closed dialog")));
      await page
        .getByRole("button", { name: "Edit games", exact: true })
        .press("Enter");
      // Cancel restored the prior saved one-game lineup; reconstruct the shared draft.
      await editor
        .getByRole("button", { name: "Close", exact: true })
        .press("Enter");
      await page.goto(base + "/" + new URL(link).hash);
      await page
        .frameLocator('iframe[title="hive"]')
        .locator(".hive-cell")
        .first()
        .waitFor();
      await page
        .getByRole("button", { name: "Edit games", exact: true })
        .press("Enter");
      await page.evaluate(() => {
        navigator.clipboard.writeText = async (text) => {
          window.sharedResult = text;
        };
      });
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

      // A Practice win must leave the revealed Daily result intact, including
      // the copied recap and the result restored after reloading the feed.
      await page.evaluate(() => localStorage.clear());
      await page.goto("about:blank");
      await page.goto(base + "/daily/");
      const wordguess = page.frameLocator('iframe[title="wordguess"]');
      await wordguess.locator(".wordguess-key").first().waitFor();
      await wordguess.locator(".puzzle-assistance summary").press("Enter");
      await wordguess
        .getByRole("button", { name: "Show answer", exact: true })
        .press("Enter");
      await page
        .getByRole("button", { name: "Next game", exact: true })
        .waitFor();
      const dailyKey = "dailyo:wordguess:v1:daily:2026-11-30";
      const dailySave = await page.evaluate(
        (key) => localStorage.getItem(key),
        dailyKey,
      );
      assert.equal(JSON.parse(dailySave).state.phase, "revealed");
      assert.equal(
        await wordguess
          .getByRole("button", { name: "Play practice", exact: true })
          .getAttribute("class"),
        "secondary",
      );
      await page.screenshot({
        path: `${out}/${viewport.width}-${colorScheme}-practice-entry.png`,
      });
      await wordguess
        .getByRole("button", { name: "Play practice", exact: true })
        [viewport.width === 390 ? "tap" : "click"]();
      await page.waitForURL(
        (url) =>
          url.pathname === "/wordguess/" &&
          url.searchParams.get("practice") === "1",
      );
      await page.locator(".wordguess-key").first().waitFor();
      assert.equal(await page.locator("iframe").count(), 0);
      assert.equal(
        await page.locator("#practice").getAttribute("aria-pressed"),
        "true",
      );
      const practiceSave = await page.evaluate(() =>
        JSON.parse(localStorage.getItem("dailyo:wordguess:v1:practice")),
      );
      const practiceAnswer = makeBoard("wordguess", practiceSave.seed).answer;
      for (const key of [...practiceAnswer, "Enter"])
        await page
          .locator(`[data-key="${key}"]`)
          [viewport.width === 390 ? "tap" : "click"]();
      await page
        .locator("#puzzle-title")
        .filter({ hasText: "Solved" })
        .waitFor();
      assert.equal(
        await page.evaluate((key) => localStorage.getItem(key), dailyKey),
        dailySave,
      );
      await page.goto(base + "/daily/");
      await page
        .frameLocator('iframe[title="groups"]')
        .locator(".puzzle-grid")
        .waitFor();
      await page
        .getByRole("button", { name: "Skip game", exact: true })
        .press("Enter");
      await page
        .frameLocator('iframe[title="hive"]')
        .locator(".hive-cell")
        .first()
        .waitFor();
      await page
        .getByRole("button", { name: "Skip game", exact: true })
        .press("Enter");
      await page
        .frameLocator('iframe[title="rare"]')
        .getByRole("button", { name: "Start dive", exact: true })
        .waitFor();
      await page
        .getByRole("button", { name: "Skip game", exact: true })
        .press("Enter");
      await page.locator("#feed-recap").waitFor();
      const result = page
        .locator("#feed-results li")
        .filter({ hasText: "Word guess" });
      assert.equal(
        await result.locator("span").last().innerText(),
        "Answer revealed",
      );
      assert.equal(
        await page
          .getByRole("button", { name: "Edit games", exact: true })
          .count(),
        1,
      );
      assert.equal(
        await page
          .getByRole("button", { name: "Undo skip", exact: true })
          .isVisible(),
        true,
      );
      const recapReport = await checkPage(page, policy);
      assert.deepEqual(recapReport.findings, []);
      await page.screenshot({
        path: `${out}/${viewport.width}-${colorScheme}-recap.png`,
      });
      await page.locator("#feed-copy").press("Enter");
      await page
        .locator("#feed-copy-status")
        .filter({ hasText: "Copied" })
        .waitFor();
      assert.match(
        await page.evaluate(() => window.sharedResult),
        /🟥 Word guess · Answer revealed/,
      );
      await page
        .getByRole("button", { name: "Edit games", exact: true })
        .press("Enter");
      await editor.waitFor();
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: "Undo skip", exact: true })
        .press("Enter");
      await page
        .frameLocator('iframe[title="rare"]')
        .getByRole("button", { name: "Start dive", exact: true })
        .waitFor();
      await page
        .getByRole("button", { name: "Skip game", exact: true })
        .press("Enter");
      await page.locator("#feed-recap").waitFor();
      await page.reload();
      await page.locator("#feed-recap").waitFor();
      assert.equal(
        await result.locator("span").last().innerText(),
        "Answer revealed",
      );
      assert.deepEqual(errors, []);
      receipts.push({
        viewport,
        colorScheme,
        chosen,
        defaults,
        progress: "3 of 5",
        errors,
        reports: [minimumReport, editorReport, resumed, recapReport],
        sharing: { copiedReport, fallbackReport, recipient },
        practiceAnswer,
        dailyResult: "Answer revealed before and after Practice and reload",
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
