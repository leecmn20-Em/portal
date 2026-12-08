import { Command } from "commander";
import { config } from "../config.js";
import { getAgentPlugin, getMarketplace } from "../services/marketplace.js";

export const agentCommand = new Command("agent").description(
  "Browse Agent Factory plugins",
);

agentCommand
  .command("list")
  .description("List available agent plugins")
  .action(async () => {
    const { plugins } = await getMarketplace();
    const rows = await Promise.all(
      plugins.map(async (plugin) => {
        const manifest = await getAgentPlugin(plugin);
        return {
          name: plugin.name,
          description:
            manifest.extensions?.["com.openai"]?.interface?.shortDescription ??
            manifest.description,
          category: plugin.category ?? "",
        };
      }),
    );

    console.table(rows);
  });

agentCommand
  .command("info <name>")
  .description("Show agent plugin information")
  .action(async (name: string) => {
    const marketplace = await getMarketplace();
    const plugin = marketplace.plugins.find((entry) => entry.name === name);
    if (!plugin) {
      throw new Error(`Agent plugin not found: ${name}`);
    }

    const manifest = await getAgentPlugin(plugin);
    const openai = manifest.extensions?.["com.openai"];
    const details = openai?.interface;

    console.log(`${plugin.name} ${manifest.version}`);
    if (details?.displayName && details.displayName !== plugin.name) {
      console.log(details.displayName);
    }
    console.log(details?.longDescription ?? manifest.description);
    if (plugin.category) {
      console.log(`Category: ${plugin.category}`);
    }
    if (openai?.requires_local_executor) {
      console.log("Requires: Local executor");
    }
    if (details?.defaultPrompt?.length) {
      console.log("\nExample prompts");
      for (const prompt of details.defaultPrompt) {
        console.log(`  ${prompt}`);
      }
    }

    const { repository, branch } = config.agent;
    const installId = `${plugin.name}@${marketplace.name}`;
    console.log(`\nSource: ${manifest.url}`);
    console.log("\nInstall with Codex CLI");
    console.log(`  codex plugin marketplace add ${repository} --ref ${branch}`);
    console.log(`  codex plugin add ${installId}`);

    console.log("\nInstall with Claude Code");
    console.log(`  claude plugin marketplace add ${repository}`);
    console.log(`  claude plugin install ${installId}`);
  });
