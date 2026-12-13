/**
 * "Member since" date for the profile page.
 *
 * Returns null when the join date is missing or unreadable, so the page can
 * say so plainly and never falls back to today's date.
 */
export function formatMemberSince(createdAt: unknown): string | null {
  if (createdAt === null || createdAt === undefined || createdAt === "") return null;
  if (typeof createdAt !== "string" && typeof createdAt !== "number" && !(createdAt instanceof Date)) {
    return null;
  }
  const date = createdAt instanceof Date ? createdAt : new Date(createdAt);
  if (!Number.isFinite(date.getTime())) return null;
  return date.toLocaleDateString("en-AU", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Australia/Sydney",
  });
}
