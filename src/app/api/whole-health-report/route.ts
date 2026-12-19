import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getHolisticJobSecret } from "@/lib/holistic-health-report";
import {
  buildMemberView,
  markWholeHealthError,
  markWholeHealthPending,
  runWholeHealthJob,
} from "@/lib/whole-health/store";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

function onNetlify() {
  return (
    process.env.NETLIFY === "true" ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) ||
    Boolean(process.env.URL?.includes("netlify.app")) ||
    Boolean(process.env.DEPLOY_PRIME_URL?.includes("netlify.app"))
  );
}

function siteOrigin(request: NextRequest) {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") || "https";
  if (host && !host.includes("localhost") && !host.startsWith("127.")) {
    return `${proto}://${host}`.replace(/\/$/, "");
  }
  return (process.env.URL || process.env.DEPLOY_PRIME_URL || process.env.NEXTAUTH_URL || "http://localhost:3000").replace(
    /\/$/,
    ""
  );
}

/**
 * Hand the writing to the background function, which may run for minutes.
 * It answers 202 straight away, so this never waits for George.
 */
async function enqueue(userId: string, origin: string) {
  const secret = getHolisticJobSecret();
  if (!secret) throw new Error("The report job is not configured");
  const res = await fetch(`${origin}/.netlify/functions/holistic-health-report-background`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-holistic-job-secret": secret },
    body: JSON.stringify({ userId, kind: "whole_health" }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok && res.status !== 202) {
    throw new Error(`The report job could not be started (${res.status})`);
  }
}

/** The member's own report. The narrative is included only once a practitioner has released it. */
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const view = await buildMemberView(session.user.id);
    if (!view) return NextResponse.json({ error: "Member not found" }, { status: 404 });
    return NextResponse.json(view);
  } catch (error) {
    console.error("[whole-health-report] GET", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Your report could not be loaded" }, { status: 500 });
  }
}

/** Ask George to write the report. One at a time, and only when something on file has changed. */
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const userId = session.user.id;

    const view = await buildMemberView(userId);
    if (!view) return NextResponse.json({ error: "Member not found" }, { status: 404 });
    if (view.generating) return NextResponse.json(view, { status: 202 });
    if (!view.canGenerate) {
      return NextResponse.json({ ...view, error: view.blockedReason ?? "A report cannot be written right now" }, { status: 409 });
    }

    const hash = view.facts.hash;
    await markWholeHealthPending(userId, hash);

    if (!onNetlify()) {
      try {
        await runWholeHealthJob(userId);
      } catch (error) {
        // The failure is already recorded against the report; the view below carries it.
        console.error("[whole-health-report] job failed", error instanceof Error ? error.message : error);
      }
      const next = await buildMemberView(userId);
      return NextResponse.json(next, { status: next?.generationError ? 500 : 201 });
    }

    const origin = siteOrigin(request);
    after(async () => {
      try {
        await enqueue(userId, origin);
      } catch (error) {
        console.error("[whole-health-report] enqueue failed", error instanceof Error ? error.message : error);
        await markWholeHealthError(
          userId,
          hash,
          "The report could not be started. Please try again."
        );
      }
    });

    return NextResponse.json({ ...view, generating: true, canGenerate: false, generationError: null }, { status: 202 });
  } catch (error) {
    console.error("[whole-health-report] POST", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Your report could not be started" }, { status: 500 });
  }
}
