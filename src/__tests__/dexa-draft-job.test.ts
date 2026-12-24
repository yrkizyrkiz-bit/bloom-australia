import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { isDexaDraftJobRecord, isDexaDraftPendingStale } from "@/lib/dexa/draft-job";

function read(path: string) {
  return readFileSync(join(process.cwd(), path), "utf8");
}

describe("DEXA draft background job", () => {
  it("treats a pending draft older than eight minutes as stale", () => {
    const startedAt = new Date(Date.now() - 9 * 60 * 1000).toISOString();
    expect(
      isDexaDraftPendingStale({
        status: "pending",
        jobId: "job-1",
        startedAt,
        report: {},
        ignoreOptionalHistory: false,
      })
    ).toBe(true);
    expect(
      isDexaDraftPendingStale({
        status: "pending",
        jobId: "job-1",
        startedAt: new Date().toISOString(),
        report: {},
        ignoreOptionalHistory: false,
      })
    ).toBe(false);
  });

  it("recognises a stored draft job record", () => {
    expect(isDexaDraftJobRecord({ status: "pending", jobId: "job-1" })).toBe(true);
    expect(isDexaDraftJobRecord({ status: "ready" })).toBe(false);
  });

  it("runs live drafts on the existing Netlify background function", () => {
    expect(read("netlify.toml")).toContain('functions."holistic-health-report-background"');
    expect(read("netlify.toml")).not.toContain("dexa-draft-background");
    expect(read("src/app/api/admin/dexa/[userId]/draft/route.ts")).toContain("holistic-health-report-background");
    expect(read("src/app/api/admin/dexa/[userId]/draft/route.ts")).toContain("isNetlifyRuntime");
    expect(read("scripts/holistic-health-report-background-entry.ts")).toContain("dexa-draft");
    expect(read("src/components/admin/dexa/DexaPrepareSheet.tsx")).toContain("pollDraftJob");
    expect(read("src/components/admin/dexa/DexaImportDialog.tsx")).toContain("Save to member record");
    expect(read("src/components/admin/dexa/DexaImportDialog.tsx")).not.toContain("publish\", \"true\"");
  });
});
