// The browser fixture must serve concurrent asset connections without resets or SYN stalls.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import http from "node:http";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const root = await fs.mkdtemp(join(tmpdir(), "dailyo-http-")),
  legacy = process.argv.includes("--legacy"),
  legacyNagle = process.argv.includes("--legacy-nagle");
// Record the old socket behavior on the same host; all response checks remain.
if (!legacy && !legacyNagle) {
  const control = spawnSync(
    process.execPath,
    [import.meta.filename, "--legacy-nagle"],
    { stdio: "inherit" },
  );
  assert.equal(
    control.status,
    0,
    "The latency control must return every correct response",
  );
}
const payload = Buffer.alloc(65536, 127);
await fs.writeFile(join(root, "fixture.bin"), payload);
const smallPayload = Buffer.alloc(32, 42);
await fs.writeFile(join(root, "small.bin"), smallPayload);
let fixtureServer = "scripts/ci-static-server.py";
if (legacyNagle) {
  fixtureServer = join(root, "server.py");
  await fs.writeFile(
    fixtureServer,
    (await fs.readFile("scripts/ci-static-server.py", "utf8")).replace(
      "disable_nagle_algorithm = True",
      "disable_nagle_algorithm = False",
    ),
  );
}
const args = legacy
  ? [
      "-u",
      "-m",
      "http.server",
      "0",
      "--protocol",
      "HTTP/1.1",
      "--bind",
      "127.0.0.1",
      "--directory",
      root,
    ]
  : [fixtureServer, "0", "--directory", root];
const server = spawn("python3", args, { stdio: ["ignore", "pipe", "pipe"] });
let stderr = "";
server.stderr.on("data", (c) => (stderr += c));
try {
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Fixture server did not start: " + stderr)),
      5000,
    );
    server.once("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    server.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error("Fixture server exited " + code + ": " + stderr));
    });
    server.stdout.on("data", (chunk) => {
      const match = String(chunk).match(/http:\/\/127\.0\.0\.1:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve(Number(match[1]));
      }
    });
  });
  const request = (path, method = "GET", agent = false) =>
    new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: "127.0.0.1",
          port,
          path,
          method,
          agent,
          signal: AbortSignal.timeout(2000),
        },
        (res) => {
          const chunks = [];
          res.on("data", (c) => chunks.push(c));
          res.on("error", reject);
          res.on("end", () =>
            resolve({
              status: res.statusCode,
              version: res.httpVersion,
              headers: res.headers,
              body: Buffer.concat(chunks),
            }),
          );
        },
      );
      req.on("error", reject);
      req.end();
    });
  const head = await request("/fixture.bin", "HEAD");
  assert.equal(head.status, 200);
  assert.equal(head.body.length, 0);
  assert.equal(Number(head.headers["content-length"]), payload.length);
  assert.equal(head.version, "1.1");
  assert.equal((await request("/missing.bin")).status, 404);
  assert.deepEqual((await request("/fixture.bin?cache=1")).body, payload);
  const started = performance.now();
  const responses = await Promise.allSettled(
    Array.from({ length: 32 }, () => request("/fixture.bin")),
  );
  const elapsedMs = performance.now() - started;
  const errors = responses
    .filter((r) => r.status === "rejected")
    .map((r) => r.reason.code ?? String(r.reason));
  const keepAliveAgent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  const persistentStarted = performance.now();
  try {
    for (let i = 0; i < 32; i++) {
      const response = await request("/small.bin", "GET", keepAliveAgent);
      assert.equal(response.status, 200);
      assert.deepEqual(response.body, smallPayload);
    }
  } finally {
    keepAliveAgent.destroy();
  }
  const keepAliveElapsedMs = performance.now() - persistentStarted;
  const receipt = {
    command: `node tests/ci-static-server.mjs${legacy ? " --legacy" : ""}`,
    requests: 32,
    keepAliveRequests: 32,
    keepAliveElapsedMs,
    legacyNagle,
    elapsedMs,
    errors,
    correctBodies: responses.filter(
      (r) =>
        r.status === "fulfilled" &&
        r.value.status === 200 &&
        r.value.body.equals(payload),
    ).length,
  };
  await fs.mkdir("test-results/ci-optimization", { recursive: true });
  await fs.writeFile(
    `test-results/ci-optimization/static-server${legacy ? "-legacy" : legacyNagle ? "-nagle-control" : ""}.json`,
    JSON.stringify(receipt, null, 2),
  );
  console.log(JSON.stringify(receipt));
  if (!legacyNagle)
    assert.ok(
      keepAliveElapsedMs < 1000,
      "Small persistent assets must not wait for delayed TCP acknowledgements",
    );
  assert.deepEqual(errors, [], "Concurrent asset connections must not reset");
  assert.equal(receipt.correctBodies, 32);
  assert.ok(
    elapsedMs < 1000,
    "Concurrent loopback assets must finish before TCP retransmission delays",
  );
} finally {
  if (server.exitCode === null && server.signalCode === null) {
    const exited = once(server, "exit");
    server.kill();
    await exited;
  }
  await fs.rm(root, { recursive: true, force: true });
}
