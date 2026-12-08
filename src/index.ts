#!/usr/bin/env node

import { Command } from "commander";
import { utilityCommand } from "./commands/utility.js";

const program = new Command();

program.name("emp").description("Unified Public CLI").version("0.1.0");

program.addCommand(utilityCommand);

program.parseAsync().catch((error) => {
  console.error(error.message ?? error);
  process.exitCode = 1;
});
