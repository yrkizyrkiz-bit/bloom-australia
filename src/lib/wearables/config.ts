/**
 * Whether device connections are switched on, and where the aggregator lives.
 *
 * Everything hangs off one server-side key, JUNCTION_API_KEY. Its prefix says
 * which environment and region it belongs to, so there is no second setting
 * to get out of step with it. With no key, the feature is off everywhere.
 */

export type JunctionEnvironment = "sandbox" | "production";
export type JunctionRegion = "us" | "eu";

export interface JunctionConfig {
  apiKey: string;
  environment: JunctionEnvironment;
  region: JunctionRegion;
  baseUrl: string;
}

const KEY_PATTERN = /^(sk|pk)_(us|eu)_[A-Za-z0-9_-]{8,}$/;

const BASE_URL: Record<JunctionEnvironment, Record<JunctionRegion, string>> = {
  production: {
    us: "https://api.us.junction.com",
    eu: "https://api.eu.junction.com",
  },
  sandbox: {
    us: "https://api.sandbox.us.junction.com",
    eu: "https://api.sandbox.eu.junction.com",
  },
};

/** Read the aggregator settings from a key, or null when the key is not usable. */
export function resolveJunctionConfig(rawKey: string | null | undefined): JunctionConfig | null {
  const apiKey = rawKey?.trim();
  if (!apiKey) return null;
  const match = KEY_PATTERN.exec(apiKey);
  if (!match) return null;
  const environment: JunctionEnvironment = match[1] === "sk" ? "sandbox" : "production";
  const region = match[2] as JunctionRegion;
  return { apiKey, environment, region, baseUrl: BASE_URL[environment][region] };
}

export function getJunctionConfig(): JunctionConfig | null {
  return resolveJunctionConfig(process.env.JUNCTION_API_KEY);
}

export function isWearablesConfigured(): boolean {
  return getJunctionConfig() !== null;
}
