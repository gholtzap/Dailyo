import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const budgets = JSON.parse(
  readFileSync(new URL("./ci-budget.json", import.meta.url), "utf8"),
);
const endpoint = `${process.env.GITHUB_API_URL}/repos/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`;
const headers = {
  Authorization: `Bearer ${process.env.GH_TOKEN}`,
  Accept: "application/vnd.github+json",
  "Cache-Control": "no-cache",
};
async function get(url) {
  const response = await fetch(url, { headers, cache: "no-store" });
  if (!response.ok)
    throw new Error(`CI evidence API returned ${response.status}`);
  return response.json();
}
const attempt = Number(process.env.GITHUB_RUN_ATTEMPT ?? 1);
if (!Number.isInteger(attempt) || attempt < 1)
  throw new Error("Invalid CI run attempt");
const attemptEndpoint = `${endpoint}/attempts/${attempt}`;
const run = await get(attemptEndpoint);
if (run.run_attempt !== attempt)
  throw new Error("CI evidence belongs to another attempt");
const startedAt = attempt === 1 ? run.created_at : run.run_started_at;
if (
  !Number.isFinite(Date.parse(startedAt)) ||
  Date.parse(startedAt) > Date.now()
)
  throw new Error("Invalid CI attempt start time");
const count = Number(process.env.CI_BROWSER_SHARDS);
if (!Number.isInteger(count) || count < 1 || count > 98)
  throw new Error("Invalid browser shard count");
const required = [
  "proofs",
  "api",
  "x64-ui",
  ...Array.from({ length: count }, (_, i) => `browser (${i + 1})`),
];
// The verify job timeout in checks.yml must exceed this wait plus setup and build.
const stopAt = Date.now() + 180000;
let checks;
while (Date.now() < stopAt) {
  // The endpoint advertises a 60-second cache lifetime. Give each status poll
  // a distinct URL as well as no-cache headers; keep elapsed-time accounting.
  const { jobs } = await get(
    `${attemptEndpoint}/jobs?per_page=100&_fresh=${Date.now()}`,
  );
  checks = required.map((name) => jobs.find((job) => job.name === name));
  if (checks.some((job) => job && job.run_attempt !== attempt))
    throw new Error("CI jobs belong to another attempt");
  if (checks.every((job) => job?.status === "completed")) {
    const shards = jobs.filter((job) => /^browser \(\d+\)$/.test(job.name));
    if (shards.length !== count)
      throw new Error(
        `CI_BROWSER_SHARDS is ${count}, but the run has ${shards.length} browser shards`,
      );
    break;
  }
  await new Promise((resolve) => setTimeout(resolve, 500));
}
if (!checks?.every((job) => job?.status === "completed"))
  throw new Error("Missing or unfinished required CI jobs");
const elapsedMs = Date.now() - Date.parse(startedAt);
const receipt = {
  run: run.html_url,
  attempt,
  startedAt,
  elapsedMs,
  budgetMs: budgets.ciMs,
  finalizeReserveMs: 4000,
  checks: checks.map((job) => ({ name: job.name, conclusion: job.conclusion })),
};
mkdirSync("test-results/ci-optimization", { recursive: true });
writeFileSync(
  "test-results/ci-optimization/full-run.json",
  JSON.stringify(receipt, null, 2),
);
console.log(JSON.stringify(receipt));
if (checks.some((job) => job.conclusion !== "success"))
  throw new Error("A required correctness check did not pass");
if (elapsedMs + receipt.finalizeReserveMs > receipt.budgetMs)
  throw new Error("Full CI exceeded one minute, including queue and setup");
