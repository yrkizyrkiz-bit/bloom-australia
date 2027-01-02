import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

describe("check-ups wiring", () => {
  it("reads published results only, for one member, and never writes while reading", () => {
    const source = read("src/lib/portal/checkups-service.ts");
    const load = source.slice(source.indexOf("export async function loadCheckups"), source.indexOf("export type CheckupActor"));
    expect(load.match(/state: "published"/g)?.length).toBe(3);
    expect(load).toContain("where: { userId, resultDateKey: { not: null } }");
    expect(load).not.toMatch(/\.(create|update|updateMany|upsert|delete|deleteMany)\(/);
    expect(load).toContain('cycle.action === "retest"');
  });

  it("keeps a move as history and checks it against the member's own results", () => {
    const source = read("src/lib/portal/checkups-service.ts");
    expect(source).toContain("if (!findResult(current, kind, resultId))");
    expect(source).toContain("moveTargets(current, kind).includes(target)");
    expect(source).toContain("data: { clearedAt: now, clearedByUserId: input.actor.id }");
    expect(source).not.toMatch(/checkupOverride\.(delete|deleteMany)\(/);
  });

  it("lets any clinical staff read, and only doctors and admins move", () => {
    const source = read("src/app/api/admin/checkups/[userId]/route.ts");
    const get = source.slice(source.indexOf("export async function GET"), source.indexOf("export async function PUT"));
    const put = source.slice(source.indexOf("export async function PUT"));
    expect(get).toContain("requireClinicalStaff()");
    expect(put).toContain("requireDoctorOrAdmin()");
    expect(source).not.toMatch(/export async function (POST|PATCH|DELETE)/);
  });

  it("gives the member their own check-ups only, read-only", () => {
    const source = read("src/app/api/portal/checkups/route.ts");
    expect(source).toContain("requireMember()");
    expect(source).toContain("loadCheckups(member.id)");
    expect(source).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
  });

  it("creates the table without touching any other, and can run twice", () => {
    const sql = read("prisma/migrations/20270104_checkup_override/migration.sql");
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS "CheckupOverride"');
    expect(sql.match(/CREATE INDEX IF NOT EXISTS/g)?.length).toBe(2);
    expect(sql).toContain('DROP CONSTRAINT IF EXISTS "CheckupOverride_userId_fkey"');
    expect(sql).not.toMatch(/DROP TABLE|ALTER TABLE "(?!CheckupOverride")/);
    const schema = read("prisma/schema.prisma");
    expect(schema).toContain("model CheckupOverride {");
    expect(schema).toMatch(/checkupOverrides\s+CheckupOverride\[\]/);
  });

  it("shows check-ups to staff inside the plan panel, and one line to the member on Health", () => {
    expect(read("src/components/admin/MemberLoopPanel.tsx")).toContain(
      "<MemberCheckupsSection memberId={memberId} canMove={canSet} />"
    );
    const header = read("src/components/portal/health/DiscoverHeader.tsx");
    expect(header).toContain('show ? "/api/portal/checkups" : null');
    expect(header).toContain("checkupSummaryLine(checkupData?.checkups)");
  });
});
