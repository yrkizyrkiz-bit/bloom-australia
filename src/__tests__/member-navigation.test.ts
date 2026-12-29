import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, sep } from "node:path";
import {
  HEALTH_TABS,
  LEGACY_REDIRECTS,
  MEMBER_ROUTES,
  MOBILE_TAB_LIMIT,
  ORGAN_PAGES,
  PROFILE_ITEMS,
  PROGRAM_SHELLS,
  REPORTS_TABS,
  SECONDARY_ITEMS,
  SIDEBAR_ITEMS,
  biomarkerRoute,
  getProgramShell,
  isMoreTabActive,
  isProgramShellRoute,
  normalisePath,
  organRoute,
  resolveActiveSection,
  resolveBreadcrumb,
  resolveHealthTab,
  resolveHomeHref,
  resolveLegacyRoute,
  mobileNavLabel,
  resolveMobileNav,
  resolveReportsTab,
  visibleHealthTabs,
  visibleReportsTabs,
  visibleSecondaryItems,
  visibleSidebarItems,
} from "@/lib/portal/navigation";
import { MEMBER_CARE_TEAM, MEMBER_HEALTH_OVERVIEW, MEMBER_PROGRAMS_HOME } from "@/lib/portal/member-home";

const ROOT = process.cwd();
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

/** The page file that serves a route, allowing for one dynamic segment folder. */
function pageFileFor(route: string): string | null {
  const direct = join(ROOT, "src/app", route, "page.tsx");
  return existsSync(direct) ? direct : null;
}

const WITH_RESULTS = { hasHealthResults: true };
const WITHOUT_RESULTS = { hasHealthResults: false };
const WITH_WEARABLES = { hasHealthResults: true, wearablesEnabled: true };

describe("sidebar destinations", () => {
  it("lists the destinations in the agreed order", () => {
    expect(SIDEBAR_ITEMS.map((item) => item.label)).toEqual([
      "Home",
      "Health",
      "Insights",
      "Health Journey",
      "Goals",
      "The Clinic",
      "Care team",
    ]);
  });

  it("puts Wearables, Reminders and Refer a friend below the divider", () => {
    expect(SECONDARY_ITEMS.map((item) => item.label)).toEqual([
      "Wearables",
      "Reminders",
      "Refer a friend",
    ]);
    expect(SECONDARY_ITEMS.map((item) => item.href)).toEqual([
      "/dashboard/wearables",
      "/dashboard/reminders",
      "/dashboard/refer",
    ]);
    const sidebar = read("src/components/portal/shell/MemberSidebar.tsx");
    expect(sidebar).toContain("secondaryItems.map(renderItem)");
    expect(sidebar).toContain("border-t border-border");
  });

  it("gives each destination a unique id and address", () => {
    const all = [...SIDEBAR_ITEMS, ...SECONDARY_ITEMS];
    expect(new Set(all.map((item) => item.id)).size).toBe(all.length);
    expect(new Set(all.map((item) => item.href)).size).toBe(all.length);
  });

  it("never links to a page that does not exist", () => {
    const routes = [
      ...SIDEBAR_ITEMS.map((item) => item.href),
      ...SECONDARY_ITEMS.map((item) => item.href),
      ...PROFILE_ITEMS.map((item) => item.href),
      ...HEALTH_TABS.map((tab) => tab.href),
      ...REPORTS_TABS.map((tab) => tab.href),
      ...ORGAN_PAGES.map((organ) => organRoute(organ.slug)),
      ...Object.values(MEMBER_ROUTES).filter((route) => route !== MEMBER_ROUTES.programIntake),
    ];
    for (const route of routes) {
      expect(pageFileFor(route), `no page for ${route}`).not.toBeNull();
    }
  });

  it("offers Wearables only when device connections are switched on", () => {
    expect(visibleSecondaryItems(WITH_RESULTS).map((item) => item.id)).toEqual(["reminders", "refer"]);
    expect(visibleSecondaryItems(WITHOUT_RESULTS).map((item) => item.id)).toEqual(["reminders", "refer"]);
    expect(visibleSecondaryItems(WITH_WEARABLES).map((item) => item.id)).toEqual([
      "wearables",
      "reminders",
      "refer",
    ]);
    expect(
      visibleSecondaryItems({ hasHealthResults: false, wearablesEnabled: true }).map((item) => item.id)
    ).toEqual(["wearables", "reminders", "refer"]);
  });

  it("the server decides whether Wearables is on, from the key alone", () => {
    const layout = read("src/app/dashboard/layout.tsx");
    expect(layout).toContain("wearablesEnabled={isWearablesConfigured()}");
    const client = read("src/app/dashboard/DashboardLayoutClient.tsx");
    expect(client).toContain("wearablesEnabled={wearablesEnabled}");
    expect(read("src/components/portal/shell/MemberShell.tsx")).toContain(
      "useMemberNav({ wearablesEnabled })"
    );
    // The key itself never reaches the browser.
    for (const file of [
      "src/app/dashboard/DashboardLayoutClient.tsx",
      "src/components/portal/shell/MemberShell.tsx",
      "src/components/portal/wearables/WearablesView.tsx",
    ]) {
      expect(read(file)).not.toContain("JUNCTION_API_KEY");
    }
  });

  it("shows Overview and Health only to members with results access", () => {
    expect(visibleSidebarItems(WITH_RESULTS).map((item) => item.id)).toEqual([
      "overview",
      "health",
      "reports",
      "timeline",
      "plans",
      "services",
      "care-team",
    ]);
    expect(visibleSidebarItems(WITHOUT_RESULTS).map((item) => item.id)).toEqual([
      "reports",
      "timeline",
      "plans",
      "services",
      "care-team",
    ]);
  });

  it("sends the logo to Overview, or to Services for a member without results", () => {
    expect(resolveHomeHref(WITH_RESULTS)).toBe("/dashboard");
    expect(resolveHomeHref(WITHOUT_RESULTS)).toBe("/dashboard/services");
  });

  it("agrees with the older home constants used across the portal", () => {
    expect(MEMBER_HEALTH_OVERVIEW).toBe(MEMBER_ROUTES.overview);
    expect(MEMBER_PROGRAMS_HOME).toBe(MEMBER_ROUTES.services);
    expect(MEMBER_CARE_TEAM).toBe(MEMBER_ROUTES.careTeam);
  });
});

describe("active section", () => {
  const cases: Array<[string, string | null]> = [
    ["/dashboard", "overview"],
    ["/dashboard/", "overview"],
    ["/dashboard?welcome=1", "overview"],
    ["/dashboard/biological-age", "overview"],
    ["/dashboard/biological-age/goals", "overview"],
    ["/dashboard/health", "health"],
    ["/dashboard/health/biomarkers", "health"],
    ["/dashboard/health/biomarkers?marker=ldl_cholesterol", "health"],
    ["/dashboard/health/biomarkers/learn", "health"],
    ["/dashboard/health/organs", "health"],
    ["/dashboard/health/organs/liver", "health"],
    ["/dashboard/blood-panel", "health"],
    ["/dashboard/results", "health"],
    ["/dashboard/reports", "reports"],
    ["/dashboard/reports/trends", "reports"],
    // The old address of Trends belongs to its new home.
    ["/dashboard/health/trends", "reports"],
    ["/dashboard/plans", "plans"],
    ["/dashboard/services", "services"],
    ["/dashboard/programs/weight_management", "services"],
    ["/dashboard/supplements", "services"],
    ["/dashboard/biomarkers/quiz", "services"],
    ["/dashboard/organ-care/quiz", "services"],
    ["/dashboard/weight-management", "services"],
    ["/dashboard/weight-management/progress", "services"],
    ["/dashboard/mens-health/hair-loss/track", "services"],
    ["/dashboard/womens-health/menopause", "services"],
    ["/dashboard/care-team", "care-team"],
    ["/dashboard/care-team?thread=abc", "care-team"],
    ["/dashboard/messages", "care-team"],
    ["/dashboard/wearables", "wearables"],
    ["/dashboard/reminders", "reminders"],
    ["/dashboard/refer", "refer"],
    ["/dashboard/settings", "profile"],
    ["/dashboard/billing", "profile"],
    ["/dashboard/account", "profile"],
    // Old addresses resolve to the section of their new home.
    ["/dashboard/goals", "plans"],
    ["/dashboard/programs", "services"],
    ["/dashboard/liver-test?tab=goals", "health"],
    ["/dashboard/biomarkers", "health"],
    // Unknown or look-alike paths belong to no section.
    ["/dashboard/welcome", null],
    ["/dashboard/healthy", null],
    ["/dashboard/plans-archive", null],
    ["/admin", null],
    ["", null],
  ];

  it.each(cases)("%s belongs to %s", (path, section) => {
    expect(resolveActiveSection(path)).toBe(section);
  });

  it("handles a missing path", () => {
    expect(resolveActiveSection(null)).toBeNull();
    expect(resolveActiveSection(undefined)).toBeNull();
  });

  it("keeps exactly one sidebar row active on every member page", () => {
    for (const item of SIDEBAR_ITEMS) {
      const active = SIDEBAR_ITEMS.filter((other) => resolveActiveSection(item.href) === other.id);
      expect(active.map((other) => other.id)).toEqual([item.id]);
    }
  });
});

describe("program areas", () => {
  it("recognises the three program areas and nothing else", () => {
    expect(PROGRAM_SHELLS.map((shell) => shell.base)).toEqual([
      "/dashboard/weight-management",
      "/dashboard/mens-health",
      "/dashboard/womens-health",
    ]);
    expect(isProgramShellRoute("/dashboard/weight-management")).toBe(true);
    expect(isProgramShellRoute("/dashboard/weight-management/meals?day=2")).toBe(true);
    expect(isProgramShellRoute("/dashboard/mens-health/sexual-health/log")).toBe(true);
    expect(isProgramShellRoute("/dashboard/womens-health")).toBe(true);
    expect(isProgramShellRoute("/dashboard/weight-management-old")).toBe(false);
    expect(isProgramShellRoute("/dashboard/programs/weight_management")).toBe(false);
    expect(isProgramShellRoute("/dashboard")).toBe(false);
    expect(getProgramShell("/dashboard/mens-health/vitality")?.label).toBe("Men's health");
  });

  it("each program area still has its own layout with its own menu", () => {
    for (const shell of PROGRAM_SHELLS) {
      const layout = read(`src/app${shell.base}/layout.tsx`);
      expect(layout).toContain("<aside");
      expect(layout).toContain("<nav");
      // The program side menu sits beside the 48 px member rail, not under it.
      expect(layout).toContain("md:left-12");
      expect(layout).not.toContain("md:left-0");
      expect(layout).toContain("md:top-[64px]");
    }
  });

  it("the program menus keep every item they had", () => {
    const weight = read("src/app/dashboard/weight-management/layout.tsx");
    for (const label of ["Home", "Programs", "Progress", "Treatment", "Care Team", "Track Weight", "Meal Diary", "Check-in"]) {
      expect(weight).toContain(`label: "${label}"`);
    }
    const womens = read("src/app/dashboard/womens-health/layout.tsx");
    for (const label of ["Home", "Programs", "Data", "Reports", "Treatment", "Care Team"]) {
      expect(womens).toContain(`label: "${label}"`);
    }
    expect(read("src/app/dashboard/mens-health/layout.tsx")).toContain("MEMBER_PROGRAMS_HOME");
  });
});

describe("phone tab bar", () => {
  it("gives a member with results Home, Health, Health Journey and The Clinic, then More", () => {
    const layout = resolveMobileNav(WITH_RESULTS);
    expect(layout.tabs.map((tab) => tab.id)).toEqual(["overview", "health", "timeline", "services"]);
    expect(layout.tabs.map((tab) => mobileNavLabel(tab))).toEqual(["Home", "Health", "Journey", "The Clinic"]);
    expect(layout.more.map((tab) => tab.id)).toEqual([
      "care-team",
      "plans",
      "reports",
      "reminders",
      "refer",
    ]);
    expect(resolveMobileNav(WITH_WEARABLES).more.map((tab) => tab.id)).toEqual([
      "care-team",
      "plans",
      "reports",
      "wearables",
      "reminders",
      "refer",
    ]);
  });

  it("gives a member without results the destinations they can open", () => {
    const layout = resolveMobileNav(WITHOUT_RESULTS);
    expect(layout.tabs.map((tab) => tab.id)).toEqual(["plans", "timeline", "services", "care-team"]);
    expect(layout.tabs.map((tab) => mobileNavLabel(tab))).toEqual(["Goals", "Journey", "The Clinic", "Care team"]);
    expect(layout.more.map((tab) => tab.id)).toEqual(["reports", "reminders", "refer"]);
  });

  it("never drops or repeats a destination", () => {
    for (const access of [WITH_RESULTS, WITHOUT_RESULTS, WITH_WEARABLES]) {
      const layout = resolveMobileNav(access);
      const ids = [...layout.tabs, ...layout.more].map((item) => item.id);
      expect(layout.tabs.length).toBeLessThanOrEqual(MOBILE_TAB_LIMIT);
      expect([...ids].sort()).toEqual(
        [...visibleSidebarItems(access), ...visibleSecondaryItems(access)].map((item) => item.id).sort()
      );
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("highlights More when the current page has no tab of its own", () => {
    expect(isMoreTabActive("/dashboard/services", WITH_RESULTS)).toBe(false);
    expect(isMoreTabActive("/dashboard/plans", WITH_RESULTS)).toBe(true);
    expect(isMoreTabActive("/dashboard/reports", WITH_RESULTS)).toBe(true);
    expect(isMoreTabActive("/dashboard/settings", WITH_RESULTS)).toBe(true);
    expect(isMoreTabActive("/dashboard/care-team", WITH_RESULTS)).toBe(true);
    expect(isMoreTabActive("/dashboard/refer", WITH_RESULTS)).toBe(true);
    expect(isMoreTabActive("/dashboard/reminders", WITH_RESULTS)).toBe(true);
    expect(isMoreTabActive("/dashboard/wearables", WITH_WEARABLES)).toBe(true);
    expect(isMoreTabActive("/dashboard/timeline", WITH_RESULTS)).toBe(false);
    expect(isMoreTabActive("/dashboard/timeline/past", WITH_RESULTS)).toBe(false);
    expect(isMoreTabActive("/dashboard", WITH_RESULTS)).toBe(false);
    expect(isMoreTabActive("/dashboard/health/organs/heart", WITH_RESULTS)).toBe(false);
    expect(isMoreTabActive("/dashboard/services", WITHOUT_RESULTS)).toBe(false);
    expect(isMoreTabActive("/dashboard/plans", WITHOUT_RESULTS)).toBe(false);
    expect(isMoreTabActive("/dashboard/unknown", WITH_RESULTS)).toBe(false);
  });
});

describe("breadcrumbs", () => {
  it("shows none on top-level screens", () => {
    for (const path of [
      "/dashboard",
      "/dashboard/health",
      "/dashboard/health/biomarkers",
      "/dashboard/health/organs",
      "/dashboard/reports",
      "/dashboard/reports/trends",
      "/dashboard/plans",
      "/dashboard/services",
      "/dashboard/care-team",
      "/dashboard/reminders",
      "/dashboard/settings",
    ]) {
      expect(resolveBreadcrumb(path), path).toBeNull();
    }
  });

  it("shows none on unknown paths", () => {
    expect(resolveBreadcrumb("/dashboard/nope")).toBeNull();
    expect(resolveBreadcrumb("")).toBeNull();
    expect(resolveBreadcrumb(null)).toBeNull();
  });

  const cases: Array<[string, string[], string]> = [
    ["/dashboard/biological-age", ["Home"], "Biological age"],
    ["/dashboard/biological-age/goals", ["Home", "Biological age"], "Goals"],
    ["/dashboard/health/biomarkers/learn", ["Health", "Biomarkers"], "Biomarker guide"],
    ["/dashboard/health/organs/heart", ["Health", "Organs"], "Heart"],
    ["/dashboard/health/organs/liver?tab=goals", ["Health", "Organs"], "Liver"],
    ["/dashboard/health/organs/hormones", ["Health", "Organs"], "Hormones"],
    ["/dashboard/blood-panel", ["Health"], "Full blood panel"],
    ["/dashboard/results", ["Health"], "Results"],
    ["/dashboard/supplements", ["The Clinic"], "Supplements"],
    ["/dashboard/biomarkers/quiz", ["The Clinic"], "Biomarker testing"],
    ["/dashboard/programs/weight_management", ["The Clinic"], "Weight management"],
    ["/dashboard/programs/mens_health_sexual", ["The Clinic"], "Mens health sexual"],
    ["/dashboard/weight-management", ["The Clinic"], "Weight management"],
    ["/dashboard/weight-management/progress", ["The Clinic"], "Weight management"],
    ["/dashboard/mens-health/hair-loss", ["The Clinic"], "Men's health"],
    ["/dashboard/womens-health/care", ["The Clinic"], "Women's health"],
    ["/dashboard/messages", ["Care team"], "Messages"],
    ["/dashboard/billing", ["Account settings"], "Billing and subscription"],
    ["/dashboard/account", ["Account settings"], "Account"],
    // An old address shows the trail of its new home.
    ["/dashboard/kidney-test", ["Health", "Organs"], "Kidney"],
  ];

  it.each(cases)("%s", (path, trail, current) => {
    const crumb = resolveBreadcrumb(path);
    expect(crumb?.trail.map((step) => step.label)).toEqual(trail);
    expect(crumb?.current).toBe(current);
  });

  it("Back always goes to a real page in the same section", () => {
    for (const [path] of cases) {
      const crumb = resolveBreadcrumb(path)!;
      const parent = crumb.trail[crumb.trail.length - 1];
      expect(pageFileFor(parent.href), `${path} -> ${parent.href}`).not.toBeNull();
      const section = resolveActiveSection(path);
      expect(resolveActiveSection(parent.href)).toBe(section);
    }
  });

  it("copes with a badly encoded program address", () => {
    expect(resolveBreadcrumb("/dashboard/programs/%E0%A4%A")?.current).toBeTruthy();
    expect(resolveBreadcrumb("/dashboard/programs/")).toBeNull();
  });
});

describe("Health tabs", () => {
  it("has Biomarkers, Organs, DEXA, VO2, VALD and Records, each with a page", () => {
    expect(HEALTH_TABS.map((tab) => tab.label)).toEqual([
      "Biomarkers",
      "Organs",
      "DEXA",
      "VO2",
      "VALD",
      "Records",
    ]);
    expect(visibleHealthTabs(WITH_RESULTS)).toHaveLength(6);
    expect(visibleHealthTabs(WITHOUT_RESULTS)).toEqual([]);
  });

  it("keeps the parent tab active on child pages", () => {
    expect(resolveHealthTab("/dashboard/health/biomarkers")).toBe("biomarkers");
    expect(resolveHealthTab("/dashboard/health/biomarkers/learn")).toBe("biomarkers");
    expect(resolveHealthTab("/dashboard/health/biomarkers?marker=tsh")).toBe("biomarkers");
    expect(resolveHealthTab("/dashboard/health/organs")).toBe("organs");
    expect(resolveHealthTab("/dashboard/health/organs/kidney")).toBe("organs");
    // Trends moved to Reports, so it is no longer a Health tab.
    expect(resolveHealthTab("/dashboard/health/trends")).toBeNull();
    expect(resolveHealthTab("/dashboard/reports/trends")).toBeNull();
    expect(resolveHealthTab("/dashboard/health/dexa")).toBe("dexa");
    expect(resolveHealthTab("/dashboard/health/vo2")).toBe("vo2");
    expect(resolveHealthTab("/dashboard/health/vald")).toBe("vald");
    expect(resolveHealthTab("/dashboard/health/records")).toBe("records");
    expect(resolveHealthTab("/dashboard/health/records/2026-11-02")).toBe("records");
    expect(resolveHealthTab("/dashboard/health")).toBeNull();
    expect(resolveHealthTab("/dashboard")).toBeNull();
  });

  it("opens Health on its first tab", () => {
    const index = read("src/app/dashboard/health/page.tsx");
    expect(index).toContain("redirect(MEMBER_ROUTES.biomarkers)");
    expect(read("src/app/dashboard/health/layout.tsx")).toContain("<HealthTabs />");
  });

  it("holds back the same organ pages the organ shortcuts hold back", () => {
    const panels = read("src/components/dashboard/OrganMetabolicHealthPanels.tsx");
    for (const organ of ORGAN_PAGES) {
      const line = panels.split("\n").find((row) => row.includes(`href: "${organRoute(organ.slug)}"`));
      expect(line, `no shortcut for ${organ.slug}`).toBeDefined();
      expect(line!.includes("hiddenUntilNextVersion: true")).toBe(!organ.listed);
    }
  });

  it("builds a link that opens one biomarker", () => {
    expect(biomarkerRoute("ldl_cholesterol")).toBe("/dashboard/health/biomarkers?marker=ldl_cholesterol");
    expect(biomarkerRoute("a b&c")).toBe("/dashboard/health/biomarkers?marker=a%20b%26c");
  });
});

describe("old routes", () => {
  it("normalises a path", () => {
    expect(normalisePath("/dashboard/goals/")).toBe("/dashboard/goals");
    expect(normalisePath("/dashboard/goals?x=1#top")).toBe("/dashboard/goals");
    expect(normalisePath("/")).toBe("/");
    expect(normalisePath("")).toBe("");
    expect(normalisePath(null)).toBe("");
  });

  it("maps each old route to its new home", () => {
    expect(resolveLegacyRoute("/dashboard/programs")).toBe("/dashboard/services");
    expect(resolveLegacyRoute("/dashboard/goals")).toBe("/dashboard/plans");
    expect(resolveLegacyRoute("/dashboard/heart-test")).toBe("/dashboard/health/organs/heart");
    expect(resolveLegacyRoute("/dashboard/hormone-test")).toBe("/dashboard/health/organs/hormones");
    expect(resolveLegacyRoute("/dashboard/metabolic-panel")).toBe("/dashboard/health/organs/metabolic");
    expect(resolveLegacyRoute("/dashboard/biomarkers")).toBe("/dashboard/health/biomarkers");
    expect(resolveLegacyRoute("/dashboard/organ-care")).toBe("/dashboard/health/organs");
    expect(resolveLegacyRoute("/dashboard/trends")).toBe("/dashboard/reports/trends");
    expect(resolveLegacyRoute("/dashboard/health/trends")).toBe("/dashboard/reports/trends");
    expect(resolveLegacyRoute("/dashboard/reports/whole-health")).toBeNull();
  });

  it("keeps the query string and hash", () => {
    expect(resolveLegacyRoute("/dashboard/liver-test?tab=schedule")).toBe(
      "/dashboard/health/organs/liver?tab=schedule"
    );
    expect(resolveLegacyRoute("/dashboard/biomarkers?category=heart#biomarker-results")).toBe(
      "/dashboard/health/biomarkers?category=heart#biomarker-results"
    );
    expect(resolveLegacyRoute("/dashboard/goals/")).toBe("/dashboard/plans");
  });

  it("leaves purchase flows and current routes alone", () => {
    for (const path of [
      "/dashboard/biomarkers/quiz",
      "/dashboard/organ-care/quiz",
      "/dashboard/programs/weight_management",
      "/dashboard/programs/hair_loss?step=2",
      "/dashboard/plans",
      "/dashboard",
      "/dashboard/goals-old",
      "",
    ]) {
      expect(resolveLegacyRoute(path), path).toBeNull();
    }
    expect(resolveLegacyRoute(null)).toBeNull();
  });

  it("every old route points at a page that exists, in one hop", () => {
    const sources = new Set(LEGACY_REDIRECTS.map((entry) => entry.from));
    expect(sources.size).toBe(LEGACY_REDIRECTS.length);
    for (const { from, to } of LEGACY_REDIRECTS) {
      expect(from.startsWith("/dashboard/")).toBe(true);
      expect(to.startsWith("/dashboard/")).toBe(true);
      expect(sources.has(to), `${from} chains through ${to}`).toBe(false);
      expect(pageFileFor(to), `${from} -> ${to} has no page`).not.toBeNull();
      // The old address must not still be served by a page of its own.
      expect(pageFileFor(from), `${from} still has a page`).toBeNull();
    }
  });

  it("the purchase flows that stay under an old prefix still have their pages", () => {
    for (const route of ["/dashboard/biomarkers/quiz", "/dashboard/organ-care/quiz"]) {
      expect(pageFileFor(route)).not.toBeNull();
    }
    expect(existsSync(join(ROOT, "src/app/dashboard/programs/[program]/page.tsx"))).toBe(true);
  });

  it("the server redirects come from the same list", async () => {
    const require = createRequire(import.meta.url);
    const config = require(join(ROOT, "next.config.js"));
    const redirects = (await config.redirects()) as Array<{
      source: string;
      destination: string;
      permanent: boolean;
    }>;
    expect(redirects.map((r) => [r.source, r.destination])).toEqual(
      LEGACY_REDIRECTS.map((entry) => [entry.from, entry.to])
    );
    // Temporary, so the map can change without browsers holding on to it.
    expect(redirects.every((r) => r.permanent === false)).toBe(true);
    // Exact sources only: no wildcard that could swallow a purchase flow.
    expect(redirects.some((r) => /[:*(]/.test(r.source))).toBe(false);
  });
});

describe("links inside the portal", () => {
  function listFiles(dir: string): string[] {
    const files: string[] = [];
    for (const entry of readdirSync(join(ROOT, dir))) {
      const rel = relative(ROOT, join(ROOT, dir, entry)).split(sep).join("/");
      if (statSync(join(ROOT, rel)).isDirectory()) {
        if (entry === "__tests__") continue;
        files.push(...listFiles(rel));
      } else if (/\.(ts|tsx)$/.test(entry)) {
        files.push(rel);
      }
    }
    return files;
  }

  it("point at the new routes, apart from a short list of fixed entry points", () => {
    // These addresses are sent out in emails and sign-in links, or are part of
    // a payment flow with its own tests. They keep working through the
    // redirects, so they are left exactly as they were.
    const ALLOWED: Record<string, string[]> = {
      "src/lib/email.ts": ["/dashboard/biomarkers"],
      "src/lib/programs/catalog.ts": ["/dashboard/liver-test"],
      "src/app/auth/magic/page.tsx": ["/dashboard/liver-test"],
      "src/app/api/public/membership-checkout/complete/route.ts": ["/dashboard/liver-test"],
      "src/app/dashboard/programs/[program]/page.tsx": ["/dashboard/programs"],
      "src/lib/portal/navigation.ts": ["/dashboard/programs"],
      "src/lib/portal/member-home.ts": ["/dashboard/programs"],
    };

    const offenders: string[] = [];
    for (const file of listFiles("src")) {
      const source = read(file);
      for (const { from } of LEGACY_REDIRECTS) {
        const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        // The old route itself, not a longer path that starts the same way.
        if (!new RegExp(`${escaped}(?![\\w/-])`).test(source)) continue;
        if (ALLOWED[file]?.includes(from)) continue;
        offenders.push(`${file}: ${from}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("member shell", () => {
  const SHELL_DIR = "src/components/portal/shell";
  const shellFiles = readdirSync(join(ROOT, SHELL_DIR)).filter((file) => /\.tsx?$/.test(file));

  it("wraps every member page, with the providers it depends on", () => {
    const layout = read("src/app/dashboard/DashboardLayoutClient.tsx");
    expect(layout).toMatch(/<MemberShell[^>]*>\s*\{children\}\s*<\/MemberShell>/);
    expect(layout).not.toContain("DashboardNav");
    expect(layout).not.toContain("MobileNav");
    const order = ["<PortalContextProvider>", "<NotificationProvider>", "<BiomarkerSummaryProvider>", "<MemberShell"];
    const positions = order.map((tag) => layout.indexOf(tag));
    expect(positions.every((position) => position > -1)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    // Staff accounts are still sent to the staff portal before the shell renders.
    expect(layout).toContain('window.location.assign("/admin")');
  });

  it("the old top bar and tab bar are gone, not left unused", () => {
    expect(existsSync(join(ROOT, "src/components/dashboard/DashboardNav.tsx"))).toBe(false);
    expect(existsSync(join(ROOT, "src/components/dashboard/MobileNav.tsx"))).toBe(false);
  });

  it("uses design tokens only: no hard-coded colours", () => {
    const HEX = /#[0-9a-fA-F]{3,8}\b/;
    const PALETTE =
      /\b(?:bg|text|border|ring|from|via|to|fill|stroke)-(?:gray|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d{2,3})?\b/;
    for (const file of shellFiles) {
      const source = read(`${SHELL_DIR}/${file}`);
      expect(HEX.test(source), `${file} has a hex colour`).toBe(false);
      expect(PALETTE.test(source), `${file} has a palette colour`).toBe(false);
    }
  });

  it("is keyboard and screen-reader friendly", () => {
    const shell = read(`${SHELL_DIR}/MemberShell.tsx`);
    expect(shell).toContain("Skip to content");
    expect(shell).toContain('id="member-content"');
    const sidebar = read(`${SHELL_DIR}/MemberSidebar.tsx`);
    expect(sidebar).toContain('aria-label="Member navigation"');
    expect(sidebar).toContain('aria-current={active ? "page" : undefined}');
    expect(sidebar).toContain("aria-label={item.label}");
    const header = read(`${SHELL_DIR}/MemberHeader.tsx`);
    expect(header).toContain('aria-label="Breadcrumb"');
    expect(header).toContain("aria-label={`Back to ${parent.label}`}");
    for (const file of shellFiles.filter((name) => name.endsWith(".tsx"))) {
      const source = read(`${SHELL_DIR}/${file}`);
      // Anything that moves or pulses (colour fades are not motion).
      if (/transition-\[|transition-opacity|animate-pulse/.test(source)) {
        expect(source.includes("motion-reduce:"), `${file} ignores reduced motion`).toBe(true);
      }
    }
  });

  it("steps aside in program areas", () => {
    const tabBar = read(`${SHELL_DIR}/MemberTabBar.tsx`);
    expect(tabBar).toContain("if (programRoute || !user) return null;");
    expect(tabBar).toContain("mobileNavLabel(item)");
    expect(read(`${SHELL_DIR}/MemberMoreSheet.tsx`)).toContain("mobileNavLabel(item)");
    expect(read("src/lib/portal/navigation.ts")).toContain('return "The Clinic"');
    expect(read("src/lib/portal/navigation.ts")).toContain('return "Journey"');
    expect(read(`${SHELL_DIR}/MemberSidebar.tsx`)).toContain("{item.label}");
    const sidebar = read(`${SHELL_DIR}/MemberSidebar.tsx`);
    expect(sidebar).toContain("const wide = !collapsed && !programRoute;");
    const shell = read(`${SHELL_DIR}/MemberShell.tsx`);
    expect(shell).toContain("const wide = !collapsed && !nav.programRoute;");
    // On a phone, a program page still reaches the rest of the portal.
    expect(read(`${SHELL_DIR}/MemberHeader.tsx`)).toContain("{programRoute && (");
    expect(shell).toContain("[...nav.items, ...nav.secondaryItems]");
    expect(shell).toContain(": nav.mobile.more");
  });

  it("organ pages rely on the header for Back instead of their own arrow", () => {
    const button = read("src/components/dashboard/OrganPageBackButton.tsx");
    expect(button).toContain("return null;");
    expect(read("src/app/dashboard/health/biomarkers/page.tsx")).not.toContain("Back to Categories");
  });
});

describe("Reports and Trends", () => {
  it("Reports has tabs for the doctor-reviewed reports, the Whole health report, the DEXA report, the VO2 report, the VALD report and trends", () => {
    expect(REPORTS_TABS.map((tab) => [tab.label, tab.href])).toEqual([
      ["Insights", "/dashboard/reports"],
      ["Whole health report", "/dashboard/reports/whole-health"],
      ["DEXA report", "/dashboard/reports/dexa"],
      ["VO2 report", "/dashboard/reports/vo2"],
      ["VALD report", "/dashboard/reports/vald"],
      ["Trends and compare", "/dashboard/reports/trends"],
    ]);
    expect(read("src/app/dashboard/reports/whole-health/page.tsx")).toContain("<WholeHealthReportPanel />");
    expect(read("src/app/dashboard/reports/dexa/page.tsx")).toContain("<DexaAnalysisReport />");
    expect(read("src/app/dashboard/reports/vo2/page.tsx")).toContain("<Vo2MemberReport />");
    expect(read("src/app/dashboard/reports/vald/page.tsx")).toContain("<ValdMemberReport />");
    expect(read("src/components/portal/dexa/MemberDexa.tsx")).toContain("<DexaScans");
    expect(read("src/components/portal/dexa/MemberDexa.tsx")).not.toContain("<DexaAnalysisReport");
    expect(read("src/app/dashboard/reports/page.tsx")).toContain('sections={["reports"]}');
    expect(read("src/app/dashboard/reports/trends/page.tsx")).toContain('sections={["history", "trends"]}');
    expect(read("src/app/dashboard/reports/layout.tsx")).toContain("<ReportsTabs />");
  });

  it("keeps the right Reports tab active", () => {
    expect(resolveReportsTab("/dashboard/reports")).toBe("reports");
    expect(resolveReportsTab("/dashboard/reports?report=abc")).toBe("reports");
    expect(resolveReportsTab("/dashboard/reports/trends")).toBe("trends");
    expect(resolveReportsTab("/dashboard/reports/trends/")).toBe("trends");
    expect(resolveReportsTab("/dashboard/reports/whole-health")).toBe("whole-health");
    expect(resolveReportsTab("/dashboard/reports/dexa")).toBe("dexa");
    expect(resolveReportsTab("/dashboard/reports/vo2")).toBe("vo2");
    expect(resolveReportsTab("/dashboard/reports/vald")).toBe("vald");
    // The old addresses of Trends light up its new tab.
    expect(resolveReportsTab("/dashboard/health/trends")).toBe("trends");
    expect(resolveReportsTab("/dashboard/trends")).toBe("trends");
    expect(resolveReportsTab("/dashboard/health/biomarkers")).toBeNull();
    expect(resolveReportsTab("/dashboard")).toBeNull();
  });

  it("offers Trends only to a member with results, the Whole health report to everyone, and no tab row for one tab", () => {
    expect(visibleReportsTabs(WITH_RESULTS).map((tab) => tab.id)).toEqual(["reports", "whole-health", "dexa", "vo2", "vald", "trends"]);
    // A scan or fitness test is enough for a Whole health report, and the DEXA, VO2 and VALD reports do not wait for blood results.
    expect(visibleReportsTabs(WITHOUT_RESULTS).map((tab) => tab.id)).toEqual(["reports", "whole-health", "dexa", "vo2", "vald"]);
    const tabs = read("src/components/portal/shell/ReportsTabs.tsx");
    expect(tabs).toContain("if (tabs.length < 2) return null;");
    // A member who is on Trends always has the way back to Reports.
    expect(tabs).toContain("allowed.some((tab) => tab.id === activeTab) ? allowed : REPORTS_TABS");
  });

  it("Health and Reports draw their tabs with the same row", () => {
    expect(read("src/components/portal/shell/HealthTabs.tsx")).toContain("<SectionTabs label=\"Health\"");
    expect(read("src/components/portal/shell/ReportsTabs.tsx")).toContain("<SectionTabs label=\"Insights\"");
  });

  it("the shared view still shows all three parts when not told otherwise", () => {
    const view = read("src/components/dashboard/BiomarkerHistoryView.tsx");
    expect(view).toContain('const ALL_SECTIONS: readonly HistoryViewSection[] = ["history", "trends", "reports"];');
    expect(view).toContain("sections = ALL_SECTIONS,");
    expect(view).toContain("shownSections.length > 0 ? shownSections : ALL_SECTIONS");
  });
});
