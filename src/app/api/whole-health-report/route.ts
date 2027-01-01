import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { buildMemberView } from "@/lib/whole-health/store";

export const dynamic = "force-dynamic";

/** The member's own report. The narrative is included only once a practitioner has released it. */
export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const url = new URL(request.url);
    const view = await buildMemberView(session.user.id, {
      healthCheckId: url.searchParams.get("healthCheck"),
      dateKey: url.searchParams.get("date"),
    });
    if (!view) return NextResponse.json({ error: "Member not found" }, { status: 404 });
    return NextResponse.json(view);
  } catch (error) {
    console.error("[whole-health-report] GET", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Your report could not be loaded" }, { status: 500 });
  }
}

/** Members cannot start a Whole health report. Admin and doctor generate it from the member profile. */
export async function POST() {
  return NextResponse.json(
    { error: "Your Sanative team prepares this report. It stays under review until they publish it." },
    { status: 403 }
  );
}
