/**
 * Source for the Netlify background function.
 * Bundled at build time into netlify/functions/holistic-health-report-background.mjs.
 *
 * This is a modern Netlify function (Request in, Response out), not an AWS Lambda
 * handler. Lambda compatibility mode rejects a deploy when the site's environment
 * variables exceed 4KB, which the Google Calendar key does.
 */
import {
  getHolisticJobSecret,
  runHolisticHealthReportJob,
} from "../src/lib/holistic-health-report";
import { runWholeHealthJob } from "../src/lib/whole-health/store";

export const config = { background: true };

export default async function holisticHealthReportBackground(request: Request) {
  const secret = getHolisticJobSecret();
  const provided = request.headers.get("x-holistic-job-secret");
  if (!secret || provided !== secret) {
    return new Response("Unauthorized", { status: 401 });
  }

  let userId = "";
  // Which report to write. Left out by older callers, which always mean George's holistic report.
  let kind = "holistic";
  try {
    const payload = (await request.json()) as { userId?: string; kind?: string };
    userId = payload.userId || "";
    if (payload.kind === "whole_health") kind = "whole_health";
  } catch {
    return new Response("Invalid JSON body", { status: 400 });
  }

  if (!userId) {
    return new Response("userId is required", { status: 400 });
  }

  try {
    if (kind === "whole_health") {
      await runWholeHealthJob(userId);
    } else {
      await runHolisticHealthReportJob(userId);
    }
    return Response.json({ ok: true, userId, kind });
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
