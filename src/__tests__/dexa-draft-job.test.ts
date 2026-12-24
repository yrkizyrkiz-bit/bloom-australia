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

  it("builds and deploys the Netlify background draft function", () => {
    expect(read("netlify.toml")).toContain('functions."dexa-draft-background"');
    expect(read("netlify.toml")).toContain("build:dexa-draft-bg");
    expect(read("package.json")).toContain("build:dexa-draft-bg");
    expect(read("src/app/api/admin/dexa/[userId]/draft/route.ts")).toContain("isNetlifyRuntime");
    expect(read("src/components/admin/dexa/DexaImportDialog.tsx")).toContain("pollDraftJob");
  });
});
