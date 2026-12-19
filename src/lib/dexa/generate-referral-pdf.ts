import { jsPDF } from "jspdf";
import { format } from "date-fns";
import { SANATIVE_LEGAL } from "@/lib/legal/constants";
import { DEXA_REFERRAL_INDICATION } from "@/lib/dexa/prepare-copy";

const PAGE_W = 210;
const M = 18;
const CONTENT_W = PAGE_W - M * 2;

const COL = {
  border: [29, 158, 117] as [number, number, number],
  borderLight: [180, 210, 200] as [number, number, number],
  labelBg: [232, 244, 240] as [number, number, number],
  ink: [26, 26, 26] as [number, number, number],
  muted: [100, 110, 100] as [number, number, number],
  brand: [44, 65, 47] as [number, number, number],
  accent: [92, 122, 82] as [number, number, number],
  pending: [180, 90, 40] as [number, number, number],
  watermark: [236, 244, 238] as [number, number, number],
};

export type DexaReferralPatient = {
  fullName: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  dateOfBirth: string | null;
  sex: string | null;
  address: string | null;
};

export type DexaReferralPayload = {
  issuedAt: Date;
  patient: DexaReferralPatient;
  doctorName?: string;
  doctorStatus?: string;
  indication?: string;
  requestLine?: string;
};

export const DEXA_REFERRING_DOCTOR = {
  name: "Dr Phil",
  status: "pending approval",
} as const;

function wrap(doc: jsPDF, text: string, maxWidth: number): string[] {
  return doc.splitTextToSize(text, maxWidth) as string[];
}

function drawHeader(doc: jsPDF, issuedAt: Date) {
  doc.setFillColor(...COL.labelBg);
  doc.rect(0, 0, PAGE_W, 28, "F");
  doc.setDrawColor(...COL.border);
  doc.setLineWidth(0.6);
  doc.line(0, 28, PAGE_W, 28);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(...COL.brand);
  doc.text("sanative", M, 14);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...COL.muted);
  doc.text("Preventive care · Referral letter", M, 20);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...COL.ink);
  doc.text(format(issuedAt, "dd/MM/yyyy"), PAGE_W - M, 14, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...COL.muted);
  doc.text("Referral letter", PAGE_W - M, 20, { align: "right" });
}

function drawPendingBadge(doc: jsPDF, y: number, doctorName: string, status: string) {
  doc.setFillColor(...COL.watermark);
  doc.roundedRect(M, y, CONTENT_W, 10, 2, 2, "F");
  doc.setDrawColor(...COL.borderLight);
  doc.setLineWidth(0.2);
  doc.roundedRect(M, y, CONTENT_W, 10, 2, 2, "S");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...COL.brand);
  doc.text(`Referring practitioner: ${doctorName}`, M + 4, y + 4.2);
  doc.setFont("helvetica", "italic");
  doc.setFontSize(8);
  doc.setTextColor(...COL.pending);
  doc.text(`(${status})`, M + 4, y + 7.8);
  return y + 14;
}

function drawPatientBlock(doc: jsPDF, y: number, patient: DexaReferralPatient) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(...COL.ink);
  doc.text(patient.fullName || "Member", M, y);

  const leftX = M;
  const rightX = M + CONTENT_W / 2 + 2;
  let ly = y + 6;
  let ry = y + 6;

  const leftRows: Array<[string, string]> = [
    ["Phone", patient.phone || "—"],
    ["Email", patient.email || "—"],
    ["Address", patient.address || "—"],
  ];
  const rightRows: Array<[string, string]> = [
    ["Date of birth", patient.dateOfBirth || "—"],
    ["Sex", patient.sex || "—"],
    ["Medicare", "Present card at clinic"],
  ];

  doc.setFontSize(8);
  for (const [label, value] of leftRows) {
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...COL.muted);
    doc.text(label, leftX, ly);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...COL.ink);
    const lines = wrap(doc, value, CONTENT_W / 2 - 6);
    doc.text(lines, leftX, ly + 4);
    ly += 4 + lines.length * 3.6 + 2;
  }
  for (const [label, value] of rightRows) {
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...COL.muted);
    doc.text(label, rightX, ry);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...COL.ink);
    doc.text(value, rightX, ry + 4);
    ry += 9.6;
  }

  return Math.max(ly, ry) + 4;
}

function drawSection(
  doc: jsPDF,
  y: number,
  title: string,
  body: string,
  opts?: { fill?: boolean }
) {
  const pad = 4;
  const titleH = 6;
  const lines = wrap(doc, body, CONTENT_W - pad * 2);
  const bodyH = lines.length * 4.2;
  const h = titleH + bodyH + pad * 2 + 2;

  if (opts?.fill) {
    doc.setFillColor(...COL.labelBg);
    doc.roundedRect(M, y, CONTENT_W, h, 2, 2, "F");
  }
  doc.setDrawColor(...COL.border);
  doc.setLineWidth(0.35);
  doc.roundedRect(M, y, CONTENT_W, h, 2, 2, "S");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...COL.brand);
  doc.text(title.toUpperCase(), M + pad, y + pad + 3.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...COL.ink);
  doc.text(lines, M + pad, y + pad + titleH + 4);

  return y + h + 6;
}

function drawFooter(doc: jsPDF) {
  const y = 272;
  doc.setDrawColor(...COL.borderLight);
  doc.setLineWidth(0.3);
  doc.line(M, y, PAGE_W - M, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...COL.muted);
  doc.text(
    `Correspondence · ${SANATIVE_LEGAL.supportEmail} · ${SANATIVE_LEGAL.address}`,
    M,
    y + 5
  );
  doc.text("Results: please return to Sanative for clinician review and member reporting.", M, y + 9);
  doc.setFont("helvetica", "italic");
  doc.setTextColor(...COL.accent);
  doc.text("This referral is issued for use at Sanative partner DEXA clinics.", M, y + 13);
}

export function generateDexaReferralPdf(payload: DexaReferralPayload): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const doctorName = payload.doctorName ?? DEXA_REFERRING_DOCTOR.name;
  const doctorStatus = payload.doctorStatus ?? DEXA_REFERRING_DOCTOR.status;
  const request =
    payload.requestLine ?? "DEXA Body Composition Scan + Full Bone Mineral Density Scan";
  const indication = payload.indication ?? DEXA_REFERRAL_INDICATION;

  drawHeader(doc, payload.issuedAt);
  let y = 36;
  y = drawPendingBadge(doc, y, doctorName, doctorStatus);
  y = drawPatientBlock(doc, y, payload.patient);
  y = drawSection(doc, y, "Request", request, { fill: true });
  y = drawSection(doc, y, "Indication", indication);
  void y;
  drawFooter(doc);
  return doc;
}

export function dexaReferralPdfFilename(fullName: string): string {
  const safe = fullName.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "") || "Member";
  return `Sanative_DEXA_Referral_${safe}.pdf`;
}

export function dexaReferralPdfArrayBuffer(payload: DexaReferralPayload): ArrayBuffer {
  return generateDexaReferralPdf(payload).output("arraybuffer");
}
