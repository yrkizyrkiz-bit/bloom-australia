/**
 * Member portal navigation: one description of where everything lives.
 *
 * The sidebar, the mobile tab bar, the breadcrumb header, the search box and
 * the redirects from old routes all read this file, so a destination is
 * defined once. Nothing here touches React or the database, which keeps it
 * testable on its own.
 *
 * Program areas (weight management, men's health, women's health) keep their
 * own menus. This file only knows that they sit under Services.
 */
import { dayKeyLabel } from "./date-labels";
import legacyRoutes from "./legacy-routes.json";

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

export const MEMBER_ROUTES = {
  overview: "/dashboard",
  biologicalAge: "/dashboard/biological-age",
  biologicalAgeGoals: "/dashboard/biological-age/goals",

  health: "/dashboard/health",
  biomarkers: "/dashboard/health/biomarkers",
  biomarkerGuide: "/dashboard/health/biomarkers/learn",
  organs: "/dashboard/health/organs",
  dexa: "/dashboard/health/dexa",
  vo2: "/dashboard/health/vo2",
  vald: "/dashboard/health/vald",
  records: "/dashboard/health/records",
  upload: "/dashboard/upload",
  bloodPanel: "/dashboard/blood-panel",
  results: "/dashboard/results",

  reports: "/dashboard/reports",
  trends: "/dashboard/reports/trends",
  wholeHealth: "/dashboard/reports/whole-health",
  dexaReport: "/dashboard/reports/dexa",
  vo2Report: "/dashboard/reports/vo2",
  valdReport: "/dashboard/reports/vald",
  timeline: "/dashboard/timeline",
  timelinePast: "/dashboard/timeline/past",
  journey: "/dashboard/journey",
  plans: "/dashboard/plans",

  services: "/dashboard/services",
  dexaBook: "/dashboard/services/dexa-scan/book",
  vo2Book: "/dashboard/services/vo2-max/book",
  healthCheckRecord: "/dashboard/services/health-check/record",
  consultBook: "/dashboard/consult/book",
  programIntake: "/dashboard/programs",
  supplements: "/dashboard/supplements",
  biomarkerIntake: "/dashboard/biomarkers/quiz",
  organCareIntake: "/dashboard/organ-care/quiz",

  careTeam: "/dashboard/care-team",
  messages: "/dashboard/messages",

  wearables: "/dashboard/wearables",
  reminders: "/dashboard/reminders",
  refer: "/dashboard/refer",

  settings: "/dashboard/settings",
  account: "/dashboard/account",
  billing: "/dashboard/billing",
} as const;

export type OrganSlug = "heart" | "liver" | "kidney" | "thyroid" | "hormones" | "metabolic";

export interface OrganPage {
  slug: OrganSlug;
  label: string;
  /**
   * False while the page is held back from member shortcuts until the next
   * release. Its address still works; search and menus do not offer it.
   */
  listed: boolean;
}

export const ORGAN_PAGES: readonly OrganPage[] = [
  { slug: "heart", label: "Heart", listed: true },
  { slug: "liver", label: "Liver", listed: true },
  { slug: "kidney", label: "Kidney", listed: true },
  { slug: "thyroid", label: "Thyroid", listed: false },
  { slug: "hormones", label: "Hormones", listed: false },
  { slug: "metabolic", label: "Metabolic", listed: false },
];

export function organRoute(slug: OrganSlug): string {
  return `${MEMBER_ROUTES.organs}/${slug}`;
}

/** Link that opens one biomarker's detail drawer on the Biomarkers page. */
export const MARKER_PARAM = "marker";

export function biomarkerRoute(biomarkerId: string): string {
  return `${MEMBER_ROUTES.biomarkers}?${MARKER_PARAM}=${encodeURIComponent(biomarkerId)}`;
}

/* ------------------------------------------------------------------ */
/* Sections                                                            */
/* ------------------------------------------------------------------ */

export type SectionId =
  | "overview"
  | "health"
  | "reports"
  | "timeline"
  | "plans"
  | "services"
  | "care-team"
  | "wearables"
  | "reminders"
  | "refer"
  | "profile";

/**
 * What has to be true before a destination is shown: the member has results
 * access, or device connections are switched on for this site.
 */
export type NavRequirement = "healthResults" | "wearables";

export interface NavItem {
  id: SectionId;
  label: string;
  href: string;
  /** One line shown in search results and the More sheet. */
  description: string;
  requires?: NavRequirement;
}

/** Sidebar destinations, in order. */
export const SIDEBAR_ITEMS: readonly NavItem[] = [
  {
    id: "overview",
    label: "Home",
    href: MEMBER_ROUTES.overview,
    description: "Your scores, what needs attention and next steps",
    requires: "healthResults",
  },
  {
    id: "health",
    label: "Health",
    // Straight to the first tab; /dashboard/health itself forwards there.
    href: MEMBER_ROUTES.biomarkers,
    description: "Biomarkers, organs, scans and test records",
    requires: "healthResults",
  },
  {
    id: "reports",
    label: "Insights",
    href: MEMBER_ROUTES.reports,
    description: "Doctor-reviewed reports on your results",
  },
  {
    id: "timeline",
    label: "Health Journey",
    href: MEMBER_ROUTES.timeline,
    description: "What is coming up and what has happened",
  },
  {
    id: "plans",
    label: "Goals",
    href: MEMBER_ROUTES.plans,
    description: "Your health goals and progress",
  },
  {
    id: "services",
    label: "The Clinic",
    href: MEMBER_ROUTES.services,
    description: "Programs, tests and supplements",
  },
  {
    id: "care-team",
    label: "Care team",
    href: MEMBER_ROUTES.careTeam,
    description: "Messages and help from your care team",
  },
];

/**
 * Destinations below the divider. They are part of the portal but not part of
 * the day-to-day health areas above it.
 */
export const SECONDARY_ITEMS: readonly NavItem[] = [
  {
    id: "wearables",
    label: "Wearables",
    href: MEMBER_ROUTES.wearables,
    description: "Steps, heart rate and sleep from your devices",
    requires: "wearables",
  },
  {
    id: "reminders",
    label: "Reminders",
    href: MEMBER_ROUTES.reminders,
    description: "Upcoming tests, appointments and daily reminders",
  },
  {
    id: "refer",
    label: "Refer a friend",
    href: MEMBER_ROUTES.refer,
    description: "Share Sanative with someone you know",
  },
];

export interface ProfileItem {
  id: "settings" | "billing" | "messages";
  label: string;
  href: string;
}

/** Entries behind the profile button. Sign out is added by the shell. */
export const PROFILE_ITEMS: readonly ProfileItem[] = [
  { id: "settings", label: "Account settings", href: MEMBER_ROUTES.settings },
  { id: "billing", label: "Billing and subscription", href: MEMBER_ROUTES.billing },
  { id: "messages", label: "Messages", href: MEMBER_ROUTES.messages },
];

export interface HealthTab {
  id: "biomarkers" | "organs" | "dexa" | "vo2" | "vald" | "records";
  label: string;
  href: string;
}

/** Tabs inside Health. */
export const HEALTH_TABS: readonly HealthTab[] = [
  { id: "biomarkers", label: "Biomarkers", href: MEMBER_ROUTES.biomarkers },
  { id: "organs", label: "Organs", href: MEMBER_ROUTES.organs },
  { id: "dexa", label: "DEXA", href: MEMBER_ROUTES.dexa },
  { id: "vo2", label: "VO2", href: MEMBER_ROUTES.vo2 },
  { id: "vald", label: "VALD", href: MEMBER_ROUTES.vald },
  { id: "records", label: "Records", href: MEMBER_ROUTES.records },
];

export interface ReportsTab {
  id: "reports" | "whole-health" | "dexa" | "vo2" | "vald" | "trends";
  label: string;
  href: string;
  requires?: NavRequirement;
}

/** Tabs inside Reports. Trends shows results, so it needs results access. */
export const REPORTS_TABS: readonly ReportsTab[] = [
  { id: "reports", label: "Insights", href: MEMBER_ROUTES.reports },
  // Open to every member: it is built from any result on file, not only blood tests.
  { id: "whole-health", label: "Whole health report", href: MEMBER_ROUTES.wholeHealth },
  // Open to every member: a scan is enough, and the page explains itself when there is none.
  { id: "dexa", label: "DEXA report", href: MEMBER_ROUTES.dexaReport },
  // Open to every member: a fitness test is enough, and the page explains itself when there is none.
  { id: "vo2", label: "VO2 report", href: MEMBER_ROUTES.vo2Report },
  // Open to every member: a strength and balance test is enough, and the page explains itself when there is none.
  { id: "vald", label: "VALD report", href: MEMBER_ROUTES.valdReport },
  {
    id: "trends",
    label: "Trends and compare",
    href: MEMBER_ROUTES.trends,
    requires: "healthResults",
  },
];

/* ------------------------------------------------------------------ */
/* Path helpers                                                        */
/* ------------------------------------------------------------------ */

/** Path without query, hash or trailing slash. */
export function normalisePath(path: string | null | undefined): string {
  if (!path) return "";
  const withoutQuery = path.split(/[?#]/, 1)[0] ?? "";
  if (withoutQuery.length > 1 && withoutQuery.endsWith("/")) {
    return withoutQuery.replace(/\/+$/, "") || "/";
  }
  return withoutQuery;
}

function isAtOrUnder(path: string, base: string): boolean {
  return path === base || path.startsWith(`${base}/`);
}

/** The Health tab a path sits under, or null outside the tabbed Health area. */
export function resolveHealthTab(path: string | null | undefined): HealthTab["id"] | null {
  const clean = normalisePath(resolveLegacyRoute(path) ?? path);
  let best: HealthTab | null = null;
  for (const tab of HEALTH_TABS) {
    if (!isAtOrUnder(clean, tab.href)) continue;
    if (!best || tab.href.length > best.href.length) best = tab;
  }
  return best?.id ?? null;
}

/** The Reports tab a path sits under, or null outside Reports. */
export function resolveReportsTab(path: string | null | undefined): ReportsTab["id"] | null {
  const clean = normalisePath(resolveLegacyRoute(path) ?? path);
  let best: ReportsTab | null = null;
  for (const tab of REPORTS_TABS) {
    if (!isAtOrUnder(clean, tab.href)) continue;
    if (!best || tab.href.length > best.href.length) best = tab;
  }
  return best?.id ?? null;
}

/** Program areas that bring their own side menu and mobile menu. */
export const PROGRAM_SHELLS: ReadonlyArray<{ base: string; label: string }> = [
  { base: "/dashboard/weight-management", label: "Weight management" },
  { base: "/dashboard/mens-health", label: "Men's health" },
  { base: "/dashboard/womens-health", label: "Women's health" },
];

export function getProgramShell(path: string | null | undefined) {
  const clean = normalisePath(path);
  return PROGRAM_SHELLS.find((shell) => isAtOrUnder(clean, shell.base)) ?? null;
}

export function isProgramShellRoute(path: string | null | undefined): boolean {
  return getProgramShell(path) !== null;
}

/** Routes each section owns besides its own href. Longest match wins. */
const SECTION_PREFIXES: ReadonlyArray<{ base: string; section: SectionId }> = [
  { base: MEMBER_ROUTES.biologicalAge, section: "overview" },
  { base: MEMBER_ROUTES.health, section: "health" },
  { base: MEMBER_ROUTES.bloodPanel, section: "health" },
  { base: MEMBER_ROUTES.results, section: "health" },
  { base: MEMBER_ROUTES.reports, section: "reports" },
  { base: MEMBER_ROUTES.timeline, section: "timeline" },
  { base: MEMBER_ROUTES.journey, section: "timeline" },
  { base: MEMBER_ROUTES.consultBook, section: "timeline" },
  { base: MEMBER_ROUTES.plans, section: "plans" },
  { base: MEMBER_ROUTES.services, section: "services" },
  { base: MEMBER_ROUTES.programIntake, section: "services" },
  { base: MEMBER_ROUTES.supplements, section: "services" },
  { base: MEMBER_ROUTES.biomarkerIntake, section: "services" },
  { base: MEMBER_ROUTES.organCareIntake, section: "services" },
  ...PROGRAM_SHELLS.map((shell) => ({ base: shell.base, section: "services" as const })),
  { base: MEMBER_ROUTES.careTeam, section: "care-team" },
  { base: MEMBER_ROUTES.messages, section: "care-team" },
  { base: MEMBER_ROUTES.wearables, section: "wearables" },
  { base: MEMBER_ROUTES.reminders, section: "reminders" },
  { base: MEMBER_ROUTES.refer, section: "refer" },
  { base: MEMBER_ROUTES.settings, section: "profile" },
  { base: MEMBER_ROUTES.account, section: "profile" },
  { base: MEMBER_ROUTES.billing, section: "profile" },
];

/**
 * The section a path belongs to, so the parent stays highlighted on child
 * routes. Null for a path the portal does not know.
 */
export function resolveActiveSection(path: string | null | undefined): SectionId | null {
  const clean = normalisePath(resolveLegacyRoute(path) ?? path);
  if (clean === MEMBER_ROUTES.overview) return "overview";

  let best: { base: string; section: SectionId } | null = null;
  for (const entry of SECTION_PREFIXES) {
    if (!isAtOrUnder(clean, entry.base)) continue;
    if (!best || entry.base.length > best.base.length) best = entry;
  }
  return best?.section ?? null;
}

export function isSectionActive(item: Pick<NavItem, "id">, path: string | null | undefined): boolean {
  return resolveActiveSection(path) === item.id;
}

/* ------------------------------------------------------------------ */
/* Who sees what                                                       */
/* ------------------------------------------------------------------ */

export interface NavAccess {
  /** Member has biomarker results access (the Overview and Health areas). */
  hasHealthResults: boolean;
  /** Device connections are switched on for this site. Off unless stated. */
  wearablesEnabled?: boolean;
  /** The loop layout is switched on for this member. Off unless stated. */
  loopLayout?: boolean;
}

/**
 * True when the menu follows the loop layout: Goals is reached from Journey,
 * and the phone tabs are Home, Health, Insights and Journey. Members without
 * results keep today's menu, because they have no Home or Health to open.
 */
export function usesLoopLayout(access: NavAccess): boolean {
  return access.loopLayout === true && access.hasHealthResults;
}

export function isNavItemVisible(item: Pick<NavItem, "requires">, access: NavAccess): boolean {
  if (item.requires === "healthResults") return access.hasHealthResults;
  if (item.requires === "wearables") return access.wearablesEnabled === true;
  return true;
}

export function visibleSecondaryItems(access: NavAccess): NavItem[] {
  return SECONDARY_ITEMS.filter((item) => isNavItemVisible(item, access));
}

/** Health tabs this member can open. All of them sit behind results access. */
export function visibleHealthTabs(access: NavAccess): HealthTab[] {
  return access.hasHealthResults ? [...HEALTH_TABS] : [];
}

/** Reports tabs this member can open. Reports itself is open to every member. */
export function visibleReportsTabs(access: NavAccess): ReportsTab[] {
  return REPORTS_TABS.filter((tab) => isNavItemVisible(tab, access));
}

export function visibleSidebarItems(access: NavAccess): NavItem[] {
  const foldGoals = usesLoopLayout(access);
  return SIDEBAR_ITEMS.filter(
    (item) => isNavItemVisible(item, access) && !(foldGoals && item.id === "plans")
  );
}

/** Where the logo goes: Overview, or Services for a member without results. */
export function resolveHomeHref(access: NavAccess): string {
  return access.hasHealthResults ? MEMBER_ROUTES.overview : MEMBER_ROUTES.services;
}

/** Tabs on the phone, before the More tab. */
export const MOBILE_TAB_LIMIT = 4;

const MOBILE_ORDER_WITH_RESULTS: readonly SectionId[] = [
  "overview",
  "health",
  "timeline",
  "services",
  "care-team",
  "plans",
  "reports",
];

const MOBILE_ORDER_WITHOUT_RESULTS: readonly SectionId[] = [
  "plans",
  "timeline",
  "services",
  "care-team",
  "reports",
];

/** Loop layout: the four loop pages take the tabs; The Clinic moves under More. */
const MOBILE_ORDER_LOOP: readonly SectionId[] = [
  "overview",
  "health",
  "reports",
  "timeline",
  "services",
  "care-team",
];

/** Phone menu labels. Journey is shortened; other names match the sidebar. */
export function mobileNavLabel(item: Pick<NavItem, "id" | "label">): string {
  if (item.id === "timeline") return "Journey";
  if (item.id === "services") return "The Clinic";
  return item.label;
}

export interface MobileNavLayout {
  /** Destinations with their own tab. */
  tabs: NavItem[];
  /** Destinations reached through the More tab. */
  more: NavItem[];
}

export function resolveMobileNav(access: NavAccess): MobileNavLayout {
  const visible = visibleSidebarItems(access);
  const order = usesLoopLayout(access)
    ? MOBILE_ORDER_LOOP
    : access.hasHealthResults
      ? MOBILE_ORDER_WITH_RESULTS
      : MOBILE_ORDER_WITHOUT_RESULTS;
  const ordered = order
    .map((id) => visible.find((item) => item.id === id))
    .filter((item): item is NavItem => Boolean(item));
  // Anything visible but missing from the order still gets a place.
  for (const item of visible) {
    if (!ordered.includes(item)) ordered.push(item);
  }
  return {
    tabs: ordered.slice(0, MOBILE_TAB_LIMIT),
    // The More sheet also carries the destinations below the sidebar divider.
    more: [...ordered.slice(MOBILE_TAB_LIMIT), ...visibleSecondaryItems(access)],
  };
}

/** True when the current section has no tab of its own, so More is highlighted. */
export function isMoreTabActive(path: string | null | undefined, access: NavAccess): boolean {
  const section = resolveActiveSection(path);
  if (!section) return false;
  return !resolveMobileNav(access).tabs.some((tab) => tab.id === section);
}

/* ------------------------------------------------------------------ */
/* Breadcrumbs                                                         */
/* ------------------------------------------------------------------ */

export interface Crumb {
  label: string;
  href: string;
}

export interface Breadcrumb {
  /** Ancestors, outermost first. The last one is where Back goes. */
  trail: Crumb[];
  /** The page being shown. */
  current: string;
}

const SECTION_CRUMB: Record<
  Exclude<SectionId, "profile" | "wearables" | "reminders" | "refer">,
  Crumb
> = {
  overview: { label: "Home", href: MEMBER_ROUTES.overview },
  health: { label: "Health", href: MEMBER_ROUTES.biomarkers },
  reports: { label: "Insights", href: MEMBER_ROUTES.reports },
  timeline: { label: "Health Journey", href: MEMBER_ROUTES.timeline },
  plans: { label: "Goals", href: MEMBER_ROUTES.plans },
  services: { label: "The Clinic", href: MEMBER_ROUTES.services },
  "care-team": { label: "Care team", href: MEMBER_ROUTES.careTeam },
};

const BIOMARKERS_CRUMB: Crumb = { label: "Biomarkers", href: MEMBER_ROUTES.biomarkers };
const ORGANS_CRUMB: Crumb = { label: "Organs", href: MEMBER_ROUTES.organs };
const SETTINGS_CRUMB: Crumb = { label: "Account settings", href: MEMBER_ROUTES.settings };

/** Second-level screens with a fixed place in the hierarchy. */
const FIXED_BREADCRUMBS: Readonly<Record<string, Breadcrumb>> = {
  [MEMBER_ROUTES.biologicalAge]: { trail: [SECTION_CRUMB.overview], current: "Biological age" },
  [MEMBER_ROUTES.biologicalAgeGoals]: {
    trail: [SECTION_CRUMB.overview, { label: "Biological age", href: MEMBER_ROUTES.biologicalAge }],
    current: "Goals",
  },
  [MEMBER_ROUTES.biomarkerGuide]: {
    trail: [SECTION_CRUMB.health, BIOMARKERS_CRUMB],
    current: "Biomarker guide",
  },
  [MEMBER_ROUTES.bloodPanel]: { trail: [SECTION_CRUMB.health], current: "Full blood panel" },
  [MEMBER_ROUTES.results]: { trail: [SECTION_CRUMB.health], current: "Results" },
  [MEMBER_ROUTES.supplements]: { trail: [SECTION_CRUMB.services], current: "Supplements" },
  [MEMBER_ROUTES.biomarkerIntake]: { trail: [SECTION_CRUMB.services], current: "Biomarker testing" },
  [MEMBER_ROUTES.organCareIntake]: { trail: [SECTION_CRUMB.services], current: "Organ care" },
  [MEMBER_ROUTES.journey]: { trail: [SECTION_CRUMB.timeline], current: "Your Journey" },
  [MEMBER_ROUTES.messages]: { trail: [SECTION_CRUMB["care-team"]], current: "Messages" },
  [MEMBER_ROUTES.billing]: { trail: [SETTINGS_CRUMB], current: "Billing and subscription" },
  [MEMBER_ROUTES.account]: { trail: [SETTINGS_CRUMB], current: "Account" },
  [MEMBER_ROUTES.dexaBook]: {
    trail: [SECTION_CRUMB.overview],
    current: "DEXA Body Composition and Bone Mineral Density",
  },
  [MEMBER_ROUTES.vo2Book]: {
    trail: [SECTION_CRUMB.overview],
    current: "VO2 Max & Physical Assessment",
  },
  [MEMBER_ROUTES.healthCheckRecord]: {
    trail: [SECTION_CRUMB.overview],
    current: "Sanative Health Check",
  },
  [MEMBER_ROUTES.consultBook]: {
    trail: [SECTION_CRUMB.timeline],
    current: "Doctor consultation",
  },
};

const RECORDS_CRUMB: Crumb = { label: "Records", href: MEMBER_ROUTES.records };

/** A record's address is its test day; show it as "14 Nov 2026". */
function recordCrumbLabel(id: string): string {
  return dayKeyLabel(id) || "Record";
}

function titleFromSlug(slug: string): string {
  const words = decodeSlug(slug).replace(/[_-]+/g, " ").trim().toLowerCase();
  if (!words) return "";
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function decodeSlug(slug: string): string {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

/**
 * Breadcrumb for a second-level screen, or null on a top-level screen (the
 * sidebar already says where the member is) and on unknown paths.
 */
export function resolveBreadcrumb(path: string | null | undefined): Breadcrumb | null {
  const clean = normalisePath(resolveLegacyRoute(path) ?? path);
  if (!clean) return null;

  const fixed = FIXED_BREADCRUMBS[clean];
  if (fixed) return { trail: [...fixed.trail], current: fixed.current };

  const organ = ORGAN_PAGES.find((page) => clean === organRoute(page.slug));
  if (organ) return { trail: [SECTION_CRUMB.health, ORGANS_CRUMB], current: organ.label };

  if (clean === MEMBER_ROUTES.upload) {
    return { trail: [SECTION_CRUMB.health, RECORDS_CRUMB], current: "Add a record" };
  }

  if (clean.startsWith(`${MEMBER_ROUTES.records}/`)) {
    const id = clean.slice(MEMBER_ROUTES.records.length + 1);
    if (id.includes("/")) return null;
    return {
      trail: [SECTION_CRUMB.health, RECORDS_CRUMB],
      current: recordCrumbLabel(decodeSlug(id)),
    };
  }

  const shell = getProgramShell(clean);
  if (shell) {
    // Program pages have their own menu, so the trail stops at the program.
    return { trail: [SECTION_CRUMB.services], current: shell.label };
  }

  if (clean.startsWith(`${MEMBER_ROUTES.programIntake}/`)) {
    const slug = clean.slice(MEMBER_ROUTES.programIntake.length + 1).split("/")[0] ?? "";
    const title = titleFromSlug(slug);
    return { trail: [SECTION_CRUMB.services], current: title || "Program" };
  }

  return null;
}

/* ------------------------------------------------------------------ */
/* Old routes                                                          */
/* ------------------------------------------------------------------ */

export interface LegacyRedirect {
  from: string;
  to: string;
}

export const LEGACY_REDIRECTS: readonly LegacyRedirect[] = legacyRoutes.redirects;

const LEGACY_BY_PATH: ReadonlyMap<string, string> = new Map(
  LEGACY_REDIRECTS.map((entry) => [entry.from, entry.to])
);

/**
 * New home of an old route, keeping its query string and hash, or null when
 * the path is not an old route. Matches the whole path only, so purchase
 * flows that still live under an old prefix are left alone.
 */
export function resolveLegacyRoute(path: string | null | undefined): string | null {
  if (!path) return null;
  const clean = normalisePath(path);
  const target = LEGACY_BY_PATH.get(clean);
  if (!target) return null;
  const suffixStart = path.search(/[?#]/);
  return suffixStart === -1 ? target : `${target}${path.slice(suffixStart)}`;
}
