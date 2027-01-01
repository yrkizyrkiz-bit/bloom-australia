import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

describe("plan level wiring", () => {
  it("records the plan after package fulfilment, and never lets it stop a purchase", () => {
    const source = read("src/lib/portal/service-purchase.ts");
    expect(source).toContain('from "@/lib/portal/plan-level-service"');
    expect(source.indexOf("await recordPlanPurchase(")).toBeGreaterThan(
      source.indexOf("await ensurePackageFulfilmentAfterPurchase(")
    );
    expect(source).toMatch(/recordPlanPurchase\([^)]*\)\.catch\(/);
    expect(source).toContain("healthCheckAction, charge.paymentIntentId)");
    expect(source).toContain("healthCheckAction, intent.id)");
  });

  it("returns plan and loop from the Home and Journey routes without failing the request", () => {
    for (const file of ["src/app/api/portal/home/route.ts", "src/app/api/portal/timeline/route.ts"]) {
      const source = read(file);
      expect(source, file).toMatch(/loadMemberLoop\([^)]*\)\.catch\(/);
      expect(source, file).toContain("plan: planLoop?.plan ?? null");
      expect(source, file).toContain("loop: planLoop?.loop ?? null");
    }
  });

  it("keeps plan and loop optional on the cached Home payload", () => {
    const source = read("src/lib/portal/home-client-cache.ts");
    expect(source).toContain("plan?: PlanLevel | null;");
    expect(source).toContain("loop?: MemberLoop | null;");
    expect(source).toContain("return Boolean(candidate.stats && typeof candidate.stats === \"object\");");
  });

  it("guards the staff route with the shared clinical staff check", () => {
    const source = read("src/app/api/admin/member-plan/[userId]/route.ts");
    expect(source).toContain("requireClinicalStaff");
    expect(source).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
  });

  it("keeps the loop loader read-only", () => {
    const source = read("src/lib/portal/member-loop-service.ts");
    const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    for (const writer of [
      "getHealthCheckRecordStatus",
      "ensureHealthCheckRecordsForDatedResults",
      "ensurePublishedCareJourney",
      "loadMemberBiomarkerSummary",
      "loadMemberCareJourney",
      ".create(",
      ".update(",
      ".upsert(",
      ".delete(",
    ]) {
      expect(code, writer).not.toContain(writer);
    }
  });

  it("adds the MemberPlan model and a migration that can run twice", () => {
    const schema = read("prisma/schema.prisma");
    expect(schema).toContain("model MemberPlan {");
    expect(schema).toMatch(/memberPlans\s+MemberPlan\[\]/);
    const migration = read("prisma/migrations/20270102_member_plan/migration.sql");
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS "MemberPlan"');
    expect(migration).toContain('CREATE UNIQUE INDEX IF NOT EXISTS "MemberPlan_paymentIntentId_key"');
    expect(migration).not.toMatch(/DROP TABLE|ALTER TYPE/);
  });
});
