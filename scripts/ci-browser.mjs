import assert from "node:assert/strict";
import {
  mobileOpeningViewports,
  motionPreferences,
  photoMapGames,
  playtestViewports,
} from "../tests/ci-parts.mjs";
import { availableParallelism, totalmem, cpus, freemem } from "node:os";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const planOnly = args.at(-1) === "--plan";
if (planOnly) args.pop();
const match = args[0]?.match(/^--shard=(\d+)\/(\d+)$/);
assert.ok(
  match && [1, 2].includes(args.length),
  "Use --shard=index/count [--jobs=1|2|3|4|5|6|7|8] [--plan]",
);
const jobsArg = args[1] ?? "--jobs=1";
assert.match(jobsArg, /^--jobs=[1-8]$/);
const jobs = Number(jobsArg.split("=")[1]);
const index = Number(match[1]),
  count = Number(match[2]);
const { scripts } = JSON.parse(readFileSync("package.json", "utf8"));
const { durationsMs } = JSON.parse(
  readFileSync("scripts/browser-timings.json", "utf8"),
);
const cities = JSON.parse(readFileSync("scripts/world-cities.json", "utf8"));
assert.ok(count >= 1 && count <= cities.length, "Invalid city shard count");
assert.equal(
  new Set(cities.map((city) => city.slug)).size,
  cities.length,
  "City slugs must be unique",
);
// Stable work units keep city measurements useful when runner capacity changes.
const groups = [];
for (let i = 0; i < cities.length; i += 2)
  groups.push(cities.slice(i, i + 2).map((city) => city.slug));
const cityParts = groups.length;
const actualWorld =
  scripts["test:e2e:world"] === "node tests/trainrot-world.mjs";
const world = groups.map(
  (cities) =>
    `${scripts["test:e2e:world"]} ${cities.join(" ")}${actualWorld ? " --ci-cities-only" : ""}`,
);
for (const command of world)
  durationsMs[command] ??= durationsMs[scripts["test:e2e:world"]] / cityParts;
if (actualWorld) {
  world.push("node tests/trainrot-world.mjs --ci-shared");
  durationsMs[world.at(-1)] ??= 5000;
}
const split = {
  "node tests/extra-games.mjs": [390, 1440].map(
    (width) => `--ci-width=${width}`,
  ),
  "node tests/world-map-context.mjs": [390, 1440].map(
    (width) => `--ci-width=${width}`,
  ),
  "node tests/rush.mjs": [390, 1440].map((width) => `--ci-width=${width}`),
  "node tests/content-expansion.mjs": [390, 1440].flatMap((width) =>
    ["light", "dark"].flatMap((scheme) =>
      ["photos", "boards", "knowledge"].map(
        (group) =>
          `--ci-width=${width} --ci-color-scheme=${scheme} --ci-group=${group}`,
      ),
    ),
  ),
  "node tests/rare-calendar-browser.mjs": [390, 1440].flatMap((width) => [
    ...Array.from(
      { length: 6 },
      (_, part) => `--ci-width=${width} --ci-calendar=${part}`,
    ),
    `--ci-width=${width} --ci-history`,
  ]),
  "node tests/cities-atlas.mjs": [390, 1440].flatMap((width) =>
    ["light", "dark"].map(
      (scheme) => `--ci-width=${width} --ci-color-scheme=${scheme}`,
    ),
  ),
  "node tests/rare-bank-browser.mjs": [390, 1440].flatMap((width) =>
    [1, 2, 3, 4].map((part) => `--ci-width=${width} --ci-part=${part}/4`),
  ),
  "node tests/rare-game.mjs": [
    ...[390, 1440].flatMap((width) =>
      ["light", "dark"].map(
        (scheme) => `--ci-width=${width} --ci-color-scheme=${scheme}`,
      ),
    ),
    "--ci-shared",
  ],
  "node tests/board-directory.mjs": [390, 1440].map(
    (width) => `--ci-width=${width}`,
  ),
  "node tests/feed-personalization.mjs": [390, 1440].map(
    (width) => `--ci-width=${width}`,
  ),
  "node tests/quick-games.mjs": [390, 1440].flatMap((width) =>
    ["anagram", "numbertarget"].map(
      (game) => `--ci-width=${width} --ci-game=${game}`,
    ),
  ),
  "node tests/photo-map-motion.mjs": [390, 1440].flatMap((width) =>
    motionPreferences.flatMap((motion) =>
      photoMapGames.map(
        (game) => `--ci-width=${width} --ci-motion=${motion} --ci-game=${game}`,
      ),
    ),
  ),
  "node tests/second-playtest.mjs": [
    ...playtestViewports(
      JSON.parse(readFileSync("ui-policy.json", "utf8")).viewports,
    ).map((v) => `--ci-viewport=${v.width}x${v.height}`),
    "--ci-shared",
  ],
  "node tests/app-layout.mjs": [320, 390, 1440].map(
    (width) => `--ci-width=${width}`,
  ),
  "node tests/retired-games.mjs": [390, 1440].flatMap((width) =>
    ["light", "dark"].map(
      (scheme) => `--ci-width=${width} --ci-color-scheme=${scheme}`,
    ),
  ),
  "node tests/board-failures.mjs": [
    ...[390, 1440].map((width) => `--ci-width=${width}`),
    ...["crossword", "sudoku", "crowns", "path", "wordgrid", "groups"].map(
      (game) => `--ci-shared --ci-game=${game}`,
    ),
  ],
  "node tests/rot-games.mjs": [
    ...[390, 1440].map((width) => `--ci-width=${width}`),
    "--ci-shared",
  ],
  "node tests/gesture-inputs.mjs": [390, 1440].flatMap((width) =>
    ["light", "dark"].map(
      (scheme) => `--ci-width=${width} --ci-color-scheme=${scheme}`,
    ),
  ),
  "node tests/puzzle-pools-browser.mjs": [390, 1440].flatMap((width) =>
    ["skyrot", "skylinerot", "zoomrot"].flatMap((game) =>
      ["standard", "hard"].flatMap((difficulty) =>
        Array.from(
          { length: 8 },
          (_, part) =>
            `--ci-width=${width} --ci-game=${game} --ci-difficulty=${difficulty} --ci-part=${part + 1}/8`,
        ),
      ),
    ),
  ),
  "node tests/visual-games.mjs": [
    ...[1280, 390].flatMap((width) =>
      ["skyrot", "pricerot", "skylinerot", "zoomrot", "orderrot"].map(
        (game) => `--ci-width=${width} --ci-game=${game}`,
      ),
    ),
    "--ci-shared",
  ],
  "node tests/chess-game.mjs": [
    ...[390, 1440].map((width) => `--ci-width=${width}`),
    "--ci-shared",
  ],
  "node tests/daily-feed.mjs": [390, 1440].map(
    (width) => `--ci-width=${width}`,
  ),
  "node tests/world-games.mjs": [
    ...[390, 1440].flatMap((width) =>
      ["flags", "languages", "vocabulary", "capitalrot"].map(
        (game) => `--ci-width=${width} --ci-game=${game}`,
      ),
    ),
    ...["storage", "flags", "midnight", "images"].map(
      (name) => `--ci-shared --ci-case=${name}`,
    ),
  ],
  "node tests/dark-theme.mjs": [390, 1440].flatMap((width) =>
    ["light", "dark"].map(
      (scheme) => `--ci-width=${width} --ci-color-scheme=${scheme}`,
    ),
  ),
  "node tests/capitals.mjs": [390, 1440].map((width) => `--ci-width=${width}`),
  "node tests/photo-layout.mjs": [390, 1440].flatMap((width) =>
    ["skyrot", "skylinerot", "zoomrot", "pricerot"].map(
      (game) => `--ci-width=${width} --ci-game=${game}`,
    ),
  ),
};
if (
  scripts["test:e2e"].split(" && ").includes("node tests/mobile-opening.mjs")
) {
  const { rushGames } = await import("../dist/daily/rush-games.js");
  split["node tests/mobile-opening.mjs"] = [
    ...mobileOpeningViewports.map(
      (v) => `--ci-viewport=${v.width}x${v.height}`,
    ),
    ...rushGames.map((game) => `--ci-shared --ci-game=${game.label}`),
  ];
}
if (scripts["test:e2e"].includes("node tests/app-layout.mjs")) {
  const { individualRushGames } = await import("../dist/daily/rush-games.js");
  split["node tests/app-layout.mjs"] = [320, 390, 1440].flatMap((width) =>
    individualRushGames.map(
      (game) => `--ci-width=${width} --ci-game=${game.label}`,
    ),
  );
  for (const width of [320, 390, 1440])
    for (const game of individualRushGames)
      durationsMs[
        `node tests/app-layout.mjs --ci-width=${width} --ci-game=${game.label}`
      ] ??=
        (durationsMs[`node tests/app-layout.mjs --ci-width=${width}`] ??
          durationsMs["node tests/app-layout.mjs"] / 3) /
        individualRushGames.length;
}
for (const game of [
  "crossword",
  "sudoku",
  "crowns",
  "path",
  "wordgrid",
  "groups",
])
  durationsMs[`node tests/board-failures.mjs --ci-shared --ci-game=${game}`] ??=
    (durationsMs["node tests/board-failures.mjs --ci-shared"] ??
      durationsMs["node tests/board-failures.mjs"]) / 6;
for (const width of [390, 1440])
  for (const part of [1, 2])
    durationsMs[
      `node tests/rare-bank-browser.mjs --ci-width=${width} --ci-part=${part}/2`
    ] ??=
      (durationsMs[`node tests/rare-bank-browser.mjs --ci-width=${width}`] ??
        durationsMs["node tests/rare-bank-browser.mjs"] / 2) / 2;
for (const width of [390, 1440])
  for (const scheme of ["light", "dark"])
    durationsMs[
      `node tests/rare-game.mjs --ci-width=${width} --ci-color-scheme=${scheme}`
    ] ??=
      (durationsMs[`node tests/rare-game.mjs --ci-width=${width}`] ??
        durationsMs["node tests/rare-game.mjs"] / 2) / 2;
durationsMs["node tests/rare-game.mjs --ci-shared"] ??=
  durationsMs["node tests/rare-game.mjs"] / 4;
for (const width of [390, 1440])
  for (const scheme of ["light", "dark"])
    durationsMs[
      `node tests/retired-games.mjs --ci-width=${width} --ci-color-scheme=${scheme}`
    ] ??=
      (durationsMs[`node tests/retired-games.mjs --ci-width=${width}`] ??
        durationsMs["node tests/retired-games.mjs"] / 2) / 2;
if (scripts["test:e2e"].includes("node tests/board-games.mjs")) {
  const { boardGames } = await import("../dist/games/board-catalog.js");
  split["node tests/board-games.mjs"] = boardGames.flatMap((game) =>
    [390, 1440].map((width) => `--game=${game.id} --ci-width=${width}`),
  );
  for (const game of boardGames)
    for (const width of [390, 1440])
      durationsMs[
        `node tests/board-games.mjs --game=${game.id} --ci-width=${width}`
      ] ??= 6000;
}
for (const width of [390, 1440])
  for (const game of ["skyrot", "skylinerot", "zoomrot"])
    for (const difficulty of ["standard", "hard"]) {
      const prefix = `node tests/puzzle-pools-browser.mjs --ci-width=${width} --ci-game=${game}`;
      if (durationsMs[prefix])
        durationsMs[`${prefix} --ci-difficulty=${difficulty}`] ??=
          durationsMs[prefix] / 2;
    }
// An unmeasured parent must get a finite conservative weight. NaN poisons
// lane totals and causes every later command to accumulate on the first lane.
const measuredWeights = Object.values(durationsMs).filter(
  (ms) => Number.isFinite(ms) && ms > 0,
);
const fallbackTiming = measuredWeights.length
  ? Math.max(...measuredWeights)
  : 1000;
const browser = scripts["test:e2e"].split(" && ").flatMap((command) => {
  const parts = split[command];
  if (!parts) return [command];
  return parts.map((part) => {
    const key = `${command} ${part}`;
    durationsMs[key] ??=
      (Number.isFinite(durationsMs[command]) && durationsMs[command] > 0
        ? durationsMs[command]
        : fallbackTiming) / parts.length;
    return key;
  });
});
const commands = [...browser, ...world];
assert.equal(
  new Set(commands).size,
  commands.length,
  "Each browser command must occur once",
);
assert.ok(
  index >= 1 && index <= count && count <= commands.length,
  "Select a nonempty shard",
);
const fallback = fallbackTiming;
const duration = (command) =>
  Number.isFinite(durationsMs[command]) && durationsMs[command] > 0
    ? durationsMs[command]
    : fallback;
const lanes = Array.from({ length: count * jobs }, () => ({
  commands: [],
  estimatedMs: 0,
}));
for (const command of commands.sort(
  (a, b) => duration(b) - duration(a) || a.localeCompare(b),
)) {
  const lane = lanes.reduce((best, next) =>
    next.estimatedMs < best.estimatedMs ? next : best,
  );
  lane.commands.push(command);
  lane.estimatedMs += duration(command);
}
const shards = Array.from({ length: count }, (_, i) => {
  // The first lanes contain the heaviest commands. Interleave them across
  // runners so the longest commands do not all contend on runner one.
  const workers = Array.from(
    { length: jobs },
    (_, lane) => lanes[lane * count + i],
  );
  return {
    commands: workers.flatMap((lane) => lane.commands),
    lanes: workers.map((lane) => lane.commands),
    estimatedMs: Math.max(...workers.map((lane) => lane.estimatedMs)),
  };
});
if (planOnly) {
  console.log(JSON.stringify({ index, count, ...shards[index - 1] }));
  process.exit(0);
}
mkdirSync("test-results", { recursive: true });
const fixtureStart = performance.now();
if (process.env.CI_STAGE_DATA === "1") await import("./stage-data.mjs");
const fixtureDurationMs = performance.now() - fixtureStart;
const cpuStart = cpus();
const cpuCapacity = availableParallelism();
// Browser drivers also wait for assets and rendered frames. Permit one waiting
// driver on four-core or larger machines; small runners retain a strict cap.
const activeWorkers = Math.min(jobs, cpuCapacity + (cpuCapacity >= 4 ? 1 : 0));
let minimumFreeMemory = freemem();
const memorySampler = setInterval(() => {
  minimumFreeMemory = Math.min(minimumFreeMemory, freemem());
}, 250);
memorySampler.unref();
const receipt = {
  fixtureDurationMs,
  index,
  count,
  workers: activeWorkers,
  cpus: cpuCapacity,
  memoryBytes: totalmem(),
  ...shards[index - 1],
  plannedLanes: shards[index - 1].lanes,
  lanes: Array.from({ length: activeWorkers }, () => []),
  results: [],
};
// Predictions choose the runner; ready workers share its remaining commands.
// A slower-than-recorded child must not strand short work behind it.
const queue = [...receipt.commands].sort(
  (a, b) => duration(b) - duration(a) || a.localeCompare(b),
);
async function worker(workerIndex) {
  for (;;) {
    const command = queue.shift();
    if (!command) return;
    receipt.lanes[workerIndex].push(command);
    const [program, file, ...args] = command.split(" ");
    assert.equal(program, "node");
    assert.match(file, /^tests\/[\w-]+\.mjs$/);
    const start = performance.now();
    const result = await new Promise((resolve) => {
      const child = spawn(process.execPath, [file, ...args], {
        stdio: "inherit",
        env: { ...process.env, WORLD_TEST_CITIES: "" },
      });
      child.once("error", (error) =>
        resolve({ status: 1, error: String(error) }),
      );
      child.once("exit", (status, signal) => resolve({ status, signal }));
    });
    receipt.results.push({
      command,
      durationMs: performance.now() - start,
      ...result,
    });
    writeFileSync(
      `test-results/ci-browser-${index}.json`,
      JSON.stringify(receipt, null, 2) + "\n",
    );
    if (result.status !== 0) process.exitCode = result.status ?? 1;
  }
}
await Promise.all(receipt.lanes.map((_, i) => worker(i)));
clearInterval(memorySampler);
const cpuEnd = cpus();
let totalTicks = 0,
  idleTicks = 0;
for (let i = 0; i < Math.min(cpuStart.length, cpuEnd.length); i++) {
  for (const name of Object.keys(cpuEnd[i].times))
    totalTicks += cpuEnd[i].times[name] - cpuStart[i].times[name];
  idleTicks += cpuEnd[i].times.idle - cpuStart[i].times.idle;
}
receipt.cpuBusyFraction = totalTicks ? 1 - idleTicks / totalTicks : null;
receipt.peakUsedMemoryBytes = totalmem() - minimumFreeMemory;
writeFileSync(
  `test-results/ci-browser-${index}.json`,
  JSON.stringify(receipt, null, 2) + "\n",
);

console.log("CI_BROWSER_RECEIPT " + JSON.stringify(receipt));
