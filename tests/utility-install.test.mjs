import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const firstZip = "UEsDBBQAAAAIAA19iF0AFsVSDQAAAAsAAAANAAAAYmluL2hlbGxvLnR4dCtLLSrOzM9TyM9LBQBQSwECFAAUAAAACAANfYhdABbFUg0AAAALAAAADQAAAAAAAAAAAAAAgAEAAAAAYmluL2hlbGxvLnR4dFBLBQYAAAAAAQABADsAAAA4AAAAAAA=";
const windowsZip = "UEsDBBQAAAAIAA19iF0AFsVSDQAAAAsAAAANAAAAYmluXGhlbGxvLnR4dCtLLSrOzM9TyM9LBQBQSwECFAAUAAAACAANfYhdABbFUg0AAAALAAAADQAAAAAAAAAAAAAAgAEAAAAAYmluXGhlbGxvLnR4dFBLBQYAAAAAAQABADsAAAA4AAAAAAA=";
const secondZip = "UEsDBBQAAAAIAA19iF2XGmM5DQAAAAsAAAANAAAAYmluL2hlbGxvLnR4dCtLLSrOzM9TKCnPBwBQSwECFAAUAAAACAANfYhdlxpjOQ0AAAALAAAADQAAAAAAAAAAAAAAgAEAAAAAYmluL2hlbGxvLnR4dFBLBQYAAAAAAQABADsAAAA4AAAAAAA=";
const unsafeZip = "UEsDBBQAAAAIAA19iF1uA8/yCAAAAAYAAAANAAAALi4vdW5zYWZlLnR4dCvNK05MSwUAUEsBAhQAFAAAAAgADX2IXW4Dz/IIAAAABgAAAA0AAAAAAAAAAAAAAIABAAAAAC4uL3Vuc2FmZS50eHRQSwUGAAAAAAEAAQA7AAAAMwAAAAAA";
const registryUrl = "https://raw.githubusercontent.com/leecmn20-em/utility-factory/main/registry.json";
const assetUrl = "https://github.com/leecmn20-em/utility-factory/releases/download/hello-tool-v0.1.0/hello-tool.zip";
const cli = fileURLToPath(new URL("../dist/index.js", import.meta.url));

async function createProject(t) {
  const root = await mkdtemp(join(tmpdir(), "portal-install-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cwd = join(root, "project");
  await mkdir(cwd);
  return { root, cwd };
}

function install(cwd, { archive = firstZip, metadata = {}, args = [], env = {}, answer } = {}) {
  const registry = {
    "hello-tool": {
      version: "0.1.0",
      description: "Utility Factory test application",
      url: assetUrl,
      sha256: createHash("sha256").update(Buffer.from(archive, "base64")).digest("hex"),
      installDirectory: ".hello-assets",
      ...metadata,
    },
  };
  const preload = `
    ${answer === undefined ? "" : `
      Object.defineProperty(process.stdin, "isTTY", { value: true });
      Object.defineProperty(process.stderr, "isTTY", { value: true });
    `}
    globalThis.fetch = async (url) => {
      if (String(url) === ${JSON.stringify(registryUrl)}) {
        return Response.json(${JSON.stringify(registry)});
      }
      if (String(url) === ${JSON.stringify(assetUrl)}) {
        return new Response(Buffer.from(${JSON.stringify(archive)}, "base64"));
      }
      throw new Error("Unexpected request: " + url);
    };
  `;
  return spawnSync(
    process.execPath,
    ["--import", `data:text/javascript,${encodeURIComponent(preload)}`, cli,
      "utility", "install", "hello-tool", ...args],
    { cwd, env: { ...process.env, ...env }, encoding: "utf8", input: answer, timeout: 5000 },
  );
}

function readVersions(cwd, args, env) {
  const preload = "globalThis.fetch = () => { throw new Error('Version lookup must work offline'); };";
  return spawnSync(
    process.execPath,
    ["--import", `data:text/javascript,${encodeURIComponent(preload)}`, cli, ...args],
    { cwd, env: { ...process.env, ...env }, encoding: "utf8", timeout: 5000 },
  );
}

test("local install extracts a Windows ZIP into the registry directory under cwd", async (t) => {
  const { cwd } = await createProject(t);
  const metadata = { entryPoint: "bin/hello.txt", runtime: "Example runtime" };
  const result = install(cwd, { archive: windowsZip, metadata });
  const entry = join(cwd, ".hello-assets", "bin", "hello.txt");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await readFile(entry, "utf8"), "version one");
  assert.ok(result.stdout.includes(entry));
  assert.match(result.stdout, /Runtime: Example runtime/);
  assert.match(install(cwd, { archive: windowsZip, metadata }).stdout, /Already installed/);
});

test("global install uses the user data root and defaults to a dot-prefixed name", async (t) => {
  const { root, cwd } = await createProject(t);
  const data = join(root, "user-data");
  const result = install(cwd, {
    args: ["-g"],
    metadata: { installDirectory: undefined },
    env: { LOCALAPPDATA: data, XDG_DATA_HOME: data },
  });
  assert.equal(result.status, 0, result.stderr);
  const entry = join(data, "emp", "utilities", ".hello-tool", "bin", "hello.txt");
  assert.equal(await readFile(entry, "utf8"), "version one");
  assert.deepEqual(await readdir(cwd), []);
});

test("utility --version lists active local and global receipts and -v can filter by name", async (t) => {
  const { root, cwd } = await createProject(t);
  const data = join(root, "user-data");
  const env = { LOCALAPPDATA: data, XDG_DATA_HOME: data };

  assert.equal(install(cwd).status, 0);
  assert.equal(install(cwd, { args: ["-g"], env, metadata: { version: "0.2.0" } }).status, 0);

  const receipt = await readFile(join(cwd, ".hello-assets", ".emp-install.json"), "utf8");
  const backup = join(cwd, ".emp-install-backup-example");
  await mkdir(backup);
  await writeFile(join(backup, ".emp-install.json"), receipt);
  const other = join(cwd, ".another-folder");
  await mkdir(other);
  await writeFile(join(other, ".emp-install.json"), JSON.stringify({
    ...JSON.parse(receipt), name: "another-tool", version: "1.2.3",
  }));

  const all = readVersions(cwd, ["utility", "--version"], env);
  assert.equal(all.status, 0, all.stderr);
  assert.deepEqual(all.stdout.trim().split(/\r?\n/).sort(), [
    "another-tool 1.2.3 (local)",
    "hello-tool 0.1.0 (local)",
    "hello-tool 0.2.0 (global)",
  ]);

  const named = readVersions(cwd, ["utility", "-v", "hello-tool"], env);
  assert.equal(named.status, 0, named.stderr);
  assert.deepEqual(named.stdout.trim().split(/\r?\n/), [
    "hello-tool 0.1.0 (local)",
    "hello-tool 0.2.0 (global)",
  ]);
});

test("utility --version distinguishes an empty installation list from a missing name", async (t) => {
  const { root, cwd } = await createProject(t);
  const data = join(root, "user-data");
  const env = { LOCALAPPDATA: data, XDG_DATA_HOME: data };

  const all = readVersions(cwd, ["utility", "--version"], env);
  assert.equal(all.status, 0, all.stderr);
  assert.match(all.stdout, /No utilities installed/);

  const named = readVersions(cwd, ["utility", "--version", "missing-tool"], env);
  assert.equal(named.status, 1);
  assert.match(named.stderr, /Utility not installed: missing-tool/);

  const portal = readVersions(cwd, ["--version"], env);
  const { version } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(portal.status, 0, portal.stderr);
  assert.equal(portal.stdout.trim(), version);
});

test("an update keeps the current version until the archive passes verification", async (t) => {
  const { cwd } = await createProject(t);
  const entry = join(cwd, ".hello-assets", "bin", "hello.txt");
  const initial = install(cwd);
  assert.equal(initial.status, 0, initial.stderr);
  assert.match(initial.stdout, /^Installed hello-tool 0\.1\.0\b/m);
  const rejected = install(cwd, {
    archive: secondZip,
    metadata: { version: "0.2.0", sha256: "0".repeat(64) },
  });
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /SHA-256 mismatch/);
  assert.equal(await readFile(entry, "utf8"), "version one");

  const updated = install(cwd, { archive: secondZip, metadata: { version: "0.2.0" } });
  assert.equal(updated.status, 0, updated.stderr);
  assert.match(updated.stdout, /^Updated hello-tool from 0\.1\.0 to 0\.2\.0\b/m);
  assert.equal(await readFile(entry, "utf8"), "version two");

  const reinstalled = install(cwd, { archive: firstZip, metadata: { version: "0.2.0" } });
  assert.equal(reinstalled.status, 0, reinstalled.stderr);
  assert.match(reinstalled.stdout, /^Reinstalled hello-tool 0\.2\.0\b/m);
  assert.equal(await readFile(entry, "utf8"), "version one");
});

test("a non-interactive update reports local changes and preserves the installation", async (t) => {
  const { cwd } = await createProject(t);
  const target = join(cwd, ".hello-assets");
  const entry = join(target, "bin", "hello.txt");
  assert.equal(install(cwd).status, 0);
  await writeFile(entry, "edited file");
  await writeFile(join(target, "notes.txt"), "my notes");

  const result = install(cwd, { archive: secondZip, metadata: { version: "0.2.0" } });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Modified: "bin\/hello\.txt"/);
  assert.match(result.stderr, /Added: "notes\.txt"/);
  assert.match(result.stderr, /interactive terminal/);
  assert.equal(await readFile(entry, "utf8"), "edited file");
  assert.equal(await readFile(join(target, "notes.txt"), "utf8"), "my notes");
});

test("a dirty update defaults to cancellation and backs up changes after confirmation", async (t) => {
  const { cwd } = await createProject(t);
  const target = join(cwd, ".hello-assets");
  const entry = join(target, "bin", "hello.txt");
  assert.equal(install(cwd).status, 0);
  await writeFile(entry, "edited file");

  const update = { archive: secondZip, metadata: { version: "0.2.0" } };
  const declined = install(cwd, { ...update, answer: "\n" });
  assert.equal(declined.status, 1, declined.stderr);
  assert.match(declined.stderr, /\[y\/N\]/);
  assert.match(declined.stderr, /Update canceled/);
  assert.equal(await readFile(entry, "utf8"), "edited file");
  assert.deepEqual(await readdir(cwd), [".hello-assets"]);

  const confirmed = install(cwd, { ...update, answer: "y\n" });
  assert.equal(confirmed.status, 0, confirmed.stderr);
  const backup = confirmed.stdout.match(/^Backup: (.+)$/m)?.[1];
  assert.ok(backup, confirmed.stdout);
  assert.equal(await readFile(join(backup, "bin", "hello.txt"), "utf8"), "edited file");
  assert.equal(await readFile(entry, "utf8"), "version two");
});

test("an update explains when its previous file hashes cannot be checked", async (t) => {
  const { cwd } = await createProject(t);
  assert.equal(install(cwd).status, 0);
  const target = join(cwd, ".hello-assets");
  const receiptPath = join(target, ".emp-install.json");
  const receipt = JSON.parse(await readFile(receiptPath, "utf8"));
  delete receipt.entries;
  await writeFile(receiptPath, JSON.stringify(receipt));

  const update = install(cwd, { archive: secondZip, metadata: { version: "0.2.0" } });
  assert.equal(update.status, 1);
  assert.match(update.stderr, /Cannot verify local changes.*file hashes/i);
  assert.equal(await readFile(join(target, "bin", "hello.txt"), "utf8"), "version one");
});

test("install leaves existing folders without a matching receipt alone", async (t) => {
  const { cwd } = await createProject(t);
  const target = join(cwd, ".hello-assets");
  await mkdir(target);
  await writeFile(join(target, "keep.txt"), "my files");

  const result = install(cwd);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /not managed by Portal/);
  assert.equal(await readFile(join(target, "keep.txt"), "utf8"), "my files");
});

test("install rejects unsafe paths and leaves the project untouched", async (t) => {
  const { root, cwd } = await createProject(t);
  const invalidDirectory = install(cwd, { metadata: { installDirectory: "../outside" } });
  assert.equal(invalidDirectory.status, 1);
  assert.match(invalidDirectory.stderr, /Invalid installDirectory/);
  const invalidArchive = install(cwd, { archive: unsafeZip });
  assert.equal(invalidArchive.status, 1);
  assert.match(invalidArchive.stderr, /invalid relative path|Invalid ZIP entry/);
  assert.deepEqual(await readdir(root), ["project"]);
  assert.deepEqual(await readdir(cwd), []);
});

test("install explains missing checksums on older registry entries", async (t) => {
  const { cwd } = await createProject(t);
  const result = install(cwd, { metadata: { sha256: undefined } });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /missing a valid SHA-256 checksum/);
  assert.deepEqual(await readdir(cwd), []);
});
