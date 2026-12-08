import { config } from "../config.js";

export interface Utility {
  version: string;
  description: string;
  url: string;
  sha256?: string;
  installDirectory?: string;
  platform?: string;
  arch?: string;
  entryPoint?: string;
  runtime?: string;
}

export type Registry = Record<string, Utility>;

export async function getRegistry(): Promise<Registry> {
  const response = await fetch(config.utility.registry);

  if (!response.ok) {
    throw new Error(`Registry request failed: ${response.status}`);
  }

  return (await response.json()) as Registry;
}
