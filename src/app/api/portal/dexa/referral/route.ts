import { format } from "date-fns";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import {
  dexaReferralPdfArrayBuffer,
  dexaReferralPdfFilename,
  type DexaReferralPatient,
} from "@/lib/dexa/generate-referral-pdf";
import { getDexaFulfilmentStatus } from "@/lib/dexa/fulfilment";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

function sexLabel(gender: string | null | undefined): string | null {
  if (!gender) return null;
  if (gender === "MALE") return "M";
  if (gender === "FEMALE") return "F";
  return gender.slice(0, 1).toUpperCase();
}

function addressLine(user: {
  address: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  suburb: string | null;
  state: string | null;
  postcode: string | null;
}): string | null {
  if (user.address?.trim()) return user.address.trim();
  const parts = [
    user.addressLine1,
    user.addressLine2,
    [user.suburb, user.state, user.postcode].filter(Boolean).join(" "),
  ]
    .map((part) => part?.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

/** GET /api/portal/dexa/referral — referral PDF (Dr Phil, pending approval). */
export async function GET() {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;

    const status = await getDexaFulfilmentStatus(member.id);
    if (!status.purchased) {
      return NextResponse.json(
        { error: "Purchase a DEXA scan to generate your referral" },
        { status: 404, headers: NO_STORE }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: member.id },
      select: {
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        dateOfBirth: true,
        gender: true,
        address: true,
        addressLine1: true,
        addressLine2: true,
        suburb: true,
        state: true,
        postcode: true,
      },
    });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404, headers: NO_STORE });
    }

    const patient: DexaReferralPatient = {
      fullName: `${user.firstName} ${user.lastName}`.trim(),
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone,
      dateOfBirth: user.dateOfBirth ? format(user.dateOfBirth, "dd/MM/yyyy") : null,
      sex: sexLabel(user.gender),
      address: addressLine(user),
    };

    const buffer = dexaReferralPdfArrayBuffer({
      issuedAt: new Date(),
      patient,
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        ...NO_STORE,
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${dexaReferralPdfFilename(patient.fullName)}"`,
      },
    });
  } catch (error) {
    console.error("[api/portal/dexa/referral] failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
