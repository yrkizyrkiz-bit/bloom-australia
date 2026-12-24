/**
 * Source for the Netlify DEXA draft background function.
 * Bundled at build time into netlify/functions/dexa-draft-background.mjs.
 *
 * Sync Next.js routes on Netlify stop at about 10–26 seconds. Claude DEXA drafts
 * take longer, so this job runs in the background for up to ~15 minutes.
 */
import { getDexaDraftJobSecret, markDexaDraftJobError, runDexaDraftJob } from "../src/lib/dexa/draft-job";

export const config = { background: true };

export default async function dexaDraftBackground(request: Request) {
  const secret = getDexaDraftJobSecret();
  const provided = request.headers.get("x-dexa-draft-job-secret");
  if (!secret || provided !== secret) {
    return new Response("Unauthorized", { status: 401 });
  }

  let userId = "";
  let jobId = "";
  try {
    const payload = (await request.json()) as { userId?: string; jobId?: string };
    userId = payload.userId || "";
    jobId = payload.jobId || "";
  } catch {
    return new Response("Invalid JSON body", { status: 400 });
  }

  if (!userId || !jobId) {
    return new Response("userId and jobId are required", { status: 400 });
  }

  try {
    await runDexaDraftJob(userId, jobId);
    return Response.json({ ok: true, userId, jobId });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The draft could not be written.";
    console.error("[dexa-draft-background]", error);
    await markDexaDraftJobError(userId, jobId, message).catch(() => undefined);
    return Response.json({ ok: false, userId, jobId, error: message });
  }
}
