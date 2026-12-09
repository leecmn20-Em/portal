#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { Command } from "commander";
import { agentCommand } from "./commands/agent.js";
import { utilityCommand } from "./commands/utility.js";

const { version } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as { version: string };
const program = new Command();

program.name("em-p").description("Unified Public CLI").enablePositionalOptions().version(version);

program.addCommand(utilityCommand);
program.addCommand(agentCommand);

program.parseAsync().catch((error) => {
  console.error(error.message ?? error);
  process.exitCode = 1;
});
