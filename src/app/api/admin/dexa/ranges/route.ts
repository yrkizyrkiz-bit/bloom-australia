import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireClinicalStaff, requireDoctorOrAdmin } from "@/lib/auth/require-clinical-staff";
import { loadDexaClinicalConfig, loadDexaRanges, seedDexaRangesIfEmpty } from "@/lib/dexa/spec-store";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/admin/dexa/ranges: editable DEXA status bands and clinical coefficients. */
export async function GET() {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    await seedDexaRangesIfEmpty();
    const [ranges, config] = await Promise.all([loadDexaRanges(), loadDexaClinicalConfig()]);
    return NextResponse.json({ ranges, config }, { headers: NO_STORE });
  } catch {
    console.error("[api/admin/dexa/ranges] GET failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}

/** PUT /api/admin/dexa/ranges: replace one metric band or the clinical coefficients. */
export async function PUT(request: NextRequest) {
  try {
    const staff = await requireDoctorOrAdmin();
    if (staff.error) return staff.error;
    const body = (await request.json().catch(() => null)) as {
      metricKey?: string;
      sex?: string;
      ageMin?: number;
      ageMax?: number;
      segments?: unknown;
      config?: { proteinGPerKg?: number; cardioMinPerWeek?: number; calciumMgPerDay?: number; vitaminDIuPerDay?: number };
    } | null;
    if (body?.config) {
      await prisma.dexaClinicalConfig.upsert({
        where: { id: "default" },
        update: { ...body.config, updatedBy: staff.userId },
        create: { id: "default", ...body.config, updatedBy: staff.userId },
      });
    }
    if (body?.metricKey && body.sex && Array.isArray(body.segments)) {
      await prisma.dexaReferenceRange.upsert({
        where: {
          metricKey_sex_ageMin_ageMax: {
            metricKey: body.metricKey,
            sex: body.sex,
            ageMin: body.ageMin ?? 18,
            ageMax: body.ageMax ?? 120,
          },
        },
        update: { segments: body.segments, updatedBy: staff.userId },
        create: {
          metricKey: body.metricKey,
          sex: body.sex,
          ageMin: body.ageMin ?? 18,
          ageMax: body.ageMax ?? 120,
          segments: body.segments,
          updatedBy: staff.userId,
        },
      });
    }
    const [ranges, config] = await Promise.all([loadDexaRanges(), loadDexaClinicalConfig()]);
    return NextResponse.json({ ranges, config }, { headers: NO_STORE });
  } catch {
    console.error("[api/admin/dexa/ranges] PUT failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
