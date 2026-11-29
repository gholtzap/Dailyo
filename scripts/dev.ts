import { spawn, spawnSync } from "node:child_process";
import { watch } from "node:fs";

// Rebuild with the release build command so dev output matches committed dist/.
// `bun build --no-bundle --watch` does not rebuild on change, so watch src here.
function build() {
  spawnSync(process.execPath, ["scripts/build-browser.mjs"], {
    stdio: "inherit",
  });
}
let pending: NodeJS.Timeout | undefined;
const watcher = watch("src", { recursive: true }, (_event, file) => {
  if (!file?.endsWith(".ts")) return;
  clearTimeout(pending);
  pending = setTimeout(build, 50);
});
const server = spawn(
  "python3",
  [
    "-m",
    "http.server",
    process.env.PORT ?? "4173",
    "--bind",
    "127.0.0.1",
    "--directory",
    "dist",
  ],
  { stdio: "inherit" },
);
let stopping = false;
function stop(code: number) {
  if (stopping) return;
  stopping = true;
  clearTimeout(pending);
  watcher.close();
  server.kill();
  process.exitCode = code;
}
server.on("error", (error) => {
  console.error(error.message);
  stop(1);
});
server.on("exit", (code) => stop(code ?? 1));
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
