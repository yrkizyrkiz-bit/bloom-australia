import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import prisma from "@/lib/prisma";
import { authOptions } from "@/lib/auth";
import { notifyMember } from "@/lib/notifications/member-notify";
import { persistDerivedBiomarkersForUser } from "@/lib/persist-derived-biomarkers";
import { attachResultsToHealthCheck } from "@/lib/health-check/fulfilment";
import { isCatalogBiomarker } from "@/lib/catalog-biomarkers";
import {
  resolveBiomarkerStatus,
  type BiomarkerDefForStatus,
} from "@/lib/biomarker-status";
import {
  ensureCatalogBiomarkerDefinitions,
  isCodeCatalogBiomarkerId,
} from "@/lib/ensure-catalog-biomarker-definitions";
import { normalizeHba1cValueToPercent } from "@/lib/blood-test/normalize-hba1c";
import type { BiomarkerStatus, Prisma } from "@prisma/client";
import { filterToLatestPanelDate, filterToLatestPanelForMarkers } from "@/lib/biomarkers/panel-scoped";
import { annotateResultRows } from "@/lib/biomarkers/status/annotate";
import { normaliseMarkerValue } from "@/lib/biomarkers/status/units";

interface BiomarkerResultInput {
  biomarkerId: string;
  value: number;
  testedAt?: string;
  notes?: string | null;
}

/**
 * Sex used to pick a range table when stamping results with their status.
 * A lookup failure falls back to the portal default rather than failing the read.
 */
async function loadSexForStatus(userId: string): Promise<string | null> {
  try {
    const member = await prisma.user.findUnique({
      where: { id: userId },
      select: { gender: true },
    });
    return member?.gender ?? null;
  } catch (error) {
    console.error("[Biomarker Results] Could not load member sex for status:", error);
    return null;
  }
}

// GET /api/biomarkers/results - Get user's biomarker results
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId") || session.user.id;
    const biomarkerId = searchParams.get("biomarkerId");
    const category = searchParams.get("category");
    const fromDate = searchParams.get("from");
    const toDate = searchParams.get("to");
    const latest = searchParams.get("latest") === "true";
    const ensureDerived = searchParams.get("ensureDerived") === "true";
    const biomarkerIdsParam = searchParams.get("biomarkerIds");
    const biomarkerIdFilter = biomarkerIdsParam
      ? biomarkerIdsParam
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean)
      : [];

    // Non-staff can only view their own results
    const staffRoles = ["ADMIN", "CARE_PARTNER", "DOCTOR"];
    if (userId !== session.user.id && !staffRoles.includes(session.user.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (ensureDerived) {
      await persistDerivedBiomarkersForUser(userId);
    }

    const where: Prisma.BiomarkerResultWhereInput = { userId };

    if (biomarkerId) {
      where.biomarkerId = biomarkerId;
    }

    if (fromDate || toDate) {
      const testedAtFilter: Prisma.DateTimeFilter = {};
      if (fromDate) testedAtFilter.gte = new Date(fromDate);
      if (toDate) testedAtFilter.lte = new Date(toDate);
      where.testedAt = testedAtFilter;
    }

    // If category filter, we need to join with biomarker definitions
    let results;

    if (latest) {
      // Latest panel only: markers actually tested on the newest UTC day.
      // Do not backfill missing markers from older panels.
      // When biomarkerIds is set (organ pages), use the newest day that includes
      // any of those markers — may be a prior draw if the overall latest lacked them.
      const allResults = await prisma.biomarkerResult.findMany({
        where,
        include: {
          biomarker: {
            select: {
              name: true,
              shortName: true,
              category: true,
              unit: true,
              maleRanges: true,
              femaleRanges: true,
            },
          },
        },
        orderBy: { testedAt: "desc" },
      });

      let panelMeta: {
        panelDate: string | null;
        overallLatestPanelDate: string | null;
        fromPriorPanel: boolean;
      } | null = null;

      if (biomarkerIdFilter.length > 0) {
        const resolved = filterToLatestPanelForMarkers(allResults, biomarkerIdFilter);
        results = resolved.results;
        panelMeta = {
          panelDate: resolved.panelDate,
          overallLatestPanelDate: resolved.overallLatestPanelDate,
          fromPriorPanel: resolved.fromPriorPanel,
        };
      } else {
        results = filterToLatestPanelDate(allResults);
      }

      if (category) {
        results = results.filter(
          (r: { biomarker: { category: string } }) =>
            r.biomarker.category === category.toUpperCase()
        );
      }

      results = results.filter((r) => isCatalogBiomarker(r.biomarkerId));

      return NextResponse.json({
        results: annotateResultRows(results, await loadSexForStatus(userId)),
        ...(panelMeta
          ? {
              panelDate: panelMeta.panelDate,
              overallLatestPanelDate: panelMeta.overallLatestPanelDate,
              fromPriorPanel: panelMeta.fromPriorPanel,
            }
          : {}),
      });
    }

    results = await prisma.biomarkerResult.findMany({
      where,
      include: {
        biomarker: {
          select: {
            name: true,
            shortName: true,
            category: true,
            unit: true,
            maleRanges: true,
            femaleRanges: true,
          },
        },
      },
      orderBy: { testedAt: "desc" },
      take: 1000,
    });

    if (category) {
      results = results.filter((r) => r.biomarker.category === category.toUpperCase());
    }

    results = results.filter((r) => isCatalogBiomarker(r.biomarkerId));

    return NextResponse.json({
      results: annotateResultRows(results, await loadSexForStatus(userId)),
    });
  } catch (error) {
    console.error("Error fetching biomarker results:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/biomarkers/results - Add biomarker results (admin, care partner, doctor)
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);

    const allowedRoles = ["ADMIN", "CARE_PARTNER", "DOCTOR"];
    if (!session || !allowedRoles.includes(session.user.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { userId, results, labReportId } = body as {
      userId?: string;
      results?: BiomarkerResultInput[];
      labReportId?: string | null;
    };

    console.log("[Biomarker Results] Received save request:", { userId, resultsCount: results?.length });

    if (!userId || !results || !Array.isArray(results)) {
      console.error("[Biomarker Results] Invalid request body:", body);
      return NextResponse.json(
        { error: "userId and results array are required" },
        { status: 400 }
      );
    }

    if (results.length === 0) {
      return NextResponse.json(
        { error: "Results array cannot be empty" },
        { status: 400 }
      );
    }

    // Verify user exists and get gender for range calculation
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, gender: true, firstName: true, lastName: true }
    });

    if (!user) {
      console.error("[Biomarker Results] User not found:", userId);
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Keep DB definitions in sync with the code catalog so derived/new markers save.
    const incomingIds = [
      ...new Set(results.map((r) => r.biomarkerId).filter(Boolean)),
    ];
    await ensureCatalogBiomarkerDefinitions(
      incomingIds.filter((id) => isCodeCatalogBiomarkerId(id))
    );

    // Get all biomarker definitions for status calculation
    const biomarkerDefs = await prisma.biomarkerDefinition.findMany();
    const biomarkerDefMap = new Map(biomarkerDefs.map(b => [b.biomarkerId, b]));

    // Only drop IDs that are not in the code catalog (e.g. AI hallucinations).
    const unknownResults = results.filter((r) => !biomarkerDefMap.has(r.biomarkerId));
    let knownResults = results.filter((r) => biomarkerDefMap.has(r.biomarkerId));

    // Defense: HbA1c must be NGSP %. Convert IFCC mmol/mol if a raw value sneaks through.
    knownResults = knownResults.flatMap((r) => {
      if (r.biomarkerId !== "hba1c") return [r];
      const normalized = normalizeHba1cValueToPercent(r.value, undefined);
      if (!normalized) {
        console.warn(`[Biomarker Results] Dropping invalid HbA1c value: ${r.value}`);
        return [];
      }
      if (normalized.convertedFromIfcc) {
        console.log(
          `[Biomarker Results] Converted HbA1c ${r.value} mmol/mol → ${normalized.value}%`
        );
      }
      return [{ ...r, value: normalized.value }];
    });

    // Store every result in its marker's canonical unit (e.g. haematocrit 45% → 0.45 L/L),
    // so it is compared against ranges in the same unit.
    knownResults = knownResults.map((r) => {
      const normalised = normaliseMarkerValue(r.biomarkerId, r.value);
      if (!normalised.converted) return r;
      console.log(
        `[Biomarker Results] Converted ${r.biomarkerId} ${r.value} ${normalised.fromUnit} → ${normalised.value} ${normalised.canonicalUnit}`
      );
      return { ...r, value: normalised.value };
    });

    if (unknownResults.length > 0) {
      console.warn(
        "[Biomarker Results] Skipping non-catalog biomarker IDs:",
        unknownResults.map((r) => r.biomarkerId)
      );
    }

    if (knownResults.length === 0) {
      return NextResponse.json(
        {
          error: `No savable biomarker IDs. Unknown: ${unknownResults
            .map((r) => r.biomarkerId)
            .join(", ")}`,
        },
        { status: 400 }
      );
    }

    // Check for existing results to avoid duplicates
    // A duplicate is defined as: same userId + biomarkerId + testedAt (same day) + same value
    const existingResults = await prisma.biomarkerResult.findMany({
      where: {
        userId,
        biomarkerId: { in: knownResults.map((r) => r.biomarkerId) },
      },
      select: {
        biomarkerId: true,
        value: true,
        testedAt: true,
      },
    });

    // Create a set of existing result keys for fast lookup
    // Key format: "biomarkerId|date|value" where date is YYYY-MM-DD
    const existingKeys = new Set<string>();
    for (const existing of existingResults) {
      const dateStr = new Date(existing.testedAt).toISOString().split('T')[0];
      const key = `${existing.biomarkerId}|${dateStr}|${existing.value}`;
      existingKeys.add(key);
    }

    // Filter out duplicates
    const newResults: BiomarkerResultInput[] = [];
    const duplicateResults: BiomarkerResultInput[] = [];

    for (const result of knownResults) {
      const testedAt = new Date(result.testedAt || new Date());
      const dateStr = testedAt.toISOString().split('T')[0];
      const key = `${result.biomarkerId}|${dateStr}|${result.value}`;

      if (existingKeys.has(key)) {
        duplicateResults.push(result);
        console.log(`[Biomarker Results] Skipping duplicate: ${result.biomarkerId} = ${result.value} on ${dateStr}`);
      } else {
        newResults.push(result);
        // Add to set to prevent duplicates within the same batch
        existingKeys.add(key);
      }
    }

    console.log(`[Biomarker Results] Found ${duplicateResults.length} duplicates, ${newResults.length} new results to save`);

    // If all results are duplicates, return early with info
    if (newResults.length === 0) {
      return NextResponse.json({
        success: true,
        results: [],
        duplicatesSkipped: duplicateResults.length,
        unknownSkipped: unknownResults.length,
        unknownBiomarkerIds: unknownResults.map((r) => r.biomarkerId),
        message: `All ${duplicateResults.length} results already exist - no new data to save`
      }, { status: 200 });
    }

    // Create only new results with calculated status
    const createdResults = await prisma.$transaction(
      newResults.map((result) => {
        const biomarkerDef = biomarkerDefMap.get(result.biomarkerId);
        // Stored status comes from the shared range table, the same one
        // the member portal and the admin member record read.
        const calculatedStatus: BiomarkerStatus = resolveBiomarkerStatus(
          result.biomarkerId,
          result.value,
          biomarkerDef as BiomarkerDefForStatus | undefined,
          user.gender
        );

        return prisma.biomarkerResult.create({
          data: {
            userId,
            biomarkerId: result.biomarkerId,
            value: result.value,
            status: calculatedStatus,
            testedAt: new Date(result.testedAt || new Date()),
            uploadedBy: session.user.id,
            labReportId: labReportId || null,
            notes: result.notes || null,
          },
        });
      })
    );

    console.log(`[Biomarker Results] Successfully saved ${createdResults.length} results for user ${user.firstName} ${user.lastName} (${duplicateResults.length} duplicates skipped)`);

    const testedDays = new Map<string, { testedAt: Date; labReportId: string | null }>();
    for (const result of createdResults) {
      const key = result.testedAt.toISOString().slice(0, 10);
      if (!testedDays.has(key)) {
        testedDays.set(key, { testedAt: result.testedAt, labReportId: result.labReportId });
      }
    }
    for (const day of testedDays.values()) {
      await attachResultsToHealthCheck({
        userId,
        testedAt: day.testedAt,
        labReportId: day.labReportId,
      });
    }

    const derivedPersist = await persistDerivedBiomarkersForUser(userId);
    if (derivedPersist.created > 0) {
      console.log(
        `[Biomarker Results] Persisted ${derivedPersist.created} derived biomarkers for ${user.firstName} ${user.lastName}`
      );
    }

    // Log activity
    await prisma.activityLog.create({
      data: {
        userId: session.user.id,
        action: "BIOMARKER_RESULTS_UPLOADED",
        entity: "biomarker_result",
        details: {
          targetUserId: userId,
          targetUserName: `${user.firstName} ${user.lastName}`,
          count: createdResults.length,
          duplicatesSkipped: duplicateResults.length,
        },
      },
    });

    // Create notification for the user (only if new results were added)
    if (createdResults.length > 0) {
      const outside = createdResults.filter(
        (result) => result.status === "OUT_OF_RANGE" || result.status === "CRITICAL"
      ).length;
      const message =
        outside > 0
          ? `${createdResults.length} new results are in your profile. ${outside} ${outside === 1 ? "is" : "are"} outside the usual range.`
          : `${createdResults.length} new biomarker results are in your profile.`;
      await notifyMember({
        userId,
        intent: "RESULTS_READY",
        title: "New test results available",
        message,
        actionUrl: "/dashboard",
        type: "SUCCESS",
        category: "BIOMARKER",
      });
    }

    // Build response message
    let message = `Successfully saved ${createdResults.length} biomarker results`;
    if (duplicateResults.length > 0) {
      message += ` (${duplicateResults.length} duplicate${duplicateResults.length > 1 ? 's' : ''} skipped)`;
    }

    return NextResponse.json({
      success: true,
      results: createdResults,
      duplicatesSkipped: duplicateResults.length,
      unknownSkipped: unknownResults.length,
      unknownBiomarkerIds: unknownResults.map((r) => r.biomarkerId),
      derivedCreated: derivedPersist.created,
      message,
    }, { status: 201 });
  } catch (error) {
    console.error("[Biomarker Results] Error creating biomarker results:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Internal server error"
    }, { status: 500 });
  }
}
