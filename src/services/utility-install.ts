import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { lstat, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative } from "node:path";
import { pipeline } from "node:stream/promises";
import yauzl from "yauzl";
import type { Utility } from "./registry.js";

interface InstallReceipt {
  name: string;
  version: string;
  sha256: string;
  entries?: InstallEntries;
}

type InstallEntries = Record<string, string | null>;

const receiptName = ".emp-install.json";
const stagingPrefix = ".emp-install-";
const sha256Pattern = /^[0-9a-f]{64}$/i;
const windowsDevice = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$)$/i;

function isFileName(name: unknown): name is string {
  return (
    typeof name === "string" &&
    name.length > 0 &&
    !/[<>:"/\\|?*\u0000-\u001f]/.test(name) &&
    !/[. ]$/.test(name) &&
    !windowsDevice.test(name.split(".")[0].trim())
  );
}

function getRelativePath(value: string, label: string): string[] {
  const parts = typeof value === "string" ? value.split("/") : [];
  if (!parts.length || !parts.every(isFileName)) {
    throw new Error(`Invalid ${label}: ${value}`);
  }
  return parts;
}

function getGlobalRoot(): string {
  const dataDirectory = process.platform === "win32"
    ? process.env.LOCALAPPDATA
    : process.env.XDG_DATA_HOME;
  if (dataDirectory && isAbsolute(dataDirectory)) {
    return join(dataDirectory, "emp", "utilities");
  }

  const home = homedir();
  if (!isAbsolute(home)) {
    throw new Error("Could not resolve the current user's home directory");
  }
  switch (process.platform) {
    case "win32":
      return join(home, "AppData", "Local", "emp", "utilities");
    case "darwin":
      return join(home, "Library", "Application Support", "emp", "utilities");
    default:
      return join(home, ".local", "share", "emp", "utilities");
  }
}

async function statIfExists(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
}

async function readInstallReceipt(directory: string): Promise<InstallReceipt | undefined> {
  const receiptPath = join(directory, receiptName);
  if (!(await statIfExists(receiptPath))?.isFile()) {
    return;
  }

  try {
    const receipt = JSON.parse(await readFile(receiptPath, "utf8")) as InstallReceipt | null;
    if (
      typeof receipt?.name === "string" && typeof receipt.version === "string" &&
      typeof receipt.sha256 === "string" && sha256Pattern.test(receipt.sha256)
    ) {
      return receipt;
    }
  } catch (error) {
    if (!(error instanceof SyntaxError) && (error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
}

async function readReceipt(directory: string, name: string): Promise<InstallReceipt | undefined> {
  const target = await statIfExists(directory);
  if (!target) {
    return;
  }

  const receipt = target.isDirectory() ? await readInstallReceipt(directory) : undefined;
  if (receipt?.name === name) {
    return receipt;
  }

  throw new Error(`Install path is not managed by Portal for ${name}: ${directory}`);
}

export async function getInstalledUtilities() {
  const localRoot = process.cwd();
  const globalRoot = getGlobalRoot();
  const roots = [{ directory: globalRoot, scope: "global" }];
  if (relative(localRoot, globalRoot) !== "") {
    roots.unshift({ directory: localRoot, scope: "local" });
  }

  const installed: { name: string; version: string; scope: string }[] = [];
  for (const { directory, scope } of roots) {
    const entries = await readdir(directory, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.toLowerCase().startsWith(stagingPrefix)) {
        continue;
      }
      const receipt = await readInstallReceipt(join(directory, entry.name)).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "EACCES" && error.code !== "EPERM") throw error;
      });
      if (receipt) {
        const { name, version } = receipt;
        installed.push({ name, version, scope });
      }
    }
  }
  return installed;
}

async function downloadZip(url: URL, archivePath: string, sha256: string) {
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`Utility download failed: HTTP ${response.status}`);
  }

  await pipeline(response.body, createWriteStream(archivePath, { flags: "wx" }));
  if (await hashFile(archivePath) !== sha256) {
    throw new Error("Utility ZIP SHA-256 mismatch");
  }
}

async function hashFile(path: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk);
  }
  return hash.digest("hex");
}

async function snapshotInstallation(directory: string): Promise<InstallEntries> {
  const snapshot = new Map<string, string | null>();

  async function visit(parent: string, prefix: string) {
    for (const entry of await readdir(parent, { withFileTypes: true })) {
      const relativePath = prefix + entry.name;
      if (relativePath === receiptName) {
        continue;
      }

      const path = join(parent, entry.name);
      if (entry.isDirectory()) {
        snapshot.set(relativePath, null);
        await visit(path, relativePath + "/");
      } else {
        snapshot.set(relativePath, entry.isFile() ? await hashFile(path) : "special file");
      }
    }
  }

  await visit(directory, "");
  return Object.fromEntries(snapshot);
}

async function getLocalChanges(directory: string, previous: InstallEntries | undefined) {
  if (!previous || typeof previous !== "object" || Array.isArray(previous)) {
    return undefined;
  }
  const hashes = Object.values(previous).filter((hash) => hash !== null);
  if (!hashes.length || !hashes.every((hash) => typeof hash === "string" && sha256Pattern.test(hash))) {
    return undefined;
  }

  const current = await snapshotInstallation(directory);
  const changes: string[] = [];
  for (const [path, hash] of Object.entries(previous)) {
    if (!Object.hasOwn(current, path)) {
      changes.push(`Removed: ${JSON.stringify(path)}`);
    } else if (current[path] !== (hash === null ? null : hash.toLowerCase())) {
      changes.push(`Modified: ${JSON.stringify(path)}`);
    }
  }
  for (const path of Object.keys(current)) {
    if (!Object.hasOwn(previous, path)) {
      changes.push(`Added: ${JSON.stringify(path)}`);
    }
  }
  return changes;
}

async function extractZip(archivePath: string, directory: string) {
  // Normalize backslashes from older Windows archives before validating entry paths.
  const zip = await yauzl.openPromise(archivePath);
  let extractedFile = false;
  try {
    for await (const entry of zip.eachEntry()) {
      const isDirectory = entry.fileName.endsWith("/");
      const name = isDirectory ? entry.fileName.slice(0, -1) : entry.fileName;
      const destination = join(directory, ...getRelativePath(name, "ZIP entry"));
      const mode = entry.externalFileAttributes >>> 16;
      const kind = mode & 0o170000;
      if (kind && kind !== (isDirectory ? 0o040000 : 0o100000)) {
        throw new Error(`Unsupported ZIP entry type: ${entry.fileName}`);
      }
      if (isDirectory) {
        await mkdir(destination, { recursive: true });
        continue;
      }

      await mkdir(dirname(destination), { recursive: true });
      await pipeline(
        await zip.openReadStreamPromise(entry),
        createWriteStream(destination, { flags: "wx", mode: 0o666 | (mode & 0o111) }),
      );
      extractedFile = true;
    }
  } finally {
    zip.close();
  }

  if (!extractedFile) {
    throw new Error("Utility ZIP does not contain any files");
  }
}

export async function installUtility(
  name: string,
  utility: Utility,
  global: boolean,
  confirmUpdate: (changes: string[] | undefined) => Promise<boolean>,
) {
  if (typeof utility.sha256 !== "string" || !sha256Pattern.test(utility.sha256)) {
    throw new Error(`Registry entry for ${name} is missing a valid SHA-256 checksum`);
  }
  if (typeof utility.version !== "string" || !utility.version.trim()) {
    throw new Error(`Invalid version for ${name}`);
  }
  const url = new URL(utility.url);
  if (url.protocol !== "https:") {
    throw new Error(`Install URL must use HTTPS for ${name}`);
  }
  if (
    (utility.platform !== undefined && utility.platform !== process.platform) ||
    (utility.arch !== undefined && utility.arch !== process.arch)
  ) {
    throw new Error(`${name} is unavailable on ${process.platform}/${process.arch}`);
  }

  const folder = utility.installDirectory === undefined ? `.${name}` : utility.installDirectory;
  if (!isFileName(folder) || folder.toLowerCase().startsWith(stagingPrefix)) {
    throw new Error(`Invalid installDirectory for ${name}: ${folder}`);
  }
  const entryParts = utility.entryPoint === undefined ? undefined :
    getRelativePath(utility.entryPoint, "entryPoint");
  const root = global ? getGlobalRoot() : process.cwd();
  const directory = join(root, folder);
  const entryPoint = entryParts && join(directory, ...entryParts);
  const receipt: InstallReceipt = { name, version: utility.version, sha256: utility.sha256.toLowerCase() };

  await mkdir(root, { recursive: true });
  const staging = join(root, `${stagingPrefix}${folder.toLowerCase()}.tmp`);
  try {
    await mkdir(staging, { mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error(`An installation is in progress or left temporary files at ${staging}`);
    }
    throw error;
  }

  let keepStaging = false;
  try {
    const current = await readReceipt(directory, name);
    if (
      current?.version === receipt.version && current.sha256 === receipt.sha256 &&
      (!entryPoint || (await statIfExists(entryPoint))?.isFile())
    ) {
      return { directory, entryPoint, alreadyInstalled: true };
    }

    const archive = join(staging, "package.zip");
    const payload = join(staging, "payload");
    await downloadZip(url, archive, receipt.sha256);
    await mkdir(payload);
    await extractZip(archive, payload);
    if (entryParts && !(await statIfExists(join(payload, ...entryParts)))?.isFile()) {
      throw new Error(`Entry point was not found in the ZIP: ${utility.entryPoint}`);
    }
    receipt.entries = await snapshotInstallation(payload);
    await writeFile(join(payload, receiptName), JSON.stringify(receipt) + "\n", { flag: "wx" });

    let backupPath: string | undefined;
    if (current) {
      const changes = await getLocalChanges(directory, current.entries);
      if (!changes || changes.length > 0) {
        if (!(await confirmUpdate(changes))) {
          throw new Error("Update canceled. The existing installation is unchanged.");
        }
        backupPath = join(root, `${stagingPrefix}backup-${randomUUID()}`);
      }
    }

    const backup = backupPath ?? join(staging, "previous");
    if (current) {
      await rename(directory, backup);
    } else if (await statIfExists(directory)) {
      throw new Error(`Install path already exists: ${directory}`);
    }
    try {
      await rename(payload, directory);
    } catch (error) {
      if (current) {
        try {
          await rename(backup, directory);
        } catch (restoreError) {
          keepStaging = backupPath === undefined;
          throw new Error(`Installation failed. Previous installation is saved at ${backup}`, {
            cause: restoreError,
          });
        }
      }
      throw error;
    }

    return { directory, entryPoint, alreadyInstalled: false, backupPath, previousVersion: current?.version };
  } finally {
    if (!keepStaging) {
      await rm(staging, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}
