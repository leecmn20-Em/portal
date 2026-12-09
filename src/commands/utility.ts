import { once } from "node:events";
import { createInterface } from "node:readline/promises";
import { Command } from "commander";
import { getRegistry } from "../services/registry.js";
import { getInstalledUtilities, installUtility } from "../services/utility-install.js";

async function getUtility(name: string) {
  const registry = await getRegistry();
  if (!Object.hasOwn(registry, name)) {
    throw new Error(`Utility not found: ${name}`);
  }

  return registry[name];
}

async function confirmUpdate(changes: string[] | undefined) {
  if (changes) {
    console.error("Local changes detected in the installation directory.");
    for (const change of changes) {
      console.error(`  ${change}`);
    }
  } else {
    console.error("Cannot verify local changes because the installation record has missing or invalid file hashes.");
  }

  if (!process.stdin.isTTY || !process.stderr.isTTY) {
    console.error("Run the update in an interactive terminal to confirm it.");
    return false;
  }

  const prompt = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const closed = once(prompt, "close").then(() => "");
    const answer = await Promise.race([
      prompt.question("Back up the existing installation and continue? [y/N] "),
      closed,
    ]);
    return /^y(?:es)?$/i.test(answer.trim());
  } finally {
    prompt.close();
  }
}

export const utilityCommand = new Command("utility")
  .description("Manage utilities")
  .enablePositionalOptions()
  .option("-v, --version [name]", "Show installed utility versions")
  .hook("preSubcommand", (command) => {
    if (command.getOptionValue("version") !== undefined) {
      command.error("error: --version cannot be combined with a subcommand");
    }
  })
  .action(async ({ version: versionOption }: { version?: string | true }) => {
    if (versionOption === undefined) {
      utilityCommand.help({ error: true });
    }

    const installed = await getInstalledUtilities();
    const requestedName = typeof versionOption === "string" ? versionOption : undefined;
    const matches = requestedName === undefined
      ? installed
      : installed.filter((utility) => utility.name === requestedName);
    if (!matches.length) {
      if (requestedName !== undefined) {
        throw new Error(`Utility not installed: ${requestedName}`);
      }
      console.log("No utilities installed.");
      return;
    }
    for (const { name, version, scope } of matches) {
      console.log(`${name} ${version} (${scope})`);
    }
  });

utilityCommand
  .command("list")
  .description("List available utilities")
  .action(async () => {
    const registry = await getRegistry();

    console.table(registry);
  });

utilityCommand
  .command("info <name>")
  .description("Show utility information")
  .action(async (name: string) => {
    console.log(await getUtility(name));
  });

utilityCommand
  .command("install <name>")
  .description("Install a utility")
  .option("-g, --global", "Install in the current user's global utility directory")
  .action(async (name: string, options: { global?: boolean }) => {
    const utility = await getUtility(name);
    const result = await installUtility(name, utility, options.global ?? false, confirmUpdate);

    if (result.alreadyInstalled) {
      console.log(`Already installed: ${name} ${utility.version}`);
    } else if (result.previousVersion === undefined) {
      console.log(`Installed ${name} ${utility.version}`);
    } else if (result.previousVersion === utility.version) {
      console.log(`Reinstalled ${name} ${utility.version}`);
    } else {
      console.log(`Updated ${name} from ${result.previousVersion} to ${utility.version}`);
    }
    console.log(`Location: ${result.directory}`);
    if (result.backupPath) {
      console.log(`Backup: ${result.backupPath}`);
    }
    if (result.entryPoint) {
      console.log(`Entry point: ${result.entryPoint}`);
    }
    if (utility.runtime) {
      console.log(`Runtime: ${utility.runtime}`);
    }
  });
