import { CLINIC_TIMEZONE, isValidTimeZone } from "@/lib/australia-timezone";

export function getDeviceTimeZone(): string {
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidTimeZone(timeZone) ? timeZone : CLINIC_TIMEZONE;
  } catch {
    return CLINIC_TIMEZONE;
  }
}

export function withDeviceTimeZone(url: string): string {
  const timeZone = getDeviceTimeZone();
  const join = url.includes("?") ? "&" : "?";
  return `${url}${join}tz=${encodeURIComponent(timeZone)}`;
}

export function readRequestTimeZone(request: { nextUrl?: { searchParams: URLSearchParams }; headers: Headers; url?: string }): string | null {
  const fromQuery =
    request.nextUrl?.searchParams.get("tz") ??
    (request.url ? new URL(request.url).searchParams.get("tz") : null);
  const fromHeader = request.headers.get("x-timezone");
  const candidate = fromQuery || fromHeader;
  return isValidTimeZone(candidate) ? candidate.trim() : null;
}
