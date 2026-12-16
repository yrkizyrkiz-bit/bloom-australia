import { google } from "googleapis";

const MEET_SCOPE = "https://www.googleapis.com/auth/meetings.space.settings";

/** The name Meet should show. Google will not accept this on the link, so the portal copies it. */
export function personMeetName(
  person: { firstName?: string | null; lastName?: string | null },
  kind: "doctor" | "member"
): string {
  const name = [person.firstName, person.lastName]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .join(" ");
  if (!name) return kind === "doctor" ? "Doctor" : "Member";
  if (kind === "member") return name;
  return /^dr\.?\s/i.test(name) ? name : `Dr. ${name}`;
}

export function meetingCodeFromUrl(meetUrl: string): string | null {
  try {
    const url = new URL(meetUrl);
    if (url.hostname !== "meet.google.com") return null;
    const parts = url.pathname
      .split("/")
      .filter(Boolean)
      .map((part) => decodeURIComponent(part).toLowerCase());
    const code = parts[0] === "lookup" ? parts[1] : parts[0];
    if (!code || !/^[a-z0-9-]{3,128}$/.test(code)) return null;
    return code;
  } catch {
    return null;
  }
}

export function openMeetPatch(autoRecord: boolean) {
  return {
    config: {
      accessType: "OPEN",
      entryPointAccess: "ALL",
      artifactConfig: {
        recordingConfig: {
          autoRecordingGeneration: autoRecord ? "ON" : "OFF",
        },
      },
    },
  };
}

function clinicCalendarUser(): string | undefined {
  const explicit = process.env.GOOGLE_CALENDAR_IMPERSONATE?.trim();
  if (explicit) return explicit;
  const fallback = process.env.GOOGLE_CALENDAR_FALLBACK_ID?.trim();
  if (fallback?.includes("@")) return fallback;
  return undefined;
}

function publicMeetError(message: string): string {
  const cleaned = message.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "the clinic account");
  if (/unauthorized_client|insufficient authentication scopes|permission_denied|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(cleaned)) {
    return "Google has not allowed the clinic calendar account to change Meet settings yet.";
  }
  return cleaned.slice(0, 240);
}

async function meetToken(): Promise<{ token: string } | { error: string }> {
  if (!process.env.GOOGLE_CALENDAR_CREDENTIALS) {
    return { error: "Google Calendar credentials are not set" };
  }
  try {
    const credentials = JSON.parse(
      Buffer.from(process.env.GOOGLE_CALENDAR_CREDENTIALS, "base64").toString("utf-8")
    ) as { client_email?: string; private_key?: string };
    if (!credentials.client_email || !credentials.private_key) {
      return { error: "Google Calendar credentials are incomplete" };
    }
    const auth = new google.auth.JWT({
      email: credentials.client_email,
      key: credentials.private_key,
      scopes: [MEET_SCOPE],
      subject: clinicCalendarUser(),
    });
    const access = await auth.authorize();
    if (!access.access_token) return { error: "Google did not issue a Meet token" };
    return { token: access.access_token };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google did not authorize Meet settings";
    return { error: publicMeetError(message) };
  }
}

async function meetFetch(path: string, token: string, init?: { method?: string; body?: string }) {
  return fetch(`https://meet.googleapis.com${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: init?.body,
  });
}

async function readMeetError(response: Response): Promise<string> {
  const text = await response.text();
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string; status?: string } };
    const message = parsed.error?.message || parsed.error?.status;
    if (message) return publicMeetError(message);
  } catch {
    // The body was not JSON.
  }
  return `Google Meet returned ${response.status}`;
}

/**
 * Anyone with the link can join by typing a name.
 * Automatic recording is armed here. Google starts it only when the clinic host joins on the web.
 */
export async function configureOpenMeet(
  meetUrl: string,
  options: { autoRecord: boolean }
): Promise<{ ok: boolean; error: string | null }> {
  const code = meetingCodeFromUrl(meetUrl);
  if (!code) return { ok: false, error: "This consultation has no Meet code" };
  const auth = await meetToken();
  if ("error" in auth) return { ok: false, error: auth.error };
  try {
    const lookup = await meetFetch(`/v2/spaces/${encodeURIComponent(code)}`, auth.token);
    if (!lookup.ok) return { ok: false, error: await readMeetError(lookup) };
    const space = (await lookup.json()) as { name?: string };
    if (!space.name?.startsWith("spaces/")) return { ok: false, error: "Google did not return a meeting id" };
    const mask = [
      "config.accessType",
      "config.entryPointAccess",
      "config.artifactConfig.recordingConfig.autoRecordingGeneration",
    ].join(",");
    const patched = await meetFetch(
      `/v2/${space.name}?updateMask=${encodeURIComponent(mask)}`,
      auth.token,
      { method: "PATCH", body: JSON.stringify(openMeetPatch(options.autoRecord)) }
    );
    if (!patched.ok) return { ok: false, error: await readMeetError(patched) };
    return { ok: true, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Meet settings could not be saved";
    return { ok: false, error: publicMeetError(message) };
  }
}
