import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { checkPage } from "lintapple";
import { useLineup, base } from "./browser-helpers.mjs";
import { ciWidths, ciGames } from "./ci-parts.mjs";
const engine = process.argv.includes("--webkit") ? webkit : chromium;
const b = await engine.launch();
const policy = JSON.parse(await fs.readFile("ui-policy.json", "utf8"));
const reports = [];
await fs.mkdir("test-results/photo-layout", { recursive: true });
try {
  for (const width of ciWidths([390, 1440])) {
    const p = await b.newPage({ viewport: { width, height: 844 } });
    for (const game of ciGames([
      "skyrot",
      "skylinerot",
      "zoomrot",
      "pricerot",
    ])) {
      await p.goto(`${base}/rush/${game}/`);
      const f = p.frameLocator(`iframe[title="${game}"]`);
      const photo = f.locator(".visual-viewport");
      await photo.waitFor();
      await f
        .locator("body")
        .evaluate(() =>
          Promise.all(
            [...document.images].map((i) => i.decode().catch(() => null)),
          ),
        );
      const box = await photo.evaluate((n) => ({
        width: n.clientWidth,
        height: n.clientHeight,
        available: n.parentElement.clientWidth,
      }));
      assert.ok(
        box.height >= (game === "pricerot" ? 144 : width === 390 ? 140 : 300),
        `${game}: photo retains useful height`,
      );
      assert.ok(
        box.width >= box.available - 2,
        `${game}: photo fills its board`,
      );
      if (game === "pricerot") {
        const product = await f.locator(".price-description").boundingBox();
        const packagePhoto = await photo.boundingBox();
        const submit = await f.locator(".price-submit").boundingBox();
        assert.ok(
          product.x + product.width <= packagePhoto.x,
          "Product and photo form one row",
        );
        assert.ok(
          submit.y + submit.height <= 844,
          "The compact photo leaves Lock in visible",
        );
      }
      await p.screenshot({
        path: `test-results/photo-layout/${engine.name()}-${width}-${game}.png`,
      });
    }
    await p.close();
  }
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ].filter(({ width }) => ciWidths([390, 1440]).includes(width))) {
    for (const colorScheme of ["light", "dark"]) {
      for (const game of ciGames([
        "zoomrot",
        "skyrot",
        "skylinerot",
        "pricerot",
      ]).filter((game) => game !== "pricerot")) {
        const p = await b.newPage({
          viewport,
          colorScheme,
          reducedMotion: "reduce",
        });
        await useLineup(p);
        await p.clock.setFixedTime(new Date("2026-11-29T17:00:00Z"));
        await p.goto(`${base}/${game}/`);
        await p.locator(".visual-choice").first().waitFor();
        await p.evaluate(() => document.fonts.ready);
        const name = `${engine.name()}-${viewport.width}-${colorScheme}-${game}`;
        await p.screenshot({ path: `test-results/photo-layout/${name}.png` });
        const photo = await p.locator(".visual-viewport").boundingBox();
        const choices = await p.locator(".visual-choices").boundingBox();
        assert.ok(
          choices.y + choices.height <= viewport.height,
          `Every photo answer fits the opening viewport: ${JSON.stringify({ viewport, choices })}`,
        );
        if (game !== "skylinerot") {
          const hint = await p.locator(".visual-hint").boundingBox();
          assert.ok(
            hint.y + hint.height <= viewport.height,
            "The hint stays visible",
          );
        }
        assert.ok(Math.abs(photo.width - choices.width) <= 2);
        assert.ok(
          Math.abs(
            photo.width / photo.height -
              (game === "zoomrot" && viewport.width < 700 ? 4 / 3 : 16 / 10),
          ) < 0.01,
          "The clue fills the column without changing its crop proportions",
        );
        await p
          .getByRole("button", { name: "Show answer", exact: true })
          .press("Enter");
        await p.locator(".photo-answer-tag").waitFor();
        await p.locator(".visual-next").waitFor();
        await p.evaluate(() => scrollTo(0, 0));
        await p.screenshot({
          path: `test-results/photo-layout/${name}-result.png`,
        });
        const next = await p.locator(".visual-next").boundingBox();
        assert.ok(
          next.y + next.height <= viewport.height,
          "Next stays visible after the reveal",
        );
        await p
          .getByRole("button", { name: "Next", exact: true })
          .press("Enter");
        await p.locator(".visual-choice:not(:disabled)").first().waitFor();
        await p.route("**/games/media/**", (route) => route.abort());
        await p.reload();
        const reload = p.getByRole("button", {
          name: "Reload puzzle",
          exact: true,
        });
        await reload.waitFor();
        await p.screenshot({
          path: `test-results/photo-layout/${name}-error.png`,
        });
        if (engine === chromium) {
          const report = await checkPage(p, policy);
          reports.push({
            viewport,
            colorScheme,
            state: "image-error",
            ...report,
          });
          assert.deepEqual(
            report.findings.filter(
              (finding) => finding.status !== "unresolved",
            ),
            [],
            "Image recovery remains readable in the real dark UI",
          );
        }
        await p.unroute("**/games/media/**");
        await reload.press("Enter");
        await p.locator(".visual-choice:not(:disabled)").first().waitFor();
        if (game === "skyrot" || game === "skylinerot") {
          await p
            .getByRole("button", { name: "Practice", exact: true })
            .click();
          for (const difficulty of ["easy", "standard", "hard"]) {
            await p
              .getByRole("combobox", { name: "Difficulty" })
              .selectOption(difficulty);
            const practicePhoto = await p
              .locator(".visual-viewport")
              .boundingBox();
            assert.ok(
              Math.abs(practicePhoto.width / practicePhoto.height - 16 / 10) <
                0.01,
              "City-photo Practice retains the desktop clue proportions at every difficulty",
            );
            if (viewport.width === 390)
              assert.ok(
                practicePhoto.height > 200,
                "Phone Practice must not compress the photo to a strip",
              );
            await p.screenshot({
              path: `test-results/photo-layout/${name}-practice-${difficulty}.png`,
            });
          }
          await p.getByRole("button", { name: "Daily", exact: true }).click();
        }
        await p.evaluate((game) => {
          const games = [
            "train",
            "flags",
            "languages",
            "vocabulary",
            "maprot",
            "yearrot",
            "borderrot",
            "ladderrot",
            "cluerot",
            "skyrot",
            "pricerot",
            "skylinerot",
            "zoomrot",
          ];
          localStorage.setItem(
            "dailyo:daily-feed:skipped:2026-11-29",
            JSON.stringify(games.slice(0, games.indexOf(game))),
          );
        }, game);
        await p.goto(`${base}/daily/`);
        const daily = p.frameLocator(`iframe[title="${game}"]`);
        await daily.locator(".visual-choice:not(:disabled)").first().waitFor();
        await p.waitForFunction((game) => {
          const frame = document.querySelector(`iframe[title="${game}"]`);
          return (
            frame?.hasAttribute("data-content-sized") &&
            frame.contentDocument.documentElement.scrollHeight <=
              frame.clientHeight + 2
          );
        }, game);
        const dailyChoices = await daily
          .locator(".visual-choices")
          .boundingBox();
        assert.ok(
          dailyChoices.y + dailyChoices.height <= viewport.height,
          "Daily keeps all photo answers in the opening viewport",
        );
        const dailyPhoto = await daily
          .locator(".visual-viewport")
          .boundingBox();
        assert.ok(
          Math.abs(
            dailyPhoto.width / dailyPhoto.height -
              (game === "zoomrot" && viewport.width < 700 ? 4 / 3 : 16 / 10),
          ) < 0.01,
          "Daily uses the same proportional clue as the standalone game",
        );
        await p.screenshot({
          path: `test-results/photo-layout/${name}-daily.png`,
        });
        if (engine === chromium) {
          const frame = await p
            .locator(`iframe[title="${game}"]`)
            .elementHandle();
          const report = await checkPage(await frame.contentFrame(), policy);
          reports.push({
            viewport,
            colorScheme,
            state: `daily-${game}`,
            ...report,
          });
          assert.deepEqual(
            report.findings.filter(
              (finding) => finding.status !== "unresolved",
            ),
            [],
          );
        }
        await daily
          .getByRole("button", { name: "Show answer", exact: true })
          .press("Enter");
        await daily.locator(".visual-next").waitFor();
        const dailyNext = await daily.locator(".visual-next").boundingBox();
        assert.ok(
          dailyNext.y + dailyNext.height <= viewport.height,
          "Daily Next stays visible",
        );
        await daily
          .getByRole("button", { name: "Next", exact: true })
          .press("Enter");
        await daily.locator(".visual-choice:not(:disabled)").first().waitFor();
        await p.close();
      }
    }
  }
} finally {
  await fs.writeFile(
    `test-results/photo-layout/ui-${engine.name()}${process.argv
      .slice(2)
      .map((a) => a.replace(/[^a-zA-Z0-9_.-]/g, "-"))
      .join("")}.json`,
    JSON.stringify(reports, null, 2),
  );
  await b.close();
}
console.log(
  "Rush photos fill their boards; Close-up, From above and Skylines keep answers and Next visible, preserve clue proportions, and recover from readable photo errors under both system themes.",
);
