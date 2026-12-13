/**
 * The hand-over to the hosted device sign-in page and the way back.
 *
 * Pure logic with no server imports, so the page and the API route share it.
 */

/**
 * The only brands a member is offered: watches, rings and trackers that
 * supply steps, heart rate or sleep and sign in on the web. Without this list
 * the hosted page also offers glucose monitors, blood-pressure cuffs and
 * nutrition apps, none of which the member has agreed to share.
 *
 * Brands the aggregator account is not set up for are left out by the
 * aggregator itself, so listing one here is harmless until it is switched on.
 */
export const WEARABLE_BRANDS: readonly string[] = [
  "garmin",
  "oura",
  "polar",
  "withings",
  "ultrahuman",
  "eight_sleep",
  "google_health",
  "google_fit",
  "fitbit",
  "whoop_v2",
];

export interface ReturnOriginHeaders {
  origin?: string | null;
  host?: string | null;
  forwardedHost?: string | null;
  forwardedProto?: string | null;
}

const HOST = /^[a-z0-9.-]+(:\d{1,5})?$/i;

function isLocalHost(host: string): boolean {
  const name = host.replace(/:\d+$/, "").toLowerCase();
  return name === "localhost" || name === "127.0.0.1";
}

/**
 * The address the member's browser is actually using, read from the request.
 *
 * The server's own idea of its address is not used: it can be a bind address
 * such as 0.0.0.0 or an internal host, and a member sent back there arrives
 * signed out. The browser's Origin header is believed only when it names the
 * same host the request was sent to. Null means "cannot tell".
 */
export function pickReturnOrigin(headers: ReturnOriginHeaders): string | null {
  const host = (headers.forwardedHost || headers.host || "").trim();
  if (!HOST.test(host) || host.startsWith("0.0.0.0")) return null;

  const origin = headers.origin?.trim();
  if (origin) {
    try {
      const url = new URL(origin);
      const web = url.protocol === "http:" || url.protocol === "https:";
      if (web && url.host.toLowerCase() === host.toLowerCase()) return url.origin;
    } catch {
      // Fall through to the host header.
    }
  }

  const forwarded = (headers.forwardedProto || "").split(",")[0].trim().toLowerCase();
  const proto =
    forwarded === "http" || forwarded === "https" ? forwarded : isLocalHost(host) ? "http" : "https";
  return `${proto}://${host.toLowerCase()}`;
}

/** Marks a return from the hosted sign-in page. */
export const CONNECT_RETURN_PARAM = "connected";

export interface ConnectReturnNotice {
  tone: "success" | "error" | "info" | "quiet";
  message: string;
}

/**
 * What to tell a member who has just come back from the hosted sign-in page,
 * or null when this is an ordinary visit. The hosted page's own error text is
 * never shown: it arrives in the address bar, so anyone could have written it.
 */
export function connectReturnNotice(search: string | null | undefined): ConnectReturnNotice | null {
  const params = new URLSearchParams(search ?? "");
  if (!params.has(CONNECT_RETURN_PARAM)) return null;

  const state = (params.get("state") ?? "").toLowerCase();
  const errorType = (params.get("error_type") ?? "").toLowerCase();

  if (state === "success") {
    return {
      tone: "success",
      message: "Device connected. First readings can take a few hours to arrive.",
    };
  }
  // Closing the page is a choice, not a fault. Say nothing.
  if (errorType === "user_cancelled") return { tone: "quiet", message: "" };
  if (state === "error") {
    return {
      tone: "error",
      message:
        "The device was not connected. Please try again, or message your care team if it keeps happening.",
    };
  }
  return {
    tone: "info",
    message: "Back from connecting a device. New readings can take a few hours to arrive.",
  };
}
