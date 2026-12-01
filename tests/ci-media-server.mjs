// Prove that lazy fixture images are complete, tree-verified and never replaced by bad bytes.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const root = await fs.mkdtemp(join(tmpdir(), "dailyo-media-"));
const data = Buffer.from([0, 255, 128, 64, 1]);
const oid = createHash("sha1")
  .update(Buffer.from(`blob ${data.length}\0`))
  .update(data)
  .digest("hex");
const hits = new Map();
const upstream = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const path = new URL(request.url).pathname;
    hits.set(path, (hits.get(path) ?? 0) + 1);
    if (path.endsWith("missing.webp"))
      return new Response("missing", { status: 404 });
    if (path.endsWith("corrupt.webp")) return new Response("wrong bytes");
    await Bun.sleep(10);
    return new Response(data);
  },
});
let child;
try {
  await fs.mkdir(join(root, "games/media"), { recursive: true });
  await fs.writeFile(
    join(root, "games/media/cached.webp"),
    "wrong cached bytes",
  );
  const manifest = join(root, "manifest.json");
  const objects = Object.fromEntries(
    ["good", "corrupt", "missing", "cached"].map((name) => [
      `/games/media/${name}.webp`,
      oid,
    ]),
  );
  await fs.writeFile(
    manifest,
    JSON.stringify({ baseUrl: `http://127.0.0.1:${upstream.port}`, objects }),
  );
  child = spawn(
    "python3",
    ["scripts/ci-static-server.py", "0", "--directory", root],
    {
      env: { ...process.env, CI_MEDIA_MANIFEST: manifest },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let errors = "";
  child.stderr.on("data", (c) => (errors += c));
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Server did not start: " + errors)),
      5000,
    );
    child.once("error", reject);
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited ${code}: ${errors}`));
    });
    child.stdout.on("data", (chunk) => {
      const match = String(chunk).match(/http:\/\/127\.0\.0\.1:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve(Number(match[1]));
      }
    });
  });
  const url = (path) => `http://127.0.0.1:${port}${path}`;
  const responses = await Promise.all(
    Array.from({ length: 8 }, () => fetch(url("/games/media/good.webp"))),
  );
  for (const response of responses) {
    assert.equal(response.status, 200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), data);
  }
  assert.equal(
    hits.get("/games/media/good.webp"),
    1,
    "Concurrent requests share a verified download",
  );
  const head = await fetch(url("/games/media/good.webp"), { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(Number(head.headers.get("content-length")), data.length);
  assert.equal((await head.arrayBuffer()).byteLength, 0);
  for (const name of ["corrupt", "missing", "cached"]) {
    assert.equal(
      (await fetch(url(`/games/media/${name}.webp`))).status,
      502,
      `${name} bytes must not be served`,
    );
    if (name !== "cached")
      await assert.rejects(fs.access(join(root, `games/media/${name}.webp`)));
  }
  assert.equal(
    hits.get("/games/media/cached.webp"),
    undefined,
    "A corrupt local file is rejected without silently repairing it",
  );
  assert.equal((await fetch(url("/games/media/unknown.webp"))).status, 404);
  assert.equal(hits.get("/games/media/unknown.webp"), undefined);
  assert.deepEqual(
    await fs.readFile(join(root, "games/media/good.webp")),
    data,
  );
  for (const invalid of [
    {
      baseUrl: `http://127.0.0.1:${upstream.port}`,
      objects: { "/games/media/../escape.webp": oid },
    },
    {
      baseUrl: `http://127.0.0.1:${upstream.port}`,
      objects: { "/games/media/bad.webp": "not-a-hash" },
    },
    { baseUrl: "http://example.com", objects },
  ]) {
    const badManifest = join(root, "invalid-manifest.json");
    await fs.writeFile(badManifest, JSON.stringify(invalid));
    const rejected = spawn(
      "python3",
      ["scripts/ci-static-server.py", "0", "--directory", root],
      {
        env: { ...process.env, CI_MEDIA_MANIFEST: badManifest },
        stdio: "ignore",
      },
    );
    const [code] = await once(rejected, "exit");
    assert.notEqual(code, 0, "Unsafe manifests must fail before listening");
  }
  console.log(
    "Verified deferred media: concurrent GET, HEAD, cache, tamper, missing, unknown-path and unsafe-manifest controls passed.",
  );
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {
    const done = once(child, "exit");
    child.kill();
    await done;
  }
  upstream.stop(true);
  await fs.rm(root, { recursive: true, force: true });
}
