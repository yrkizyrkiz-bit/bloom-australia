/**
 * Source for the Netlify background function.
 * Bundled at build time into netlify/functions/holistic-health-report-background.mjs.
 *
 * This is a modern Netlify function (Request in, Response out), not an AWS Lambda
 * handler. Lambda compatibility mode rejects a deploy when the site's environment
 * variables exceed 4KB, which the Google Calendar key does.
 *
 * The same function also writes DEXA interpretation drafts. Sync Next.js routes
 * stop at 60 seconds, and Claude drafts take longer than that.
 */
import {
  getHolisticJobSecret,
  runHolisticHealthReportJob,
} from "../src/lib/holistic-health-report";
import { markDexaDraftJobError, runDexaDraftJob } from "../src/lib/dexa/draft-job";
import { assignGeneratingDoctor } from "../src/lib/whole-health/generate";
import { runWholeHealthJob } from "../src/lib/whole-health/store";

export const config = { background: true };

export default async function holisticHealthReportBackground(request: Request) {
  const secret = getHolisticJobSecret();
  const provided = request.headers.get("x-holistic-job-secret");
  if (!secret || provided !== secret) {
    return new Response("Unauthorized", { status: 401 });
  }

  let userId = "";
  let jobId = "";
  let job = "";
  let doctorId = "";
  try {
    const payload = (await request.json()) as {
      userId?: string;
      jobId?: string;
      job?: string;
      kind?: string;
      doctorId?: string;
    };
    userId = payload.userId || "";
    jobId = payload.jobId || "";
    job = payload.job || "";
    if (payload.kind === "whole_health") job = "whole_health";
    doctorId = payload.doctorId || "";
  } catch {
    return new Response("Invalid JSON body", { status: 400 });
  }

  if (!userId) {
    return new Response("userId is required", { status: 400 });
  }

  if (job === "dexa-draft") {
    if (!jobId) {
      return new Response("jobId is required", { status: 400 });
    }
    try {
      await runDexaDraftJob(userId, jobId);
      return Response.json({ ok: true, userId, jobId });
    } catch (error) {
      const message = error instanceof Error ? error.message : "The draft could not be written.";
      console.error("[holistic-health-report-background] dexa draft", error);
      await markDexaDraftJobError(userId, jobId, message).catch(() => undefined);
      return Response.json({ ok: false, userId, jobId, error: message });
    }
  }

  try {
    if (job === "whole_health") {
      await runWholeHealthJob(userId);
      await assignGeneratingDoctor(userId, doctorId || null);
    } else {
      await runHolisticHealthReportJob(userId);
    }
    return Response.json({ ok: true, userId, job: job || "holistic" });
  } catch (error) {
    console.error("[holistic-health-report-background]", error);
    // Persist error state inside runHolisticHealthReportJob; still return 200 so Netlify
    // does not retry a deterministic failure (e.g. missing API key).
    return Response.json({
      ok: false,
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
