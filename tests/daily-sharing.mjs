// Copy the exact feed, with honest outcomes and active play time that survives
// reloads, pauses offscreen and stops at completion. No puzzle answers are shared.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { checkPage } from "lintapple";
import { base, collectErrors, useLineup } from "./browser-helpers.mjs";
import { ciWidths } from "./ci-parts.mjs";
import { makeBoard } from "../dist/games/board-factory.js";

const out = "test-results/daily-sharing";
await fs.mkdir(out, { recursive: true });
const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
const day = "2026-12-01";
const browser = await chromium.launch();
const receipts = [];
try {
  for (const width of ciWidths([390, 1440]))
    for (const colorScheme of ["light", "dark"]) {
      const context = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 1000 },
        colorScheme,
        hasTouch: width === 390,
      });
      const page = await context.newPage();
      await useLineup(page, ["wordguess", "groups", "hive"]);
      page.setDefaultTimeout(10000);
      await page.clock.install({ time: new Date(`${day}T17:00:00Z`) });
      await context.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: {
            writeText: async (text) => {
              window.sharedResult = text;
            },
          },
        });
      });
      // Four days in a row before today: finishing a game today makes five.
      await context.addInitScript(() => {
        if (
          location.pathname === "/" &&
          !localStorage.getItem("dailyo:streak:v1")
        )
          localStorage.setItem(
            "dailyo:streak:v1",
            JSON.stringify({ day: "2026-11-30", count: 4 }),
          );
      });
      const errors = collectErrors(page);
      const reports = [];
      const act = (locator) => locator[width === 390 ? "tap" : "click"]();
      const frame = (name) => page.frameLocator(`iframe[title="${name}"]`);
      const inspect = async (name) => {
        reports.push({ name, ...(await checkPage(page, policy)) });
        assert.deepEqual(reports.at(-1).findings, []);
        await page.screenshot({
          path: `${out}/${width}-${colorScheme}-${name}.png`,
        });
      };
      const next = () =>
        act(page.getByRole("button", { name: "Next game", exact: true }));
      const copy = async () => {
        await act(page.locator("#feed-copy"));
        await page
          .locator("#feed-copy-status")
          .filter({ hasText: "Copied" })
          .waitFor();
        return page.evaluate(() => window.sharedResult);
      };
      await page.goto(`${base}/`);
      await frame("wordguess").locator(".wordguess-key").first().waitFor();
      // A preloaded Groups board must not count time before it is shown.
      await page.clock.runFor(5000);
      await act(frame("wordguess").locator(".puzzle-assistance summary"));
      await act(
        frame("wordguess").getByRole("button", {
          name: "Show answer",
          exact: true,
        }),
      );
      await next();
      await frame("groups").locator(".puzzle-grid").waitFor();
      const groupsKey = `dailyo:groups:v1:daily:${day}`;
      await page.clock.runFor(6500);
      await page.reload();
      await frame("groups").locator(".puzzle-grid").waitFor();
      const elapsed = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)).state.elapsed,
        groupsKey,
      );
      assert.ok(
        elapsed >= 6500 && elapsed < 8000,
        `Groups counted only its visible time: ${elapsed}`,
      );
      // Visibility is emulated at the browser boundary so this is deterministic
      // in headless Chromium, where switching tabs does not hide the old page.
      const child = page.frames().find((f) => f.url().includes("/groups/"));
      await child.evaluate(() => {
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          value: "hidden",
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await page.clock.runFor(60000);
      const paused = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)).state.elapsed,
        groupsKey,
      );
      assert.ok(paused - elapsed < 1000);
      await child.evaluate(() => {
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          value: "visible",
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await page.clock.runFor(3500);
      const groups = makeBoard("groups", day);
      // One incorrect guess, followed by all four correct groups.
      for (const group of groups.groups)
        await act(
          frame("groups").locator(
            `[data-cell="${groups.items.indexOf(group.words[0])}"]`,
          ),
        );
      await act(
        frame("groups").getByRole("button", {
          name: "Submit group",
          exact: true,
        }),
      );
      await act(
        frame("groups").getByRole("button", {
          name: "Deselect all",
          exact: true,
        }),
      );
      for (const group of groups.groups) {
        for (const word of group.words)
          await act(
            frame("groups").locator(
              `[data-cell="${groups.items.indexOf(word)}"]`,
            ),
          );
        await act(
          frame("groups").getByRole("button", {
            name: "Submit group",
            exact: true,
          }),
        );
      }
      await frame("groups")
        .locator("#puzzle-title")
        .filter({ hasText: "Solved" })
        .waitFor();
      const finished = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)).state.elapsed,
        groupsKey,
      );
      assert.ok(
        finished >= 10000 && finished < 13000,
        `hidden time excluded: ${finished}`,
      );
      await page.clock.runFor(20000);
      assert.equal(
        await page.evaluate(
          (key) => JSON.parse(localStorage.getItem(key)).state.elapsed,
          groupsKey,
        ),
        finished,
      );
      await next();
      await frame("hive").locator(".hive-cell").first().waitFor();
      await act(frame("hive").getByText("Finish puzzle", { exact: true }));
      await act(
        frame("hive").getByRole("button", {
          name: "Show missed words",
          exact: true,
        }),
      );
      await act(page.getByRole("button", { name: "See recap", exact: true }));
      await page.locator("#feed-recap").waitFor();
      const text = await copy();
      assert.match(
        text,
        /^https:\/\/trainrot\.vercel\.app\/#\S+\nDec 1, 2026\n5-day streak\n\n🟥 Word guess · Answer revealed\n🟩 Groups · Solved in 0:\d\d · 1 mistake\n🟥 Letter hive · 0 points$/,
      );
      assert.ok(!text.includes(makeBoard("wordguess", day).answer));
      assert.equal(
        await page.locator("#feed-streak").innerText(),
        "5-day streak",
      );
      assert.equal(
        await page.locator('#feed-results li[data-state="failed"]').count(),
        2,
      );
      await inspect("recap");
      await page.reload();
      await page.locator("#feed-recap").waitFor();
      assert.equal(
        await copy(),
        text,
        "reload preserves results and frozen solve time",
      );
      await page.evaluate(() =>
        Object.defineProperty(navigator, "clipboard", { value: undefined }),
      );
      await act(page.locator("#feed-copy"));
      const fallback = page.locator("#feed-copy-text");
      assert.equal(await fallback.inputValue(), text);
      assert.ok(
        await fallback.evaluate(
          (n) =>
            n === document.activeElement && n.selectionEnd === n.value.length,
        ),
      );
      await inspect("fallback");
      const legacyGroups = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)),
        groupsKey,
      );

      // A different queue, a timed Word guess win, some Hive points and a skip.
      await page.evaluate(() => {
        localStorage.clear();
        localStorage.setItem(
          "dailyo:feed:lineup",
          JSON.stringify(["wordguess", "hive", "groups"]),
        );
      });
      await page.goto(`${base}/`);
      await frame("wordguess").locator(".wordguess-key").first().waitFor();
      await page.clock.runFor(9000);
      await page.reload();
      await frame("wordguess").locator(".wordguess-key").first().waitFor();
      await page.clock.runFor(3000);
      for (const letter of [...makeBoard("wordguess", day).answer, "Enter"])
        await act(frame("wordguess").locator(`[data-key="${letter}"]`));
      await next();
      await frame("hive").locator(".hive-cell").first().waitFor();
      const hiveWord = makeBoard("hive", day).answers.find(
        (w) => w.length === 4,
      );
      for (const letter of [...hiveWord, "Enter"])
        await act(frame("hive").locator(`[data-key="${letter}"]`));
      await act(frame("hive").getByText("Finish puzzle", { exact: true }));
      await act(
        frame("hive").getByRole("button", {
          name: "Show missed words",
          exact: true,
        }),
      );
      await next();
      await frame("groups").locator(".puzzle-grid").waitFor();
      await page.clock.runFor(2500);
      await act(page.getByRole("button", { name: "Skip game", exact: true }));
      await page.locator("#feed-recap").waitFor();
      const second = await copy();
      assert.match(
        second,
        /🟩 Word guess · 1\/6 · 0:1\d\n🟧 Letter hive · 1 point\n⬜ Groups · Skipped$/,
      );
      assert.notEqual(
        second.split("\n")[0],
        text.split("\n")[0],
        "the header identifies this queue",
      );
      await inspect("solved-partial-skipped");
      // Undoing a skip resumes the clock without counting time on the recap.
      await page.clock.runFor(60000);
      await act(page.getByRole("button", { name: "Undo skip", exact: true }));
      await frame("groups").locator(".puzzle-grid").waitFor();
      const resumed = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)).state.elapsed,
        groupsKey,
      );
      assert.ok(
        resumed >= 2500 && resumed < 4000,
        `skip retained active time: ${resumed}`,
      );

      // Existing finishes retain their outcome, but never acquire a fake time.
      await page.goto("about:blank");
      const seedPage = await context.newPage();
      await seedPage.goto(`${base}/`);
      await seedPage.evaluate(
        ({ groupsKey, legacyGroups }) => {
          localStorage.clear();
          localStorage.setItem(
            "dailyo:feed:lineup",
            JSON.stringify(["groups"]),
          );
          delete legacyGroups.timing;
          legacyGroups.state.elapsed = 0;
          localStorage.setItem(groupsKey, JSON.stringify(legacyGroups));
        },
        { groupsKey, legacyGroups },
      );
      await seedPage.close();
      await page.goto(`${base}/`);
      await page.locator("#feed-recap").waitFor();
      const legacy = await copy();
      assert.match(legacy, /🟩 Groups · Solved · 1 mistake$/);
      assert.ok(!legacy.includes("0:00"));

      // Games scored in points: none earned is red, all earned is green.
      await page.evaluate(() => {
        localStorage.clear();
        localStorage.setItem(
          "dailyo:feed:lineup",
          JSON.stringify(["pricerot", "skylinerot", "zoomrot"]),
        );
      });
      await page.goto(`${base}/`);
      const prices = frame("pricerot");
      for (let question = 1; question <= 5; question++) {
        await act(
          prices.getByRole("button", { name: "Show answer", exact: true }),
        );
        await act(
          prices.getByRole("button", {
            name: question === 5 ? "See results" : "Next",
            exact: true,
          }),
        );
      }
      await next();
      for (const [game, result] of [
        ["skylinerot", "100 / 500 points"],
        ["zoomrot", "500 / 500 points"],
      ]) {
        await frame(game)
          .getByRole("button", { name: "Show answer", exact: true })
          .waitFor();
        await page
          .frames()
          .find((f) => f.url().includes(`/${game}/`))
          .evaluate(
            ({ day, result }) =>
              parent.postMessage(
                { type: "daily-game", date: day, phase: "complete", result },
                location.origin,
              ),
            { day, result },
          );
        await act(
          page.getByRole("button", {
            name: game === "zoomrot" ? "See recap" : "Next game",
            exact: true,
          }),
        );
      }
      await page.locator("#feed-recap").waitFor();
      assert.match(
        await copy(),
        /🟥 Prices · 0 \/ 500 points\n🟧 Skylines · 100 \/ 500 points\n🟩 Close-up · 500 \/ 500 points$/,
      );
      assert.deepEqual(
        await page
          .locator("#feed-results li")
          .evaluateAll((rows) => rows.map((row) => row.dataset.state)),
        ["failed", "partial", "played"],
      );
      await inspect("points");
      receipts.push({
        width,
        colorScheme,
        text,
        second,
        legacy,
        resumed,
        elapsed,
        paused,
        finished,
        reports,
        errors,
      });
      assert.deepEqual(errors, []);
      await context.close();
    }
} finally {
  await browser.close();
  await fs.writeFile(`${out}/receipts.json`, JSON.stringify(receipts, null, 2));
}
console.log(
  "Daily sharing: exact feed link, outcomes, timed Groups, visibility, reload, completion and clipboard fallback passed.",
);
