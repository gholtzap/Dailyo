// Exercise the workflow's asynchronous source fetch against real Git objects.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  writeFile,
  rm,
  access,
  cp,
  chmod,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
const workflow = Bun.YAML.parse(
  await readFile(".github/workflows/checks.yml", "utf8"),
);
const steps = workflow.jobs.browser.steps;
const start = steps.find(
  (s) => s.name === "Start fetching the exact tested source snapshot",
).run;
const wait = steps.find(
  (s) => s.name === "Require successful source snapshot",
).run;
const root = await mkdtemp(join(tmpdir(), "dailyo-source-"));
const git = (...args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
function run(script, cwd, env) {
  return new Promise((resolve, reject) => {
    const child = spawn("bash", ["-e", "-o", "pipefail", "-c", script], {
      cwd,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 10000,
    });
    let output = "";
    child.stdout.on("data", (c) => (output += c));
    child.stderr.on("data", (c) => (output += c));
    child.on("error", reject);
    child.on("close", (code, signal) =>
      signal
        ? reject(new Error(`Shell terminated: ${signal}`))
        : resolve({ code, output }),
    );
  });
}
try {
  const original = join(root, "original");
  await mkdir(original);
  git("init", "--quiet", original);
  await writeFile(join(original, "bun.lock"), "frozen-lock\n");
  await writeFile(join(original, "source-marker"), "exact-source\n");
  const media = new Uint8Array([0, 255, 1, 128, 99]);
  await writeFile(join(original, "photo.webp"), media);
  await mkdir(join(original, "dist/games/media"), { recursive: true });
  const deferredMedia = new Uint8Array([4, 6, 8, 10, 12]);
  await writeFile(
    join(original, "dist/games/media/deferred.webp"),
    deferredMedia,
  );
  const manifest = JSON.stringify({
    type: "module",
    patchedDependencies: { "engine@1": "patches/engine.patch" },
  });
  await writeFile(join(original, "package.json"), manifest);
  await mkdir(join(original, "patches"));
  await writeFile(join(original, "patches/engine.patch"), "exact-patch\n");
  await mkdir(join(original, "scripts"));
  await writeFile(
    join(original, "scripts/stage-data.mjs"),
    "import {writeFileSync} from 'node:fs'; if(process.env.FAIL_DATA) throw new Error('fixture generation failed'); writeFileSync('data-marker','verified fixtures');",
  );
  await writeFile(join(original, "executable"), "#!/bin/sh\nexit 0\n");
  await chmod(join(original, "executable"), 0o755);
  git("-C", original, "add", ".");
  git(
    "-C",
    original,
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "--quiet",
    "-m",
    "fixture",
  );
  const ancestorSha = git("-C", original, "rev-parse", "HEAD");
  git(
    "-C",
    original,
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "--quiet",
    "--allow-empty",
    "-m",
    "shallow boundary",
  );
  const sourceSha = git("-C", original, "rev-parse", "HEAD"),
    blob = git("-C", original, "rev-parse", "HEAD:source-marker");
  const sourceArchive = execFileSync("git", [
    "-C",
    original,
    "archive",
    "--format=tar.gz",
    "--prefix=fixture/",
    sourceSha,
  ]);
  const bin = join(root, "bin");
  await mkdir(bin);
  // Keep the fetch pending deterministically; the wrapper then executes real Git.
  const gitPath = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
  await writeFile(
    join(bin, "git"),
    `#!/bin/sh\nwhile [ ! -f "$RUNNER_TEMP/release-source" ]; do sleep 0.01; done\nexec "${gitPath}" "$@"\n`,
  );
  await chmod(join(bin, "git"), 0o755);
  for (const mode of [
    "success",
    "sparse-cold",
    "sparse-cache",
    "cache-success",
    "cache-packed-success",
    "cache-packed-corrupt",
    "cache-stale",
    "cache-blob-http-error",
    "cache-blob-tamper",
    "cache-corrupt",
    "cache-lock-mismatch",
    "data-failure",
    "patch-mismatch",
    "archive-tamper",
    "archive-missing",
    "archive-escape",
    "lock-http-error",
    "source-unavailable",
    "unknown-commit",
    "lock-mismatch",
    "corrupt-object",
    "missing-object",
    "unsupported-symlink",
  ]) {
    const cwd = join(root, mode),
      runtime = join(cwd, "runtime"),
      remotes = join(root, `remotes-${mode}`),
      repo = join(remotes, "fixture/repo.git");
    await mkdir(runtime, { recursive: true });
    await cp(original, repo, { recursive: true });
    const sparse = mode.startsWith("sparse-");
    const cached = mode.startsWith("cache-") || mode === "sparse-cache";
    if (sparse) git("-C", repo, "config", "uploadpack.allowFilter", "true");
    if (cached) {
      await cp(join(original, ".git/objects"), join(cwd, ".git/objects"), {
        recursive: true,
      });
      // Reuse a real depth-one boundary whose older commit is absent locally.
      await rm(
        join(
          cwd,
          ".git/objects",
          ancestorSha.slice(0, 2),
          ancestorSha.slice(2),
        ),
      );
      await writeFile(join(cwd, ".git/shallow"), sourceSha + "\n");
      if (mode.startsWith("cache-packed-")) {
        git("-C", cwd, "init", "--quiet");
        git("-C", cwd, "update-ref", "--no-deref", "HEAD", sourceSha);
        git("-C", cwd, "repack", "-ad", "--window=0");
        git("-C", cwd, "prune-packed");
        if (mode === "cache-packed-corrupt") {
          const pack = (await readdir(join(cwd, ".git/objects/pack"))).find(
            (name) => name.endsWith(".pack"),
          );
          const path = join(cwd, ".git/objects/pack", pack),
            bytes = await readFile(path);
          bytes[bytes.length - 1] ^= 1;
          await chmod(path, 0o644);
          await writeFile(path, bytes);
        }
        await rm(join(cwd, ".git/HEAD"));
        await rm(join(cwd, ".git/config"));
      }
      if (mode === "cache-corrupt")
        await chmod(
          join(cwd, ".git/objects", blob.slice(0, 2), blob.slice(2)),
          0o644,
        );
      if (mode === "cache-corrupt")
        await writeFile(
          join(cwd, ".git/objects", blob.slice(0, 2), blob.slice(2)),
          "not-a-git-object",
        );
    }
    let sha = sourceSha;
    const changedCache = [
      "cache-stale",
      "cache-blob-http-error",
      "cache-blob-tamper",
    ].includes(mode);
    if (changedCache) {
      git("-C", repo, "config", "uploadpack.allowFilter", "true");
      await writeFile(join(repo, "source-marker"), "changed-source\n");
      git("-C", repo, "add", ".");
      git(
        "-C",
        repo,
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@example.invalid",
        "commit",
        "--quiet",
        "-m",
        "changed source",
      );
      sha = git("-C", repo, "rev-parse", "HEAD");
    }
    const object = join(repo, ".git/objects", blob.slice(0, 2), blob.slice(2));
    if (mode === "corrupt-object") {
      await chmod(object, 0o644);
      await writeFile(object, "not-a-git-object");
    }
    if (mode === "missing-object") await rm(object);
    if (mode === "unsupported-symlink") {
      await symlink("source-marker", join(repo, "unexpected-link"));
      git("-C", repo, "add", ".");
      git(
        "-C",
        repo,
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@example.invalid",
        "commit",
        "--quiet",
        "-m",
        "unsupported entry",
      );
      sha = git("-C", repo, "rev-parse", "HEAD");
    }
    let archive = sourceArchive;
    if (mode === "archive-tamper") {
      const tar = gunzipSync(archive);
      tar.write("wrong-source", tar.indexOf(Buffer.from("exact-source")));
      archive = gzipSync(tar);
    }
    if (mode === "archive-missing") {
      const tar = gunzipSync(archive),
        offset = tar.indexOf(Buffer.from("fixture/source-marker"));
      archive = gzipSync(
        Buffer.concat([tar.subarray(0, offset), tar.subarray(offset + 1024)]),
      );
    }
    if (mode === "archive-escape")
      archive = execFileSync("git", [
        "-C",
        original,
        "archive",
        "--format=tar.gz",
        "--prefix=../fixture/",
        sourceSha,
      ]);
    let archiveRequests = 0,
      blobRequests = 0;
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(request) {
        const path = new URL(request.url).pathname;
        if (path.includes("/git/blobs/")) {
          blobRequests++;
          assert.equal(
            request.headers.get("accept"),
            "application/vnd.github.raw+json",
          );
          if (mode === "cache-blob-http-error")
            return new Response("denied", { status: 403 });
          if (mode === "cache-blob-tamper") return new Response("wrong blob");
          return new Response(
            execFileSync("git", [
              "-C",
              repo,
              "cat-file",
              "blob",
              path.split("/").at(-1),
            ]),
          );
        }
        if (path.includes("/tarball/")) {
          archiveRequests++;
          return new Response(archive);
        }
        if (path.includes("/contents/package.json"))
          return new Response(manifest);
        if (path.includes("/contents/patches/engine.patch"))
          return new Response(
            mode === "patch-mismatch" ? "wrong-patch\n" : "exact-patch\n",
          );
        if (new URL(request.url).pathname.includes("/contents/bun.lock"))
          return new Response(
            ["lock-mismatch", "cache-lock-mismatch"].includes(mode)
              ? "wrong-lock\n"
              : "frozen-lock\n",
            { status: mode === "lock-http-error" ? 403 : 200 },
          );
        return new Response("missing", { status: 404 });
      },
    });
    try {
      const env = {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        GH_TOKEN: "local-test",
        CI_STAGE_DATA: "1",
        CI_SOURCE_OBJECT_CACHE: cached ? "true" : "false",
        CI_SPARSE_MEDIA: sparse ? "1" : "",
        FAIL_DATA: mode === "data-failure" ? "1" : "",
        GITHUB_API_URL: `http://127.0.0.1:${server.port}`,
        GITHUB_SERVER_URL: `file://${mode === "source-unavailable" ? join(root, "absent") : remotes}`,
        GITHUB_REPOSITORY: "fixture/repo",
        GITHUB_SHA:
          mode === "unknown-commit"
            ? "0123456789abcdef0123456789abcdef01234567"
            : sha,
        RUNNER_TEMP: runtime,
        GITHUB_OUTPUT: join(runtime, "outputs"),
      };
      const started = await run(start, cwd, env);
      if (mode === "lock-http-error") {
        assert.notEqual(started.code, 0);
        continue;
      }
      assert.equal(started.code, 0, started.output);
      assert.match(
        await readFile(join(runtime, "outputs"), "utf8"),
        /^setup-hash=[a-f0-9]{64}\n$/,
      );
      const setupHash = createHash("sha256");
      for (const bytes of [
        ["lock-mismatch", "cache-lock-mismatch"].includes(mode)
          ? "wrong-lock\n"
          : "frozen-lock\n",
        mode === "patch-mismatch" ? "wrong-patch\n" : "exact-patch\n",
      ])
        setupHash.update(createHash("sha256").update(bytes).digest());
      assert.equal(
        await readFile(join(runtime, "outputs"), "utf8"),
        `setup-hash=${setupHash.digest("hex")}\n`,
        "Prefetched identity must match the existing hashFiles cache format",
      );
      assert.equal(
        await readFile(join(cwd, "patches/engine.patch"), "utf8"),
        mode === "patch-mismatch" ? "wrong-patch\n" : "exact-patch\n",
      );
      await assert.rejects(
        access(join(runtime, "trainrot-source.exit")),
        "Bootstrap must return while source verification remains pending",
      );
      const completed = run(wait, cwd, env);
      await writeFile(join(runtime, "release-source"), "ready");
      const result = await completed;
      assert.equal(
        result.code === 0,
        [
          "success",
          "cache-success",
          "cache-stale",
          "cache-packed-success",
          "sparse-cold",
          "sparse-cache",
        ].includes(mode),
        `${mode}: ${result.output}`,
      );
      if (
        [
          "success",
          "cache-success",
          "cache-stale",
          "cache-packed-success",
          "sparse-cold",
          "sparse-cache",
        ].includes(mode)
      ) {
        if (mode === "success" || mode === "sparse-cold") {
          const fullCheck = workflow.jobs.verify.steps.find(
            (step) =>
              step.name === "Verify the complete tested source object tree",
          ).run;
          const check = await run(fullCheck, cwd, env);
          assert.equal(
            check.code === 0,
            mode === "success",
            "The complete-tree gate must reject deferred blobs while accepting the complete archive",
          );
        }
        if (sparse) {
          await assert.rejects(
            access(join(cwd, "dist/games/media/deferred.webp")),
            "Deferred media must not be downloaded before a browser requests it",
          );
          const manifest = JSON.parse(
            await readFile(join(runtime, "trainrot-media.json"), "utf8"),
          );
          assert.equal(
            manifest.objects["/games/media/deferred.webp"],
            git(
              "-C",
              original,
              "rev-parse",
              "HEAD:dist/games/media/deferred.webp",
            ),
          );
        }
        if (mode === "sparse-cold") {
          const packed = await run(
            "GIT_NO_LAZY_FETCH=1 git repack -ad --window=0 && git prune-packed",
            cwd,
            env,
          );
          assert.equal(packed.code, 0, packed.output);
          const oid = git(
            "-C",
            original,
            "rev-parse",
            "HEAD:dist/games/media/deferred.webp",
          );
          const missing = execFileSync(
            "git",
            ["-C", cwd, "cat-file", "--batch-check"],
            {
              input: oid + "\n",
              encoding: "utf8",
              env: { ...process.env, GIT_NO_LAZY_FETCH: "1" },
            },
          );
          assert.match(
            missing,
            / missing\n$/,
            "Packing a sparse cache must not fetch deferred media",
          );
        }
        if (mode === "cache-stale")
          assert.ok(
            blobRequests > 0,
            "Stale cached objects must fetch and verify the changed blob",
          );
        assert.deepEqual(
          new Uint8Array(await readFile(join(cwd, "photo.webp"))),
          media,
        );
        assert.equal(
          archiveRequests,
          cached || sparse ? 0 : 1,
          "Cached checkout must fetch Git objects without an archive; cold sources verify the archive",
        );
        assert.equal(
          await readFile(join(cwd, "data-marker"), "utf8"),
          "verified fixtures",
          "Source completion must include successful fixture generation",
        );
        assert.equal(
          await readFile(join(cwd, "source-marker"), "utf8"),
          mode === "cache-stale" ? "changed-source\n" : "exact-source\n",
        );
        assert.equal(
          (await readFile(join(runtime, "trainrot-source.sha"), "utf8")).trim(),
          sha,
        );
        assert.equal(git("-C", cwd, "rev-parse", "HEAD"), sha);
        assert.equal(
          git("-C", cwd, "ls-files", "--stage", "executable").split(" ")[0],
          "100755",
        );
      }
      if (
        ![
          "success",
          "cache-success",
          "cache-stale",
          "cache-packed-success",
          "sparse-cold",
          "sparse-cache",
        ].includes(mode)
      )
        await assert.rejects(
          access(join(cwd, "data-marker")),
          "Unverified source must not generate fixtures",
        );
      console.log(`Source snapshot: ${mode} enforced`);
    } finally {
      server.stop(true);
    }
  }
} finally {
  await rm(root, { recursive: true, force: true });
}
