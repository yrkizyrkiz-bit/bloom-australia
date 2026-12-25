import { NextRequest, NextResponse, after } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { checkDexaReport } from "@/lib/dexa/report";
import { loadMemberDexaContext } from "@/lib/dexa/spec-analysis";
import {
  historyOnFileError,
  operatorIgnoresMissingHistory,
  withIgnoredMissingHistory,
  withIgnoredOptionalHistory,
} from "@/lib/dexa/spec-facts";
import { getHolisticJobSecret } from "@/lib/holistic-health-report";
import {
  executeDexaDraft,
  isDexaDraftPendingStale,
  isNetlifyRuntime,
  loadDexaDraftJob,
  markDexaDraftJobError,
  startDexaDraftJob,
} from "@/lib/dexa/draft-job";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const NO_STORE = { "Cache-Control": "private, no-store" };

function siteOriginFromRequest(request: NextRequest) {
  const forwardedHost = request.headers.get("x-forwarded-host");
  const host = forwardedHost || request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") || "https";
  if (host && !host.includes("localhost") && !host.startsWith("127.")) {
    return `${proto}://${host}`.replace(/\/$/, "");
  }

  const fromRequest = request.nextUrl?.origin;
  if (fromRequest && !fromRequest.includes("localhost") && !fromRequest.includes("127.0.0.1")) {
    return fromRequest.replace(/\/$/, "");
  }

  return (process.env.URL || process.env.DEPLOY_PRIME_URL || process.env.NEXTAUTH_URL || "http://localhost:3000").replace(
    /\/$/,
    ""
  );
}

async function enqueueDexaDraftJob(userId: string, jobId: string, origin: string) {
  const secret = getHolisticJobSecret();
  if (!secret) {
    throw new Error("HOLISTIC_REPORT_JOB_SECRET or NEXTAUTH_SECRET is required to enqueue Claude jobs");
  }

  const url = `${origin}/.netlify/functions/holistic-health-report-background`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-holistic-job-secret": secret,
    },
    body: JSON.stringify({ job: "dexa-draft", userId, jobId }),
    signal: AbortSignal.timeout(8_000),
  });

  if (!res.ok && res.status !== 202) {
    const body = await res.text().catch(() => "");
    throw new Error(`Failed to enqueue Claude draft job (${res.status})${body ? `: ${body}` : ""}`);
  }
}

function draftJson(payload: {
  analysis: unknown;
  unmatched: unknown;
  context: unknown;
  targets: unknown;
  qualityWarning: unknown;
  coverageWarning?: unknown;
}) {
  return NextResponse.json(
    {
      analysis: payload.analysis,
      shapeError: null,
      unmatched: payload.unmatched,
      context: payload.context,
      targets: payload.targets,
      qualityWarning: payload.qualityWarning,
      coverageWarning: payload.coverageWarning ?? null,
    },
    { headers: NO_STORE }
  );
}

/** GET /api/admin/dexa/:userId/draft?jobId=: poll a Netlify background draft. */
export async function GET(request: NextRequest, context: { params: Promise<{ userId: string }> }) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId } = await context.params;
    const jobId = request.nextUrl.searchParams.get("jobId") || "";
    if (!jobId) return NextResponse.json({ error: "jobId is required" }, { status: 400, headers: NO_STORE });

    const job = await loadDexaDraftJob(userId);
    if (!job || job.jobId !== jobId) {
      return NextResponse.json({ error: "The draft job was not found." }, { status: 404, headers: NO_STORE });
    }
    if (job.status === "pending") {
      if (isDexaDraftPendingStale(job)) {
        await markDexaDraftJobError(userId, jobId, "The interpretation draft timed out. Try Read report again.");
        return NextResponse.json(
          { error: "The interpretation draft timed out. Try Read report again." },
          { status: 422, headers: NO_STORE }
        );
      }
      return NextResponse.json({ generating: true, jobId }, { status: 202, headers: NO_STORE });
    }
    if (job.status === "error" || !job.result) {
      return NextResponse.json(
        { error: job.error || "The draft could not be written." },
        { status: 422, headers: NO_STORE }
      );
    }
    return draftJson(job.result);
  } catch {
    console.error("[api/admin/dexa/draft] poll failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}

/** POST /api/admin/dexa/:userId/draft: derive metrics and write the interpretation draft. */
export async function POST(request: NextRequest, context: { params: Promise<{ userId: string }> }) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      report?: unknown;
      previous?: unknown;
      ignoreOptionalHistory?: unknown;
      ignoreMissingHistory?: unknown;
    } | null;
    const checked = checkDexaReport(body?.report);
    if (!checked.ok) {
      return NextResponse.json({ error: checked.error }, { status: 400, headers: NO_STORE });
    }

    const ignoreOptionalHistory = body?.ignoreOptionalHistory === true;
    const ignoreMissingHistory = operatorIgnoresMissingHistory(body ?? {});
    const loaded = await loadMemberDexaContext(userId, checked.report);
    const member = ignoreMissingHistory
      ? withIgnoredMissingHistory(loaded)
      : ignoreOptionalHistory
        ? withIgnoredOptionalHistory(loaded)
        : loaded;
    const historyError = historyOnFileError(member, { ignoreOptionalHistory, ignoreMissingHistory });
    if (historyError) return NextResponse.json({ error: historyError }, { status: 422, headers: NO_STORE });

    if (!isNetlifyRuntime()) {
      const drafted = await executeDexaDraft(userId, checked.report, {
        previous: body?.previous,
        ignoreOptionalHistory,
        ignoreMissingHistory,
      });
      if (!drafted.ok) {
        return NextResponse.json({ error: drafted.error }, { status: drafted.status, headers: NO_STORE });
      }
      return draftJson(drafted.payload);
    }

    const job = await startDexaDraftJob(userId, checked.report, {
      previous: body?.previous,
      ignoreOptionalHistory,
      ignoreMissingHistory,
    });
    const origin = siteOriginFromRequest(request);
    after(async () => {
      try {
        await enqueueDexaDraftJob(userId, job.jobId, origin);
      } catch (error) {
        console.error("[api/admin/dexa/draft] enqueue failed", error);
        await markDexaDraftJobError(
          userId,
          job.jobId,
          error instanceof Error ? error.message : "Failed to start Claude draft job. Please try again."
        );
      }
    });

    return NextResponse.json({ generating: true, jobId: job.jobId }, { status: 202, headers: NO_STORE });
  } catch {
    console.error("[api/admin/dexa/draft] failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
