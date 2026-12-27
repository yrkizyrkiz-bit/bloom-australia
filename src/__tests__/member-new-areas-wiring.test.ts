import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  MEMBER_ROUTES,
  resolveActiveSection,
  resolveBreadcrumb,
} from "@/lib/portal/navigation";
import { withQueryParam } from "@/lib/portal/query-param";
import { buildSearchIndex, searchPortal } from "@/lib/portal/search";

const ROOT = process.cwd();
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

describe("Timeline, Records, Wearables and Refer a friend: pages", () => {
  it("each has a page at its address", () => {
    for (const file of [
      "src/app/dashboard/timeline/page.tsx",
      "src/app/dashboard/timeline/past/page.tsx",
      "src/app/dashboard/health/records/page.tsx",
      "src/app/dashboard/health/records/[id]/page.tsx",
      "src/app/dashboard/wearables/page.tsx",
      "src/app/dashboard/reminders/page.tsx",
      "src/app/dashboard/refer/page.tsx",
    ]) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
  });

  it("each lights up the right place in the menu", () => {
    expect(resolveActiveSection("/dashboard/timeline")).toBe("timeline");
    expect(resolveActiveSection("/dashboard/timeline/past")).toBe("timeline");
    expect(resolveActiveSection("/dashboard/timeline?event=consultation:abc")).toBe("timeline");
    expect(resolveActiveSection("/dashboard/health/records")).toBe("health");
    expect(resolveActiveSection("/dashboard/health/records/2026-12-01")).toBe("health");
    expect(resolveActiveSection("/dashboard/wearables")).toBe("wearables");
    expect(resolveActiveSection("/dashboard/reminders")).toBe("reminders");
    expect(resolveActiveSection("/dashboard/refer")).toBe("refer");
    // Similar-looking addresses do not.
    expect(resolveActiveSection("/dashboard/timelines")).not.toBe("timeline");
    expect(resolveActiveSection("/dashboard/referrals")).not.toBe("refer");
  });

  it("a record has a breadcrumb back to Records; the list pages do not need one", () => {
    expect(resolveBreadcrumb("/dashboard/health/records/2026-12-01")).toEqual({
      trail: [
        { label: "Health", href: MEMBER_ROUTES.biomarkers },
        { label: "Records", href: MEMBER_ROUTES.records },
      ],
      current: "1 Dec 2026",
    });
    expect(resolveBreadcrumb("/dashboard/health/records/not-a-date")?.current).toBe("Record");
    expect(resolveBreadcrumb("/dashboard/health/records/2026-02-30")?.current).toBe("Record");
    expect(resolveBreadcrumb("/dashboard/health/records/2026-12-01/extra")).toBeNull();
    for (const top of [
      "/dashboard/health/records",
      "/dashboard/timeline",
      "/dashboard/timeline/past",
      "/dashboard/wearables",
      "/dashboard/reminders",
      "/dashboard/refer",
    ]) {
      expect(resolveBreadcrumb(top), top).toBeNull();
    }
  });

  it("search finds them, and Wearables only when it is switched on", () => {
    const titles = (query: string, access = { hasHealthResults: true, wearablesEnabled: false }) =>
      searchPortal(buildSearchIndex({ access }), query).map((result) => result.title);
    expect(titles("timeline")).toContain("Health Journey");
    expect(titles("health journey")).toContain("Health Journey");
    expect(titles("records")).toContain("Records");
    expect(titles("pathology")).toContain("Records");
    expect(titles("refer")).toContain("Refer a friend");
    expect(titles("reminders")).toContain("Reminders");
    expect(titles("wearables")).not.toContain("Wearables");
    expect(titles("wearables", { hasHealthResults: true, wearablesEnabled: true })).toContain("Wearables");
    // Everyday words work too.
    expect(titles("appointments")[0]).toBe("Health Journey");
    expect(titles("calendar")).toContain("Health Journey");
    expect(titles("invite")).toContain("Refer a friend");
    expect(titles("steps")).not.toContain("Wearables");
    expect(titles("steps", { hasHealthResults: true, wearablesEnabled: true })).toContain("Wearables");
    // Records sits inside Health, so it follows results access.
    expect(titles("records", { hasHealthResults: false, wearablesEnabled: false })).not.toContain("Records");
  });

  it("pages keep their shape while loading and offer a retry when loading fails", () => {
    for (const file of [
      "src/components/portal/timeline/TimelineView.tsx",
      "src/components/portal/records/RecordsList.tsx",
      "src/components/portal/records/RecordDetail.tsx",
      "src/components/portal/referral/ReferView.tsx",
      "src/components/portal/wearables/WearablesView.tsx",
    ]) {
      const source = read(file);
      expect(source, file).toContain("ListPageSkeleton");
      expect(source, file).toContain("PortalErrorState");
      expect(source, file).toMatch(/onRetry=\{(refetch|retry|reload)\}/);
    }
  });
});

describe("Timeline and Records: data", () => {
  const ROUTES = ["src/app/api/portal/timeline/route.ts", "src/app/api/portal/records/route.ts"];

  it("are read-only and only ever for the signed-in member", () => {
    for (const file of ROUTES) {
      const source = read(file);
      expect(source).toContain("getServerSession(authOptions)");
      expect(source).toContain("const userId = session.user.id;");
      expect(source).not.toMatch(/searchParams\.get\(["']userId["']\)/);
      expect(source).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
      expect(source).not.toMatch(/prisma\.\w+\.(create|update|upsert|delete|createMany|updateMany|deleteMany)\(/);
      expect(source).toContain("no-store");
    }
  });

  it("every query in them is scoped to that member", () => {
    for (const file of ROUTES) {
      const source = read(file);
      const queries = source.match(/prisma\.\w+\.find(Many|First|Unique)\(\{[\s\S]*?where: \{[^}]*/g) ?? [];
      expect(queries.length).toBeGreaterThan(0);
      for (const query of queries) {
        expect(/where: \{\s*(userId|id: userId)/.test(query), `${file}: ${query.slice(0, 60)}`).toBe(true);
      }
    }
  });

  it("the timeline never includes a checkout hold or another member's notes", () => {
    const route = read("src/app/api/portal/timeline/route.ts");
    for (const field of ["notes:", "patientPhone", "riskFlags", "doctorBriefUrl", "paymentIntentId", "cancellationReason"]) {
      expect(route, field).not.toContain(field);
    }
    expect(read("src/lib/portal/timeline.ts")).toContain('if (booking.status === "SLOT_HELD") return null;');
    expect(route).toContain('where: { userId, state: "published" }');
    expect(read("src/lib/portal/timeline.ts")).toContain("Waiting for clinic");
    expect(read("src/lib/portal/timeline.ts")).toContain("Report in review");
    expect(read("src/lib/portal/timeline.ts")).toContain("Report ready");
    expect(read("src/lib/portal/timeline.ts")).toContain("View DEXA report");
    expect(read("src/lib/portal/timeline.ts")).toContain("View VO2 report");
    expect(read("src/lib/portal/timeline.ts")).toContain("MEMBER_ROUTES.dexaReport");
    expect(read("src/lib/portal/timeline.ts")).toContain("MEMBER_ROUTES.vo2Report");
  });

  it("records take their statuses from the one status engine", () => {
    const records = read("src/lib/portal/records.ts");
    expect(records).toContain("evaluateMarker(result.biomarkerId, result.value, sex)");
    expect(records).not.toMatch(/optimalLow|normalHigh|result\.status/);
    // The stored status column is not even selected.
    expect(read("src/app/api/portal/records/route.ts")).toContain(
      "select: { id: true, biomarkerId: true, value: true, testedAt: true }"
    );
  });

  it("a blood-test record does not accept a file of its own", () => {
    expect(read("src/components/portal/records/RecordDetail.tsx")).not.toMatch(/type="file"|FormData/);
  });
});

describe("drawers in the address bar", () => {
  it("sets and clears one parameter and leaves the others alone", () => {
    expect(withQueryParam("/dashboard/timeline", "", "event", "consultation:a")).toBe(
      "/dashboard/timeline?event=consultation%3Aa"
    );
    expect(withQueryParam("/dashboard/timeline", "?view=x&event=old", "event", "new")).toBe(
      "/dashboard/timeline?view=x&event=new"
    );
    expect(withQueryParam("/dashboard/timeline", "view=x&event=old", "event", null)).toBe(
      "/dashboard/timeline?view=x"
    );
    expect(withQueryParam("/dashboard/timeline", "event=old", "event", "  ")).toBe("/dashboard/timeline");
    expect(withQueryParam("/dashboard/timeline", null, "event", null)).toBe("/dashboard/timeline");
  });

  it("the timeline drawer opens from the address and Back closes it", () => {
    const hook = read("src/components/portal/common/useQueryDrawer.ts");
    expect(hook).toContain("router.push(href, { scroll: false })");
    expect(hook).toContain("router.back()");
    const view = read("src/components/portal/timeline/TimelineView.tsx");
    expect(view).toContain("useQueryDrawer(EVENT_PARAM)");
    expect(view).toContain("parseEventParam(openId)");
  });
});
