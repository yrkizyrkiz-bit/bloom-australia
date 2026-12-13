/**
 * Server-only client for the device aggregator (Junction).
 *
 * Only the handful of calls the Wearables page needs. Every call has a
 * timeout, every identifier that goes into a path is checked first, and the
 * API key never appears in an error or a log line.
 */

import type { JunctionConfig } from "./config";
import { WEARABLE_BRANDS } from "./connect-flow";
import { isTrustedLinkUrl } from "./link-url";
import {
  parseConnectedDevices,
  parseProviderSlug,
  type ActivityRecord,
  type ConnectedDevice,
  type SleepRecord,
} from "./summary";

const TIMEOUT_MS = 10_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Our own member ids: letters, digits, dash and underscore only. */
const CLIENT_USER_ID = /^[A-Za-z0-9_-]{8,64}$/;

export class JunctionError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "JunctionError";
    this.status = status;
  }
}

type Fetcher = typeof fetch;

export interface JunctionClientOptions {
  config: JunctionConfig;
  /** Swapped out in tests. */
  fetcher?: Fetcher;
}

function assertUserId(userId: string): string {
  if (!UUID.test(userId)) throw new JunctionError("Unexpected device account id");
  return userId;
}

export function createJunctionClient({ config, fetcher = fetch }: JunctionClientOptions) {
  async function call(
    method: "GET" | "POST" | "DELETE",
    path: string,
    body?: Record<string, unknown>,
    query?: Record<string, string>
  ): Promise<{ status: number; data: unknown }> {
    const url = new URL(`${config.baseUrl}${path}`);
    for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);

    let response: Response;
    try {
      response = await fetcher(url, {
        method,
        headers: {
          Accept: "application/json",
          "x-vital-api-key": config.apiKey,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new JunctionError("The device service did not respond");
    }

    let data: unknown = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    return { status: response.status, data };
  }

  function userIdFrom(data: unknown): string | null {
    if (!data || typeof data !== "object") return null;
    const record = data as Record<string, unknown>;
    const direct = record.user_id;
    if (typeof direct === "string" && UUID.test(direct)) return direct;
    // "Already exists" answers carry the id inside `detail`.
    const detail = record.detail;
    if (detail && typeof detail === "object") {
      const nested = (detail as Record<string, unknown>).user_id;
      if (typeof nested === "string" && UUID.test(nested)) return nested;
    }
    return null;
  }

  return {
    /** The member's device account id, or null when they have never connected. */
    async findUser(clientUserId: string): Promise<string | null> {
      if (!CLIENT_USER_ID.test(clientUserId)) throw new JunctionError("Unexpected member id");
      const { status, data } = await call("GET", `/v2/user/resolve/${clientUserId}`);
      if (status === 200) return userIdFrom(data);
      if (status === 404 || status === 400 || status === 422) return null;
      throw new JunctionError("Could not look up the device account", status);
    },

    /** The member's device account id, creating the account on first use. */
    async ensureUser(clientUserId: string): Promise<string> {
      if (!CLIENT_USER_ID.test(clientUserId)) throw new JunctionError("Unexpected member id");
      const { status, data } = await call("POST", "/v2/user", { client_user_id: clientUserId });
      const userId = userIdFrom(data);
      if ((status === 200 || status === 201 || status === 400) && userId) return userId;
      throw new JunctionError("Could not set up the device account", status);
    },

    /** Address of the hosted page where the member picks and signs in to a device. */
    async createLinkUrl(userId: string, redirectUrl: string): Promise<string> {
      const { status, data } = await call("POST", "/v2/link/token", {
        user_id: assertUserId(userId),
        redirect_url: redirectUrl,
        on_error: "redirect",
        on_close: "redirect",
        // Wearable brands only; see WEARABLE_BRANDS.
        filter_on_providers: [...WEARABLE_BRANDS],
      });
      const linkUrl =
        data && typeof data === "object" ? (data as Record<string, unknown>).link_web_url : null;
      if (status !== 200 || !isTrustedLinkUrl(linkUrl)) {
        throw new JunctionError("Could not start the device connection", status);
      }
      return linkUrl;
    },

    async listDevices(userId: string): Promise<ConnectedDevice[]> {
      const { status, data } = await call("GET", `/v2/user/providers/${assertUserId(userId)}`);
      if (status !== 200) throw new JunctionError("Could not load connected devices", status);
      return parseConnectedDevices(data);
    },

    async disconnectDevice(userId: string, provider: string): Promise<void> {
      const slug = parseProviderSlug(provider);
      if (!slug) throw new JunctionError("Unexpected device name");
      const { status } = await call("DELETE", `/v2/user/${assertUserId(userId)}/${slug}`);
      // Already gone counts as done.
      if (status !== 200 && status !== 404) {
        throw new JunctionError("Could not disconnect the device", status);
      }
    },

    /**
     * Close the member's device account. The aggregator keeps a member's
     * readings for as long as the account exists, so withdrawing consent
     * closes it. Already gone counts as done.
     */
    async deleteUser(userId: string): Promise<void> {
      const { status } = await call("DELETE", `/v2/user/${assertUserId(userId)}`);
      if (status !== 200 && status !== 404) {
        throw new JunctionError("Could not close the device account", status);
      }
    },

    async activity(userId: string, startDate: string, endDate: string): Promise<ActivityRecord[]> {
      const { status, data } = await call(
        "GET",
        `/v2/summary/activity/${assertUserId(userId)}`,
        undefined,
        { start_date: startDate, end_date: endDate }
      );
      if (status !== 200) throw new JunctionError("Could not load activity", status);
      const list = data && typeof data === "object" ? (data as { activity?: unknown }).activity : null;
      return Array.isArray(list) ? (list as ActivityRecord[]) : [];
    },

    async sleep(userId: string, startDate: string, endDate: string): Promise<SleepRecord[]> {
      const { status, data } = await call(
        "GET",
        `/v2/summary/sleep/${assertUserId(userId)}`,
        undefined,
        { start_date: startDate, end_date: endDate }
      );
      if (status !== 200) throw new JunctionError("Could not load sleep", status);
      const list = data && typeof data === "object" ? (data as { sleep?: unknown }).sleep : null;
      return Array.isArray(list) ? (list as SleepRecord[]) : [];
    },
  };
}

export type JunctionClient = ReturnType<typeof createJunctionClient>;
