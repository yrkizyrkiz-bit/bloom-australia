import { NextRequest, NextResponse } from "next/server";
import {
  BLOOD_TEST_MAX_IMAGE_BYTES,
  BLOOD_TEST_MAX_PDF_BYTES,
  parseBloodTestFiles,
} from "@/lib/blood-test/parse-document";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { isProductionEnvironment } from "@/lib/security/environment";
import { RATE_LIMITS, rateLimitBucketKey } from "@/lib/security/rate-limit-config";
import {
  enforceDbRateLimit,
  enforceIpRateLimit,
  rateLimitExceededResponse,
} from "@/lib/security/rate-limit-http";

// Netlify sync functions are capped ~60s; local can run longer for PDF chunks.
export const maxDuration = 120;
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const staff = await requireClinicalStaff();
    if ("error" in staff) {
      return staff.error;
    }

    const ipLimited = await enforceIpRateLimit(
      request,
      "parse-blood-test:ip",
      RATE_LIMITS.bloodTestParserIp
    );
    if (!ipLimited.allowed) {
      return rateLimitExceededResponse(ipLimited.retryAfterSec);
    }

    const userLimited = await enforceDbRateLimit(
      rateLimitBucketKey("parse-blood-test:user", staff.userId),
      RATE_LIMITS.bloodTestParserUser
    );
    if (!userLimited.allowed) {
      return rateLimitExceededResponse(userLimited.retryAfterSec);
    }

    const formData = await request.formData();
    const rawFiles = [
      ...formData.getAll("file"),
      ...formData.getAll("files"),
    ].filter((entry): entry is File => entry instanceof File && entry.size > 0);

    if (rawFiles.length === 0) {
      return NextResponse.json(
        { error: "No file provided" },
        { status: 400 }
      );
    }

    // Cap page images from client-side PDF rasterization (batches of ~3).
    const files = rawFiles.slice(0, 4);

    for (const file of files) {
      const isImage = file.type.startsWith("image/");
      const isPdf = file.type === "application/pdf";
      const maxFileSize = isPdf ? BLOOD_TEST_MAX_PDF_BYTES : BLOOD_TEST_MAX_IMAGE_BYTES;

      if (!isImage && !isPdf) {
        return NextResponse.json(
          { error: "Unsupported file type. Please upload an image or PDF." },
          { status: 400 }
        );
      }

      if (file.size > maxFileSize) {
        const fileSizeMB = (file.size / (1024 * 1024)).toFixed(2);
        const maxSizeMB = (maxFileSize / (1024 * 1024)).toFixed(0);
        const fileTypeLabel = isPdf ? "PDF" : "image";
        console.log(`[Blood Test Parser] ❌ File too large: ${fileSizeMB}MB (max: ${maxSizeMB}MB for ${fileTypeLabel})`);
        return NextResponse.json({
          success: false,
          error: `File too large (${fileSizeMB}MB). Maximum ${fileTypeLabel} size is ${maxSizeMB}MB.`,
          mode: "error",
        }, { status: 413 });
      }
    }

    const gender = formData.get("gender");
    const ageYears = formData.get("ageYears");
    const parsed = await parseBloodTestFiles(files, {
      allowDemo: !isProductionEnvironment(),
      gender: typeof gender === "string" ? gender : null,
      ageYears: typeof ageYears === "string" ? ageYears : null,
    });
    return NextResponse.json(parsed.body, { status: parsed.httpStatus });
  } catch (error) {
    console.error("[Blood Test Parser] ❌ Error processing blood test:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, mode: "error", error: errorMessage },
      { status: 500 }
    );
  }
}
