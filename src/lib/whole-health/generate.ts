/**
 * Start George writing a Whole health report. Members cannot do this; admin and doctor
 * start it from the member profile, and the draft stays in review until it is published.
 */
import { after } from "next/server";
import { getHolisticJobSecret } from "@/lib/holistic-health-report";
import { assignWholeHealthDoctor } from "./approval";
import { loadWholeHealthFacts } from "./context";
import {
  buildStaffView,
  markWholeHealthError,
  markWholeHealthPending,
  runWholeHealthJob,
} from "./store";
import type { WholeHealthStaffView } from "./types";

function onNetlify() {
  return (
    process.env.NETLIFY === "true" ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) ||
    Boolean(process.env.URL?.includes("netlify.app")) ||
    Boolean(process.env.DEPLOY_PRIME_URL?.includes("netlify.app"))
  );
}

function siteOrigin(request: Request) {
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

async function enqueue(userId: string, origin: string, doctorId?: string | null) {
  const secret = getHolisticJobSecret();
  if (!secret) throw new Error("The report job is not configured");
  const res = await fetch(`${origin}/.netlify/functions/holistic-health-report-background`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-holistic-job-secret": secret },
    body: JSON.stringify({ userId, kind: "whole_health", doctorId: doctorId || undefined }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok && res.status !== 202) {
    throw new Error(`The report job could not be started (${res.status})`);
  }
}

export async function assignGeneratingDoctor(userId: string, doctorId?: string | null) {
  if (!doctorId) return;
  try {
    await assignWholeHealthDoctor({ userId, doctorId });
  } catch (error) {
    console.warn("[whole-health] could not assign the doctor who asked for the report", error);
  }
}

export async function startWholeHealthGeneration(input: {
  userId: string;
  request: Request;
  doctorId?: string | null;
}): Promise<{ view: WholeHealthStaffView; status: number }> {
  const view = await buildStaffView(input.userId);
  if (!view) throw new Error("Member not found");
  if (view.generating) return { view, status: 202 };
  if (!view.canGenerate) {
    const error = new Error(view.blockedReason ?? "A report cannot be written right now") as Error & {
      status?: number;
      view?: WholeHealthStaffView;
    };
    error.status = 409;
    error.view = view;
    throw error;
  }

  const facts = await loadWholeHealthFacts(input.userId);
  if (!facts) throw new Error("Member not found");
  await markWholeHealthPending(input.userId, facts.hash);

  if (!onNetlify()) {
    try {
      await runWholeHealthJob(input.userId);
      await assignGeneratingDoctor(input.userId, input.doctorId);
    } catch (error) {
      console.error("[whole-health] job failed", error instanceof Error ? error.message : error);
    }
    const next = await buildStaffView(input.userId);
    if (!next) throw new Error("Member not found");
    return { view: next, status: next.generationError ? 500 : 201 };
  }

  const origin = siteOrigin(input.request);
  after(async () => {
    try {
      await enqueue(input.userId, origin, input.doctorId);
    } catch (error) {
      console.error("[whole-health] enqueue failed", error instanceof Error ? error.message : error);
      await markWholeHealthError(input.userId, facts.hash, "The report could not be started. Please try again.");
    }
  });

  const pending = await buildStaffView(input.userId);
  if (!pending) throw new Error("Member not found");
  return { view: { ...pending, generating: true, canGenerate: false, generationError: null }, status: 202 };
}
