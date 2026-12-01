import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

// Failures: an omitted command, duplicate execution, ignored arguments, or a hidden child failure.
test("browser shards cover every package command once and preserve child failures", async () => {
  const root = await mkdtemp(join(tmpdir(), "dailyo-ci-"));
  try {
    await mkdir(join(root, "scripts"));
    await mkdir(join(root, "tests"));
    await cp(
      resolve("scripts/ci-browser.mjs"),
      join(root, "scripts/ci-browser.mjs"),
    );
    await cp(resolve("tests/ci-parts.mjs"), join(root, "tests/ci-parts.mjs"));
    await writeFile(
      join(root, "ui-policy.json"),
      JSON.stringify({
        viewports: [
          { width: 390, height: 844 },
          { width: 1440, height: 1000 },
        ],
      }),
    );
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({
        type: "module",
        scripts: {
          "test:e2e":
            "node tests/a.mjs && node tests/b.mjs extra && node tests/c.mjs && node tests/puzzle-pools-browser.mjs && node tests/photo-map-motion.mjs && node tests/second-playtest.mjs && node tests/rare-game.mjs && node tests/board-directory.mjs && node tests/board-failures.mjs && node tests/retired-games.mjs && node tests/app-layout.mjs && node tests/gesture-inputs.mjs && node tests/rot-games.mjs && node tests/rare-bank-browser.mjs && node tests/cities-atlas.mjs && node tests/rush.mjs && node tests/content-expansion.mjs && node tests/rare-calendar-browser.mjs && node tests/world-games.mjs && node tests/dark-theme.mjs && node tests/photo-layout.mjs && node tests/mobile-opening.mjs && node tests/extra-games.mjs && node tests/world-map-context.mjs",
          "test:e2e:world": "node tests/d.mjs",
        },
      }),
    );
    await writeFile(
      join(root, "scripts/world-cities.json"),
      JSON.stringify(["one", "two", "three", "four"].map((slug) => ({ slug }))),
    );
    await writeFile(
      join(root, "scripts/browser-timings.json"),
      JSON.stringify({
        durationsMs: {
          "node tests/a.mjs": 100,
          "node tests/b.mjs extra": 60,
          "node tests/c.mjs": 40,
          "node tests/d.mjs": 20,
          "node tests/puzzle-pools-browser.mjs": 12,
          "node tests/photo-map-motion.mjs": 12,
          "node tests/second-playtest.mjs": 12,
          "node tests/rare-game.mjs": 12,
          "node tests/board-directory.mjs": 12,
          "node tests/board-failures.mjs": 12,
          "node tests/retired-games.mjs": 12,
          "node tests/app-layout.mjs": 12,
          "node tests/gesture-inputs.mjs": 12,
          "node tests/rot-games.mjs": 12,
          "node tests/rare-bank-browser.mjs": 12,
          "node tests/cities-atlas.mjs": 12,
        },
      }),
    );
    for (const name of [
      "a",
      "b",
      "c",
      "d",
      "puzzle-pools-browser",
      "photo-map-motion",
      "second-playtest",
      "rare-game",
      "board-directory",
      "board-failures",
      "retired-games",
      "app-layout",
      "gesture-inputs",
      "rot-games",
      "rare-bank-browser",
      "cities-atlas",
      "rush",
      "content-expansion",
      "rare-calendar-browser",
      "world-games",
      "dark-theme",
      "photo-layout",
      "mobile-opening",
      "extra-games",
      "world-map-context",
    ])
      await writeFile(
        join(root, `tests/${name}.mjs`),
        `import {appendFileSync} from 'node:fs';appendFileSync('visited',JSON.stringify(['${name}',...process.argv.slice(2)])+'\\n');`,
      );
    await mkdir(join(root, "dist/daily"), { recursive: true });
    await writeFile(
      join(root, "dist/daily/rush-games.js"),
      'export const individualRushGames = [{label:"flags"},{label:"orderrot"}]; export const rushGames = individualRushGames;',
    );
    const planned: string[][] = [];
    for (let shard = 1; shard <= 3; shard++) {
      const result = spawnSync(
        process.execPath,
        ["scripts/ci-browser.mjs", `--shard=${shard}/3`, "--jobs=5", "--plan"],
        {
          cwd: root,
          encoding: "utf8",
          env: { ...process.env, CI_STAGE_DATA: "1" },
        },
      );
      assert.equal(result.status, 0, result.stderr);
      const plan = JSON.parse(result.stdout);
      assert.equal(plan.index, shard);
      assert.equal(plan.count, 3);
      for (const command of plan.commands as string[]) {
        const [program, file, ...args] = command.split(" ");
        assert.equal(program, "node");
        assert.match(file!, /^tests\/[\w-]+\.mjs$/);
        planned.push([file!.slice(6, -4), ...args]);
      }
    }
    await assert.rejects(
      readFile(join(root, "visited")),
      "Plan inspection must not dispatch children or prepare fixtures",
    );
    const visited = planned.sort();
    await writeFile(join(root, "visited"), "");
    assert.deepEqual(
      visited.filter(
        (row) =>
          ![
            "d",
            "puzzle-pools-browser",
            "photo-map-motion",
            "second-playtest",
            "rare-game",
            "board-directory",
            "board-failures",
            "retired-games",
            "app-layout",
            "gesture-inputs",
            "rot-games",
            "rare-bank-browser",
            "cities-atlas",
            "rush",
            "content-expansion",
            "rare-calendar-browser",
            "world-games",
            "dark-theme",
            "photo-layout",
            "mobile-opening",
            "extra-games",
            "world-map-context",
          ].includes(row[0]),
      ),
      [["a"], ["b", "extra"], ["c"]],
    );
    assert.deepEqual(
      visited
        .filter((row) => row[0] === "world-games")
        .map((row) => row.slice(1).join(" "))
        .sort(),
      [
        ...[390, 1440].flatMap((width) =>
          ["flags", "languages", "vocabulary", "capitalrot"].map(
            (game) => `--ci-width=${width} --ci-game=${game}`,
          ),
        ),
        ...["storage", "flags", "midnight", "images"].map(
          (name) => `--ci-shared --ci-case=${name}`,
        ),
      ].sort(),
      "Every quiz viewport and independent shared case must run exactly once",
    );
    for (const [name, selectors] of [
      [
        "dark-theme",
        [390, 1440].flatMap((width) =>
          ["light", "dark"].map(
            (scheme) => `--ci-width=${width} --ci-color-scheme=${scheme}`,
          ),
        ),
      ],
      [
        "photo-layout",
        [390, 1440].flatMap((width) =>
          ["skyrot", "skylinerot", "zoomrot", "pricerot"].map(
            (game) => `--ci-width=${width} --ci-game=${game}`,
          ),
        ),
      ],
    ] as const)
      assert.deepEqual(
        visited
          .filter((row) => row[0] === name)
          .map((row) => row.slice(1).join(" "))
          .sort(),
        [...selectors].sort(),
        `${name} contexts must remain covered once`,
      );
    assert.deepEqual(
      visited
        .filter((row) => row[0] === "d")
        .flatMap((row) => row.slice(1))
        .sort(),
      ["four", "one", "three", "two"],
    );
    assert.deepEqual(
      visited
        .filter((row) => row[0] === "puzzle-pools-browser")
        .map((row) => row.slice(1).join(" "))
        .sort(),
      [390, 1440]
        .flatMap((width) =>
          ["skyrot", "skylinerot", "zoomrot"].flatMap((game) =>
            ["standard", "hard"].flatMap((difficulty) =>
              Array.from(
                { length: 8 },
                (_, part) =>
                  `--ci-width=${width} --ci-game=${game} --ci-difficulty=${difficulty} --ci-part=${part + 1}/8`,
              ),
            ),
          ),
        )
        .sort(),
      "Every photo game, viewport and difficulty must remain covered exactly once",
    );
    assert.deepEqual(
      visited
        .filter((r) => r[0] === "photo-map-motion")
        .map((r) => r.slice(1).join(" "))
        .sort(),
      [390, 1440]
        .flatMap((w) =>
          ["no-preference", "reduce"].flatMap((m) =>
            [
              "skyrot",
              "skylinerot",
              "zoomrot",
              "orderrot",
              "pricerot",
              "maprot",
            ].map(
              (game) => `--ci-width=${w} --ci-motion=${m} --ci-game=${game}`,
            ),
          ),
        )
        .sort(),
      "Every width and motion preference must run exactly once",
    );
    for (const name of ["extra-games", "world-map-context"]) {
      assert.deepEqual(
        visited
          .filter((r) => r[0] === name)
          .map((r) => r.slice(1).join(" "))
          .sort(),
        ["--ci-width=1440", "--ci-width=390"],
        `${name}: both complete viewport journeys run once`,
      );
    }
    assert.deepEqual(
      visited
        .filter((r) => r[0] === "mobile-opening")
        .map((r) => r.slice(1).join(" "))
        .sort(),
      [
        "--ci-viewport=390x568",
        "--ci-viewport=390x620",
        "--ci-viewport=320x568",
        "--ci-viewport=1440x900",
        "--ci-shared --ci-game=flags",
        "--ci-shared --ci-game=orderrot",
      ].sort(),
      "Every opening viewport and eligible Rush game runs once",
    );
    assert.deepEqual(
      visited
        .filter((r) => r[0] === "second-playtest")
        .map((r) => r.slice(1).join(" "))
        .sort(),
      [
        "--ci-viewport=390x844",
        "--ci-viewport=1440x1000",
        "--ci-viewport=390x600",
        "--ci-shared",
      ].sort(),
      "Every playtest viewport and shared recovery journey must run exactly once",
    );
    for (const name of ["board-directory", "rush"])
      assert.deepEqual(
        visited
          .filter((row) => row[0] === name)
          .map((row) => row.slice(1).join(" "))
          .sort(),
        ["--ci-width=1440", "--ci-width=390"],
        `${name} must run each viewport exactly once`,
      );
    for (const [name, expected] of [
      [
        "board-failures",
        [
          "--ci-width=390",
          "--ci-width=1440",
          ...[
            "crossword",
            "sudoku",
            "crowns",
            "path",
            "wordgrid",
            "groups",
          ].map((game) => `--ci-shared --ci-game=${game}`),
        ],
      ],
      ["rot-games", ["--ci-width=390", "--ci-width=1440", "--ci-shared"]],
      [
        "rare-game",
        [
          ...[390, 1440].flatMap((width) =>
            ["light", "dark"].map(
              (scheme) => `--ci-width=${width} --ci-color-scheme=${scheme}`,
            ),
          ),
          "--ci-shared",
        ],
      ],
      [
        "rare-bank-browser",
        [390, 1440].flatMap((width) =>
          [1, 2, 3, 4].map((part) => `--ci-width=${width} --ci-part=${part}/4`),
        ),
      ],
      [
        "content-expansion",
        [390, 1440].flatMap((width) =>
          ["light", "dark"].flatMap((scheme) =>
            ["photos", "boards", "knowledge"].map(
              (group) =>
                `--ci-width=${width} --ci-color-scheme=${scheme} --ci-group=${group}`,
            ),
          ),
        ),
      ],
      [
        "cities-atlas",
        [390, 1440].flatMap((width) =>
          ["light", "dark"].map(
            (scheme) => `--ci-width=${width} --ci-color-scheme=${scheme}`,
          ),
        ),
      ],
      [
        "rare-calendar-browser",
        [390, 1440].flatMap((width) => [
          ...Array.from(
            { length: 6 },
            (_, part) => `--ci-width=${width} --ci-calendar=${part}`,
          ),
          `--ci-width=${width} --ci-history`,
        ]),
      ],
      [
        "gesture-inputs",
        [390, 1440].flatMap((width) =>
          ["light", "dark"].map(
            (scheme) => `--ci-width=${width} --ci-color-scheme=${scheme}`,
          ),
        ),
      ],
      [
        "app-layout",
        [320, 390, 1440].flatMap((width) =>
          ["flags", "orderrot"].map(
            (game) => `--ci-width=${width} --ci-game=${game}`,
          ),
        ),
      ],
      [
        "retired-games",
        [390, 1440].flatMap((width) =>
          ["light", "dark"].map(
            (scheme) => `--ci-width=${width} --ci-color-scheme=${scheme}`,
          ),
        ),
      ],
    ] as const)
      assert.deepEqual(
        visited
          .filter((row) => row[0] === name)
          .map((row) => row.slice(1).join(" "))
          .sort(),
        [...expected].sort(),
        `${name}: every viewport and system preference must run exactly once`,
      );
    for (const shard of ["0/3", "4/3", "1/0", "wrong"])
      assert.notEqual(
        spawnSync(
          process.execPath,
          ["scripts/ci-browser.mjs", `--shard=${shard}`],
          { cwd: root },
        ).status,
        0,
      );
    // Exercise the complete selector matrix with production's five workers.
    // Queue mechanics use enough cheap commands to exceed every worker count,
    // without paying for the full selector cross-product again in each mode.
    const queued = Array.from({ length: 12 }, (_, index) => `queue-${index}`);
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({
        type: "module",
        scripts: {
          "test:e2e": [
            "node tests/a.mjs",
            "node tests/b.mjs extra",
            "node tests/c.mjs",
            ...queued.map((value) => `node tests/b.mjs ${value}`),
          ].join(" && "),
          "test:e2e:world": "node tests/d.mjs",
        },
      }),
    );
    const weights = JSON.parse(
      await readFile(join(root, "scripts/browser-timings.json"), "utf8"),
    );
    for (const value of queued)
      weights.durationsMs[`node tests/b.mjs ${value}`] = 5;
    await writeFile(
      join(root, "scripts/browser-timings.json"),
      JSON.stringify(weights),
    );
    const queueExpected = [
      ["a"],
      ["b", "extra"],
      ["c"],
      ...queued.map((value) => ["b", value]),
      ...visited.filter((row) => row[0] === "d"),
    ].sort();
    for (const jobs of [1, 2, 3, 4, 6, 8]) {
      await rm(join(root, "visited"));
      for (let shard = 1; shard <= 3; shard++)
        assert.equal(
          spawnSync(
            process.execPath,
            ["scripts/ci-browser.mjs", `--shard=${shard}/3`, `--jobs=${jobs}`],
            { cwd: root },
          ).status,
          0,
        );
      const concurrent = (await readFile(join(root, "visited"), "utf8"))
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as string[])
        .sort();
      assert.deepEqual(
        concurrent,
        queueExpected,
        "Concurrent execution must preserve every argument and case",
      );
    }
    const heavyShards = new Set<number>();
    for (let shard = 1; shard <= 3; shard++) {
      const receipt = JSON.parse(
        await readFile(
          join(root, `test-results/ci-browser-${shard}.json`),
          "utf8",
        ),
      );
      assert.ok(
        Number.isFinite(receipt.estimatedMs),
        "A missing parent timing must not poison scheduling weights",
      );
      for (const command of [
        "node tests/a.mjs",
        "node tests/b.mjs extra",
        "node tests/c.mjs",
      ])
        if (receipt.commands.includes(command)) heavyShards.add(shard);
    }
    assert.equal(
      heavyShards.size,
      3,
      "Spread the longest commands across runners instead of concentrating their CPU load",
    );
    await writeFile(join(root, "tests/a.mjs"), "process.exitCode=7;");
    for (const mode of [
      [],
      ["--jobs=2"],
      ["--jobs=3"],
      ["--jobs=4"],
      ["--jobs=5"],
    ]) {
      let failures = 0;
      for (let shard = 1; shard <= 3; shard++) {
        const result = spawnSync(
          process.execPath,
          ["scripts/ci-browser.mjs", `--shard=${shard}/3`, ...mode],
          { cwd: root },
        );
        const receipt = JSON.parse(
          await readFile(
            join(root, `test-results/ci-browser-${shard}.json`),
            "utf8",
          ),
        );
        const containsFailure = receipt.commands.includes("node tests/a.mjs");
        assert.equal(
          result.status !== 0,
          containsFailure,
          "Only the shard that ran the failing child should fail",
        );
        if (result.status !== 0) failures++;
      }
      assert.equal(failures, 1);
    }
    // A slow child must not strand queued work behind its predicted lane.
    await writeFile(
      join(root, "tests/a.mjs"),
      "await new Promise(r=>setTimeout(r,400));",
    );
    for (const command of Object.keys(weights.durationsMs))
      weights.durationsMs[command] = 5;
    await writeFile(
      join(root, "scripts/browser-timings.json"),
      JSON.stringify(weights),
    );
    assert.equal(
      spawnSync(
        process.execPath,
        ["scripts/ci-browser.mjs", "--shard=1/1", "--jobs=3"],
        { cwd: root },
      ).status,
      0,
    );
    const drained = JSON.parse(
      await readFile(join(root, "test-results/ci-browser-1.json"), "utf8"),
    );
    assert.deepEqual(
      drained.lanes.find((lane: string[]) => lane.includes("node tests/a.mjs")),
      ["node tests/a.mjs"],
      "Ready workers should drain short queued work while the slow child finishes",
    );
    await writeFile(
      join(root, "scripts/stage-data.mjs"),
      "throw new Error('fixture generation failed before browser dispatch');",
    );
    await rm(join(root, "visited"), { force: true });
    const failedFixtures = spawnSync(
      process.execPath,
      ["scripts/ci-browser.mjs", "--shard=1/3", "--jobs=3"],
      {
        cwd: root,
        env: { ...process.env, CI_STAGE_DATA: "1" },
        encoding: "utf8",
      },
    );
    assert.notEqual(failedFixtures.status, 0);
    assert.match(
      failedFixtures.stderr,
      /fixture generation failed before browser dispatch/,
    );
    await assert.rejects(
      readFile(join(root, "visited")),
      "No browser child may run after fixture staging fails",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

// Failures: unbounded driver overlap, small-runner oversubscription, or omitted work.
test("browser execution bounds I/O overlap without omitting planned work", async () => {
  const root = await mkdtemp(join(tmpdir(), "dailyo-ci-cpus-"));
  try {
    await mkdir(join(root, "scripts"));
    await mkdir(join(root, "tests"));
    await cp(
      resolve("scripts/ci-browser.mjs"),
      join(root, "scripts/ci-browser.mjs"),
    );
    await cp(resolve("tests/ci-parts.mjs"), join(root, "tests/ci-parts.mjs"));
    await writeFile(
      join(root, "ui-policy.json"),
      JSON.stringify({
        viewports: [
          { width: 390, height: 844 },
          { width: 1440, height: 1000 },
        ],
      }),
    );
    const names = ["a", "b", "c", "d", "e"];
    const commands = names.map((name) => `node tests/${name}.mjs`);
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({
        type: "module",
        scripts: {
          "test:e2e": commands.slice(0, 4).join(" && "),
          "test:e2e:world": commands[4],
        },
      }),
    );
    await writeFile(
      join(root, "scripts/world-cities.json"),
      JSON.stringify([{ slug: "one" }]),
    );
    await writeFile(
      join(root, "scripts/browser-timings.json"),
      JSON.stringify({
        durationsMs: Object.fromEntries(
          commands.map((command) => [command, 5]),
        ),
      }),
    );
    for (const name of names)
      await writeFile(
        join(root, `tests/${name}.mjs`),
        `import {appendFile} from 'node:fs/promises'; await appendFile('visited', '${name}\\n');`,
      );
    const cpuLimit = join(root, "cpu-limit.mjs");
    for (const [cpus, workers] of [
      [1, 1],
      [2, 2],
      [4, 5],
      [8, 5],
    ]) {
      await rm(join(root, "visited"), { force: true });
      await writeFile(
        cpuLimit,
        `import os from 'node:os'; import {syncBuiltinESMExports} from 'node:module'; os.availableParallelism=()=>${cpus}; syncBuiltinESMExports();`,
      );
      assert.equal(
        spawnSync(
          "node",
          ["scripts/ci-browser.mjs", "--shard=1/1", "--jobs=5"],
          {
            cwd: root,
            env: { ...process.env, NODE_OPTIONS: `--import=${cpuLimit}` },
          },
        ).status,
        0,
      );
      const receipt = JSON.parse(
        await readFile(join(root, "test-results/ci-browser-1.json"), "utf8"),
      );
      assert.equal(receipt.workers, workers);
      assert.equal(receipt.lanes.length, workers);
      assert.equal(receipt.plannedLanes.length, 5);
      assert.deepEqual(
        receipt.results.map((row: { command: string }) => row.command).sort(),
        [...commands.slice(0, 4), `${commands[4]} one`].sort(),
      );
      assert.deepEqual(
        (await readFile(join(root, "visited"), "utf8"))
          .trim()
          .split("\n")
          .sort(),
        names,
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
