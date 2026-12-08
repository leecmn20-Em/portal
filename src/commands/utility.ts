import { Command } from "commander";
import { getRegistry } from "../services/registry.js";

export const utilityCommand = new Command("utility").description(
  "Manage utilities",
);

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
    const registry = await getRegistry();
    const utility = registry[name];

    if (!Object.hasOwn(registry, name)) {
      throw new Error(`Utility not found: ${name}`);
    }

    console.log(utility);
  });
