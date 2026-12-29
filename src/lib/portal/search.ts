/**
 * Search across the member portal: pages, biomarkers and services.
 *
 * Everything searched here is already in the browser (the navigation model
 * and the biomarker catalogue), so searching sends nothing to the server and
 * never includes a member's results or messages.
 */
import {
  HEALTH_TABS,
  MEMBER_ROUTES,
  ORGAN_PAGES,
  PROFILE_ITEMS,
  biomarkerRoute,
  isNavItemVisible,
  organRoute,
  SECONDARY_ITEMS,
  SIDEBAR_ITEMS,
  visibleReportsTabs,
  type NavAccess,
} from "./navigation";

export type SearchGroup = "pages" | "biomarkers" | "services";

export const SEARCH_GROUP_LABEL: Record<SearchGroup, string> = {
  pages: "Pages",
  biomarkers: "Biomarkers",
  services: "The Clinic",
};

export const SEARCH_GROUP_ORDER: readonly SearchGroup[] = ["pages", "biomarkers", "services"];

export interface SearchEntry {
  id: string;
  group: SearchGroup;
  title: string;
  /** Second line: a plain-language name or short description. */
  subtitle?: string;
  href: string;
  /** Extra words that should find this entry (codes, synonyms). */
  keywords?: string[];
}

export interface SearchableMarker {
  id: string;
  name: string;
  shortName?: string | null;
  /** Everyday name, e.g. "Sugar in your blood". */
  commonName?: string | null;
  /** Spelled-out name when `name` is an abbreviation, e.g. TSH. */
  fullName?: string | null;
}

export interface SearchableService {
  id: string;
  label: string;
  description?: string | null;
  href: string;
}

export interface SearchIndexInput {
  access: NavAccess;
  markers?: readonly SearchableMarker[];
  services?: readonly SearchableService[];
}

/** Lower-case, accents removed, punctuation turned into spaces. */
export function normaliseSearchText(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Other words a member might type for a page. */
const PAGE_KEYWORDS: Partial<Record<string, string[]>> = {
  overview: ["overview", "dashboard", "scores"],
  reports: ["reports", "insights"],
  plans: ["plans", "goals", "health goals"],
  services: ["services", "clinic", "the clinic"],
  timeline: ["timeline", "appointments", "bookings", "calendar", "upcoming", "schedule", "consultation"],
  wearables: ["watch", "devices", "steps", "sleep", "heart rate", "fitness tracker"],
  reminders: ["reminder", "alerts", "due", "upcoming"],
  refer: ["invite", "share", "referral", "friend link"],
};

export function buildSearchIndex(input: SearchIndexInput): SearchEntry[] {
  const { access } = input;
  const entries: SearchEntry[] = [];

  for (const item of [...SIDEBAR_ITEMS, ...SECONDARY_ITEMS]) {
    if (!isNavItemVisible(item, access)) continue;
    entries.push({
      id: `page:${item.id}`,
      group: "pages",
      title: item.label,
      subtitle: item.description,
      href: item.href,
      keywords: PAGE_KEYWORDS[item.id],
    });
  }

  if (access.hasHealthResults) {
    for (const tab of HEALTH_TABS) {
      entries.push({
        id: `page:health-${tab.id}`,
        group: "pages",
        title: tab.label,
        subtitle: "Health",
        href: tab.href,
        keywords:
          tab.id === "records"
            ? ["test records", "lab results", "pathology", "download", "upload"]
            : undefined,
      });
    }
    for (const organ of ORGAN_PAGES) {
      if (!organ.listed) continue;
      entries.push({
        id: `page:organ-${organ.slug}`,
        group: "pages",
        title: organ.label,
        subtitle: "Health, Organs",
        href: organRoute(organ.slug),
      });
    }
  }

  for (const tab of visibleReportsTabs(access)) {
    // The Reports page itself is already listed with the sidebar destinations.
    if (tab.href === MEMBER_ROUTES.reports) continue;
    entries.push({
      id: `page:reports-${tab.id}`,
      group: "pages",
      title: tab.label,
      subtitle: "Insights",
      href: tab.href,
      keywords:
        tab.id === "trends"
          ? ["history", "test history", "compare tests"]
          : tab.id === "whole-health"
            ? ["whole health", "whole body", "health areas", "cardiovascular", "frailty"]
            : tab.id === "dexa"
              ? ["body composition", "dexa", "fat mass", "visceral fat", "bone density", "muscle"]
              : tab.id === "vo2"
                ? ["vo2 max", "vo2", "fitness", "thresholds", "training zones", "physical assessment"]
                : undefined,
    });
  }

  for (const item of PROFILE_ITEMS) {
    entries.push({
      id: `page:profile-${item.id}`,
      group: "pages",
      title: item.label,
      href: item.href,
      keywords:
        item.id === "settings"
          ? ["profile", "password", "preferences", "notifications", "overview", "portal", "light", "dark"]
          : item.id === "billing"
            ? ["payment", "invoice", "membership", "card"]
            : ["inbox", "chat"],
    });
  }

  if (access.hasHealthResults) {
    const seen = new Set<string>();
    for (const marker of input.markers ?? []) {
      if (!marker.id || seen.has(marker.id)) continue;
      seen.add(marker.id);
      const fullName = marker.fullName?.trim();
      const spelledOut =
        fullName && normaliseSearchText(fullName) !== normaliseSearchText(marker.name)
          ? fullName
          : undefined;
      // The everyday name where there is one, otherwise the spelled-out name.
      const subtitle = marker.commonName?.trim() || spelledOut;
      const keywords = [marker.id.replace(/_/g, " ")];
      if (marker.shortName && marker.shortName !== marker.name) keywords.push(marker.shortName);
      if (spelledOut) keywords.push(spelledOut);
      entries.push({
        id: `marker:${marker.id}`,
        group: "biomarkers",
        title: marker.name,
        subtitle,
        href: biomarkerRoute(marker.id),
        keywords,
      });
    }
  }

  const seenServices = new Set<string>();
  for (const service of input.services ?? []) {
    if (!service.id || seenServices.has(service.id)) continue;
    seenServices.add(service.id);
    entries.push({
      id: `service:${service.id}`,
      group: "services",
      title: service.label,
      subtitle: service.description?.trim() || undefined,
      href: service.href,
    });
  }

  return entries;
}

/** How well one query word matches a piece of text. 0 means no match. */
function wordScore(haystack: string, word: string): number {
  if (!haystack || !word) return 0;
  if (haystack === word) return 100;
  if (haystack.startsWith(word)) return 80;
  if (haystack.includes(` ${word}`)) return 60;
  if (haystack.includes(word)) return 30;
  return 0;
}

function entryScore(entry: SearchEntry, words: string[]): number {
  const title = normaliseSearchText(entry.title);
  const subtitle = normaliseSearchText(entry.subtitle);
  const keywords = (entry.keywords ?? []).map(normaliseSearchText);

  let total = 0;
  for (const word of words) {
    const best = Math.max(
      wordScore(title, word),
      // A match outside the title counts for less than the same match in it.
      ...keywords.map((keyword) => wordScore(keyword, word) * 0.8),
      wordScore(subtitle, word) * 0.5
    );
    if (best <= 0) return 0; // every word of the query must match somewhere
    total += best;
  }
  return total / words.length;
}

export interface SearchResult extends SearchEntry {
  score: number;
}

export const DEFAULT_SEARCH_LIMIT = 12;

/**
 * Entries matching every word of the query, best first. An empty query
 * returns nothing: the caller decides what to show before the member types.
 */
export function searchPortal(
  index: readonly SearchEntry[],
  query: string | null | undefined,
  limit: number = DEFAULT_SEARCH_LIMIT
): SearchResult[] {
  const words = normaliseSearchText(query).split(" ").filter(Boolean);
  if (words.length === 0 || limit <= 0) return [];

  const results: SearchResult[] = [];
  for (const entry of index) {
    const score = entryScore(entry, words);
    if (score > 0) results.push({ ...entry, score });
  }

  results.sort(
    (a, b) =>
      b.score - a.score ||
      SEARCH_GROUP_ORDER.indexOf(a.group) - SEARCH_GROUP_ORDER.indexOf(b.group) ||
      a.title.localeCompare(b.title)
  );
  return results.slice(0, limit);
}

/** Results arranged under their group headings, groups in a fixed order. */
export function groupSearchResults(
  results: readonly SearchResult[]
): Array<{ group: SearchGroup; label: string; results: SearchResult[] }> {
  return SEARCH_GROUP_ORDER.map((group) => ({
    group,
    label: SEARCH_GROUP_LABEL[group],
    results: results.filter((result) => result.group === group),
  })).filter((section) => section.results.length > 0);
}
