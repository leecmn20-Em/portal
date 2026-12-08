import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const responses = {
  "/leecmn20-em/agent-factory/main/.agents/plugins/marketplace.json": {
    name: "leecmn20-em-agent-factory",
    plugins: [
      {
        name: "hcr-3a",
        source: { source: "local", path: "./plugins/HCR-3A" },
        category: "Developer Tools",
      },
    ],
  },
  "/leecmn20-em/agent-factory/main/plugins/HCR-3A/plugin.json": {
    name: "hcr-3a",
    version: "0.1.0",
    description: "Rodi scripting from local manuals",
    extensions: {
      "com.openai": {
        interface: { shortDescription: "HCR-3A scripting manual" },
      },
    },
  },
};

const preload = `
  const responses = ${JSON.stringify(responses)};
  globalThis.fetch = async (url) => {
    const pathname = new URL(url).pathname;
    return Object.hasOwn(responses, pathname)
      ? Response.json(responses[pathname])
      : new Response(null, { status: 404 });
  };
`;

function runAgent(...args) {
  return spawnSync(
    process.execPath,
    [
      "--import",
      `data:text/javascript,${encodeURIComponent(preload)}`,
      fileURLToPath(new URL("../dist/index.js", import.meta.url)),
      "agent",
      ...args,
    ],
    { encoding: "utf8" },
  );
}

test("agent list reads descriptions from the declared plugin paths", () => {
  const result = runAgent("list");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /hcr-3a.*HCR-3A scripting manual.*Developer Tools/);
});

test("agent info finds a manifest whose directory differs from its name", () => {
  const result = runAgent("info", "hcr-3a");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /hcr-3a.*0\.1\.0/);
  assert.match(result.stdout, /Rodi scripting from local manuals/);
  assert.match(result.stdout, /codex plugin add hcr-3a@leecmn20-em-agent-factory/);
  assert.match(result.stdout, /Install with Codex CLI[\s\S]*Install with Claude Code/);
  assert.match(result.stdout, /claude plugin marketplace add leecmn20-em\/agent-factory/);
  assert.match(result.stdout, /claude plugin install hcr-3a@leecmn20-em-agent-factory/);
});

test("agent info reports a name absent from the marketplace", () => {
  const result = runAgent("info", "unknown");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Agent plugin not found: unknown/);
});
