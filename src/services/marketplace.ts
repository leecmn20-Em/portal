import { config } from "../config.js";

interface MarketplacePlugin {
  name: string;
  category?: string;
  source: {
    source: string;
    path?: string;
  };
}

interface Marketplace {
  name: string;
  plugins: MarketplacePlugin[];
}

interface PluginManifest {
  version: string;
  description: string;
  extensions?: {
    "com.openai"?: {
      requires_local_executor?: boolean;
      interface?: {
        displayName?: string;
        shortDescription?: string;
        longDescription?: string;
        defaultPrompt?: string[];
      };
    };
  };
}

const { repository, branch } = config.agent;
const jsonRoot = `https://raw.githubusercontent.com/${repository}/${branch}/`;

async function fetchAgentJson<T>(path: string): Promise<T> {
  const response = await fetch(jsonRoot + path);
  if (!response.ok) {
    throw new Error(`Agent Factory request failed (${response.status}): ${path}`);
  }

  return (await response.json()) as T;
}

export async function getMarketplace(): Promise<Marketplace> {
  const marketplace = await fetchAgentJson<Marketplace>(
    ".agents/plugins/marketplace.json",
  );
  if (typeof marketplace?.name !== "string" || !Array.isArray(marketplace.plugins)) {
    throw new Error("Invalid Agent Factory marketplace");
  }

  return marketplace;
}

export async function getAgentPlugin(plugin: MarketplacePlugin) {
  if (plugin.source?.source !== "local" || typeof plugin.source.path !== "string") {
    throw new Error(`Unsupported Agent Factory plugin source: ${plugin.name}`);
  }

  const segments = plugin.source.path.replace(/^\.\//, "").split("/");
  if (segments.some((segment) => !segment || segment === "." || segment === "..")) {
    throw new Error(`Invalid Agent Factory plugin path: ${plugin.name}`);
  }

  const path = segments.map(encodeURIComponent).join("/");
  const manifest = await fetchAgentJson<PluginManifest>(`${path}/plugin.json`);
  if (typeof manifest?.version !== "string" || typeof manifest.description !== "string") {
    throw new Error(`Invalid Agent Factory plugin manifest: ${plugin.name}`);
  }

  return {
    ...manifest,
    url: `https://github.com/${repository}/tree/${branch}/${path}`,
  };
}
