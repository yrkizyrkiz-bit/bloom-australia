import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");
const code = (file: string) => read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

describe("next-step override wiring", () => {
  it("lets any clinical staff read it, and only doctors and admins change it", () => {
    const route = read("src/app/api/admin/next-step/[userId]/route.ts");
    const get = route.slice(route.indexOf("export async function GET"), route.indexOf("export async function PUT"));
    const put = route.slice(route.indexOf("export async function PUT"), route.indexOf("export async function DELETE"));
    const del = route.slice(route.indexOf("export async function DELETE"));
    expect(get).toContain("requireClinicalStaff()");
    expect(put).toContain("requireDoctorOrAdmin()");
    expect(del).toContain("requireDoctorOrAdmin()");
    expect(put).not.toContain("requireClinicalStaff()");
    expect(del).not.toContain("requireClinicalStaff()");
  });

  it("keeps history: the service closes rows and never deletes them", () => {
    const service = code("src/lib/portal/next-step-override-service.ts");
    expect(service).not.toMatch(/\.delete(Many)?\(/);
    expect(service).toContain("clearedAt: now");
    expect(service).toContain("prisma.$transaction(");
  });

  it("sends the member only the choice and its date, never the staff note or name", () => {
    const service = read("src/lib/portal/next-step-override-service.ts");
    const memberLoader = service.slice(
      service.indexOf("export async function loadMemberLeadOverride"),
      service.indexOf("function staffName")
    );
    expect(memberLoader).toContain("select: { leadKey: true, createdAt: true }");
    expect(memberLoader).not.toContain("note");
    expect(memberLoader).not.toContain("setByUserId");
    const home = read("src/app/api/portal/home/route.ts");
    expect(home).toMatch(/loadMemberLeadOverride\([^)]*\)\.catch\(/);
    expect(home).not.toContain("loadStaffNextStepOverride");
  });

  it("keeps the override optional on the cached Home payload", () => {
    expect(read("src/lib/portal/home-client-cache.ts")).toContain("nextStepOverride?: MemberLeadOverride | null;");
  });

  it("Home applies the override after the usual ordering, inside the loop layout only", () => {
    const lead = read("src/components/portal/overview/OverviewLead.tsx");
    expect(lead).toContain("return applyLeadOverride(ordered, leadOverrideKey);");
    expect(lead).toContain("fromDoctor={nextSteps.overridden}");
    expect(lead).toContain("Your doctor has asked for this first.");
    expect(lead).toContain("Coming up");
    expect(lead).not.toContain("Next step");
    expect(read("src/app/dashboard/page.tsx")).toContain("leadOverrideKey={home?.nextStepOverride?.leadKey ?? null}");
  });

  it("shows the staff panel on the member record and the care plan editor", () => {
    expect(read("src/app/admin/crm/customers/[id]/page.tsx")).toContain("<MemberLoopPanel memberId={customerId} />");
    expect(read("src/app/admin/crm/customers/[id]/journey/page.tsx")).toContain("<MemberLoopPanel memberId={memberId} />");
    const panel = read("src/components/admin/MemberLoopPanel.tsx");
    expect(panel).toContain("/api/admin/member-plan/");
    expect(panel).toContain("/api/admin/next-step/");
    expect(panel).not.toContain("require-clinical-staff");
  });

  it("adds the table with a migration that can run twice", () => {
    const schema = read("prisma/schema.prisma");
    expect(schema).toContain("model NextStepOverride {");
    expect(schema).toMatch(/nextStepOverrides\s+NextStepOverride\[\]/);
    const migration = read("prisma/migrations/20270103_next_step_override/migration.sql");
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS "NextStepOverride"');
    expect(migration).not.toMatch(/DROP TABLE|ALTER TYPE/);
  });

  it("keeps the override logic free of React and the database", () => {
    const source = read("src/lib/portal/next-step-override.ts");
    expect(source).not.toMatch(/from "react"/);
    expect(source).not.toContain("@/lib/prisma");
  });
});
