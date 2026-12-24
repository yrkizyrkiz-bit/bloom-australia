import { describe, expect, it } from "vitest";
import { cellNumber, findDate, groupRows, regionFromLabel, type LayoutPage } from "@/lib/dexa/layout";
import { dexaPageKind, parseDexaPages } from "@/lib/dexa/parse-report";
import {
  buildDexaTrends,
  checkDexaReport,
  dexaReadingProblems,
  dexaScanTotals,
  emptyCompositionRow,
  emptyDexaReport,
} from "@/lib/dexa/report";
import {
  dexaCompositionColumns,
  dexaHeadlines,
  dexaIndexGroups,
  dexaScalePosition,
  formatDexaChange,
  formatDexaNumber,
} from "@/lib/dexa/display";
import { compareBirthDates, dexaFilesError, MAX_DEXA_BYTES } from "@/lib/dexa/import-policy";
import { encodePng } from "@/lib/dexa/read-pdf";

/**
 * Build a page from printed lines. Cells are split by " | ".
 * A cell starting with "@120 " sits at x 120; otherwise it follows the cell before it.
 * An empty line leaves a gap, as a blank band on the page would.
 * Every number in these fixtures is invented. No person's scan is stored in the repo.
 */
function page(lines: string[]): LayoutPage {
  const words: Array<{ x: number; y: number; text: string }> = [];
  let y = 800;
  for (const line of lines) {
    if (line === "") {
      y -= 30;
      continue;
    }
    let x = -40;
    for (const cell of line.split(" | ")) {
      const placed = cell.match(/^@(\d+) (.*)$/);
      x = placed ? Number(placed[1]) : x + 50;
      words.push({ x, y, text: placed ? placed[2] : cell });
    }
    y -= 12;
  }
  return { rows: groupRows(words) };
}

const MEDIX_COMPOSITION = page([
  "1/2",
  "Example Imaging",
  "Medix DR Bone Densitometer",
  "Patient: | TEST01 TEST01 | Height: | 161 cm | Weight: | 49 kg | Presc. doctor:",
  "Patient's ID: | X1 | Ethnic: | Australian | Sex: | Female | Scan Date: | 05/03/2025 10:00:00",
  "Birth Date: | 02/01/1960 | Current Age: | 65 Years | Analysis date: | 05/03/2025 10:20:00",
  "Composition indices",
  "Measure | Results",
  "Total body weight (kg) | 48.600",
  "Body mass index (kg/m²) (BMI) | 18.75",
  "Basal metabolic rate (kcal/Day) | 1250.5",
  "Total body % Fat | 28.8",
  "Fat mass/height² (kg/m²) (FMI) | 5.4",
  "Android/Gynoid % fat ratio | 0.92",
  "Trunk/legs % fat ratio | 1.10",
  "Trunk/limb fat mass ratio | 0.95",
  "Visceral Adipose Tissue Area (cm²) | 70.5",
  "Visceral Adipose Tissue Mass (g) | 230.4",
  "Visceral Adipose Tissue Volume (cm³) | 245.1",
  "Subcutaneous Adipose Tissue Area (cm²) | 120.0",
  "Total body % Lean | 66.7",
  "Lean mass/height² (kg/m²) | 12.5",
  "Append. Lean Mass/Height² (kg/m²) | 6.1",
  "Total body % Bone | 4.5",
  "BMC/Height² (g/m²) | 0.8",
  "Tissue | Composition",
  "Fat Mass Index (FMI) = 5.40",
  "0 | 5 | 9 | 13 | 17 | 21 | (FMI) 25",
  "Fat Deficit | Normal | Excess Fat | Obese Class I | Obese Class II | Obese Class III",
  "Body composition",
  "ROI | Tissues | Tissues | Tissues Area | Fat | Lean | BMC | BMC Area | Total mass",
  "(%Fat) | (g) | (cm²) | (g) | (g) | (g) | (cm²) | (kg)",
  "Left Arm | 25.0 | 4000 | 1900.0 | 1000 | 3000 | 200.0 | 210.0 | 4.2",
  "Right Arm | 26.2 | 4200 | 1950.5 | 1100 | 3100 | 210.0 | 215.0 | 4.4",
  "Pelvis | 30.0 | 10000 | 600.0 | 3000 | 7000 | 300.0 | 280.0 | 10.3",
  "Left Leg | 33.3 | 12000 | 2000.0 | 4000 | 8000 | 500.0 | 400.0 | 12.5",
  "Right Leg | 33.6 | 12200 | 2010.0 | 4100 | 8100 | 510.0 | 405.0 | 12.7",
  "SubTotal | 31.1 | 42400 | 8460.5 | 13200 | 29200 | 1720.0 | 1510.0 | 44.1",
  "Head | 20.0 | 4000 | 1200.0 | 800 | 3200 | 480.0 | 230.0 | 4.5",
  "Total | 30.2 | 46400 | 9660.5 | 14000 | 32400 | 2200.0 | 1740.0 | 48.6",
  "Android | 30.0 | 4000 | 300.0 | 1200 | 2800 | 60.0 | 55.0 | 4.1",
  "Gynoid | 32.5 | 8000 | 700.0 | 2600 | 5400 | 190.0 | 180.0 | 8.2",
  "2D Fan Beam DEXA | Printing date/hour | 06/03/2025 09:00:00 High Energy: 70 keV | Ver.V5.2.5.1 02/06/2025 / H0 0",
  "Body composition references values from NHANES, 2009,BMR according to Harris-Benedict",
]);

const MEDIX_BONE = page([
  "2/2",
  "Example Imaging",
  "Patient: | TEST01 TEST01 | Sex: | Female",
  "Scan information:",
  "Scan Date: | 05/03/2025 10:00:00",
  "Scan Age: | 65 Years",
  "Bone | Tissue",
  "Bone data",
  "ROI | BMD(g/cm²) | BMC(g) | Area(cm²)",
  "Left Arm | 0.952 | 200.00 | 210.00 | BMD (g/cm²) | T-Score",
  "Right Arm | 0.977 | 210.00 | 215.00",
  "Pelvis | 1.071 | 300.00 | 280.00 | 0.80",
  "Left Leg | 1.250 | 500.00 | 400.00 | -6.0",
  "Right Leg | 1.259 | 510.00 | 405.00 | 20 | 30 | 40",
  "Total | 1.139 | 1720.00 | 1510.00",
  "Head | 2.087 | 480.00 | 230.00",
  "Whole body results for Total",
  "Z-score : 1.2 (115%)",
  "T-score : 0.4 (104%)",
  "BMD from Whole Body mode not for diagnostic use.",
  "Normality Curve : Australian V1.0 date : 15/03/2018 09:26:37",
]);

const MEDIX_DIAGNOSTIC = page([
  "3/3",
  "Example Imaging",
  "Lumbar spine (L1-L4)",
  "Region | Area | BMC | BMD | T-score | Z-score",
  "L1 | 15.29 | 15.84 | 1.036 | -0.3 | -0.3",
  "L1-L4 | 68.15 | 72.66 | 1.066 | -0.2 | -0.1",
  "Left hip",
  "Region | Area | BMC | BMD | T-score | Z-score",
  "Neck | 5.39 | 4.58 | 0.850 | -0.6 | -0.1",
  "Total | 43.24 | 43.12 | 0.997 | -0.2 | -0.1",
]);

const MEDIX_TREND = page([
  "Example Imaging",
  "Patient: | TEST01 TEST01 | Height: | 161 cm | Weight: | 49 kg | Operator:",
  "10/01/2024 09:15:00 | 05/03/2025 10:00:00",
  "Age | Total mass | Change/previous | Change/ref. | Change/ref.",
  "Scan date",
  "(years) | (g) | (%) | (%) | (%/year)",
  "05/03/2025 | 65.2 | 48600 | -2.8 | -2.8 | -2.4",
  "10/01/2024 | 64.0 | 50000 | 0.0 | reference | reference",
  "Scan date | Age | Fat free (g) | Change/previous | Change/ref. | Change/ref.",
  "05/03/2025 | 65.2 | 34600 | 1.8 | 1.8 | 1.5",
  "10/01/2024 | 64.0 | 34000 | 0.0 | reference | reference",
  "Scan date | Age | Fat | Change/previous | Change/ref. | Change/ref.",
  "(years) | (g) | (%) | (%) | (%/year)",
  "05/03/2025 | 65.2 | 14000 | -12.5 | -12.5 | -10.9",
  "10/01/2024 | 64.0 | 16000 | 0.0 | reference | reference",
]);

const HOLOGIC_HEADER = [
  "Example Scan Clinic",
  "Level 1, 1 Example Street",
  "Name: SAMPLE, PERSON | Sex: Male | Height: 180.0 cm",
  "Patient ID: 999999",
  "DOB: 04 March 1994 | Age: 31",
];

const HOLOGIC_SCAN_INFO = [
  "@288 Scan Date: | @343 12 June 2025 ID: A0000000X",
  "@288 Scan Type: | @343 a Whole Body",
  "@288 Analysis: | @343 12 June 2025 09:57 Version 13.6.0.5",
  "@288 Operator:",
  "@288 Model: | @343 Horizon A (S/N 000000X)",
];

const HOLOGIC_COVER = page([
  "DATE: | 12 JUNE 2025",
  "Total percent body fat | Estimated visceral adipose tissue",
  "17.4% (recommended limits | 1 | 8% to 20%",
  ") | 43.5 cm - Normal risk",
  "Resting metabolic rate | Total body bone mineral density",
  "1 950 kcal/day | 1.3 g.cm",
  "SAMPLE PERSON",
  "Protein (g) | Carbohydrate (g) | Fat (g) | Kcal/Day",
  "PATIENT ID | 999999",
  "160 | 280 | 110 | 2750",
  "",
  "Comments:",
  "Our suggested goal is to hold lean tissue.",
  "",
  "A Practitioner (BExPhys)",
  "Exercise Physiologist",
]);

const HOLOGIC_BONE = page([
  ...HOLOGIC_HEADER,
  ...HOLOGIC_SCAN_INFO,
  "@288 DXA Results Summary:",
  "@293 Region | @376 Area | @448 BMC | @518 BMD",
  "@375 (cm²) | @455 (g) | @511 (g/cm²)",
  "@293 L Arm | 250.00 | 200.00 | 0.800",
  "@293 R Arm | 262.50 | 210.00 | 0.800",
  "@293 Pelvis | 280.00 | 350.00 | 1.250",
  "@70 Image not for diagnostic use | @293 L Leg | 440.00 | 550.00 | 1.250",
  "@293 R Leg | 448.00 | 560.00 | 1.250",
  "@293 Subtotal | 1850.00 | 2220.00 | 1.200",
  "@293 Head | 250.00 | 450.00 | 1.800",
  "@293 Total | 2100.00 | 2670.00 | 1.271",
  "@288 Total BMD CV 1.0%",
  "T-score vs. White Male. Source:2012 BMDCS/NHANES. Z-score vs. White Male. Source:2012",
  "BMDCS/NHANES.",
]);

const HOLOGIC_BMD_TREND = page([
  ...HOLOGIC_HEADER,
  ...HOLOGIC_SCAN_INFO,
  "DXA Results Summary:",
  "Scan Date | Age | BMD | T - | BMD Change",
  "12.06.2025 | 31 | 1.271 | 1.1 | 0.6% | 0.6%",
  "01.02.2025 | 31 | 1.264 | 1.0",
  "* Denotes significance at 95% confidence level, LSC is 0.014 g/cm²",
]);

const HOLOGIC_COMPOSITION = page([
  ...HOLOGIC_HEADER,
  "Source: NHANES Classic White Male.",
  "Images not for diagnostic use",
  "Body Composition Results | @370 Adipose Indices",
  "Region | Fat | Lean + | Total | % Fat | %Fat Percentile | @370 Measure | Result | Percentile",
  "L Arm | 800 | 4200 | 5000 | 16.0 | 31 | 25 | @370 Total Body % Fat | 17.4 | 30 | 24",
  "R Arm | 810 | 4310 | 5120 | 15.8 | 25 | 20 | @370 Fat Mass/Height² (kg/m²) | 4.14 | 34 | 27",
  "Trunk | 5000 | 30700 | 35700 | 14.0 | 20 | 13 | @370 Android/Gynoid Ratio | 0.82",
  "L Leg | 2800 | 10050 | 12850 | 21.8 | 47 | 45 | @370 % Fat Trunk/% Fat Legs | 0.64 | 5 | 3",
  "R Leg | 2900 | 10160 | 13060 | 22.2 | 59 | 57 | @370 Trunk/Limb Fat Mass Ratio | 0.68 | 7 | 4",
  "Subtotal | 12310 | 59420 | 71730 | 17.2 | 30 | 23 | @370 Est. VAT Mass (g) | 210",
  "Head | 1100 | 4250 | 5350 | 20.6 | @370 Est. VAT Volume (cm³) | 227",
  "Total | 13410 | 63670 | 77080 | 17.4 | 30 | 24 | @370 Est. VAT Area (cm²) | 43.5",
  "Android (A) | 950 | 4600 | 5550 | 17.1",
  "Gynoid (G) | 2600 | 9800 | 12400 | 21.0 | @370 Lean Indices",
  "Scan Date: | 12 June 2025 ID: A0000000X | @370 Measure | Result | Percentile",
  "Analysis: | 12 June 2025 09:57 Version 13.6.0.5 | @370 Lean/Height² (kg/m²) | 18.8 | 49 | 45",
  "@370 Appen. Lean/Height² (kg/m²) | 8.40 | 39 | 36",
  "Model: | Horizon A (S/N 000000X) | @370 Est. VAT = Estimated Visceral Adipose Tissue",
]);

const HOLOGIC_DETAIL = page([
  ...HOLOGIC_HEADER,
  "DXA Results Summary:",
  "Region | BMC | Fat | Lean | Lean + | Total | % Fat",
  "L Arm | 200.00 | 800.0 | 4000.0 | 4200.0 | 5000.0 | 16.0",
  "R Arm | 210.00 | 810.0 | 4100.0 | 4310.0 | 5120.0 | 15.8",
  "Trunk | 700.00 | 5000.0 | 30000.0 | 30700.0 | 35700.0 | 14.0",
  "L Leg | 550.00 | 2800.0 | 9500.0 | 10050.0 | 12850.0 | 21.8",
  "R Leg | 560.00 | 2900.0 | 9600.0 | 10160.0 | 13060.0 | 22.2",
  "Subtotal | 2220.00 | 12310.0 | 57200.0 | 59420.0 | 71730.0 | 17.2",
  "Head | 450.00 | 1100.0 | 3800.0 | 4250.0 | 5350.0 | 20.6",
  "Total | 2670.00 | 13410.0 | 61000.0 | 63670.0 | 77080.0 | 17.4",
]);

const HOLOGIC_TRENDS = page([
  ...HOLOGIC_HEADER,
  "Total Body % Fat Results",
  "Scan Date | Age | %Fat | Percentile | Change vs",
  "12.06.2025 | 31 | 17.4 | 30 | 24 | -3.1 | -3.1",
  "01.02.2025 | 31 | 20.5 | 55 | 50",
  "Total Fat Mass Results",
  "12.06.2025 | 31 | 13410 | -710 | -710 | -3090 | -3090",
  "01.02.2025 | 31 | 16500",
  "Total Lean Mass Results",
  "12.06.2025 | 31 | 61000 | 184 | 184 | 800 | 800",
  "01.02.2025 | 31 | 60200",
  "Total Mass Results",
  "12.06.2025 | 31 | 77080 | -671 | -671 | -2920 | -2920",
  "01.02.2025 | 31 | 80000",
  "01.02.2025 | 12.06.2025",
]);

const HOLOGIC_PAGES = [
  HOLOGIC_COVER,
  HOLOGIC_BONE,
  HOLOGIC_BMD_TREND,
  HOLOGIC_COMPOSITION,
  HOLOGIC_DETAIL,
  HOLOGIC_TRENDS,
];

describe("reading a report page by position", () => {
  it("puts a label and the values printed a few points lower on one row", () => {
    const rows = groupRows([
      { x: 10, y: 195.2, text: "Right Ribs" },
      { x: 90, y: 192.1, text: "36.3" },
      { x: 150, y: 192.1, text: "6657" },
      { x: 10, y: 183, text: "T Spine" },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0].cells.map((cell) => cell.text)).toEqual(["Right Ribs", "36.3", "6657"]);
  });

  it("reads numbers, dates and region names the way the reports print them", () => {
    expect(cellNumber("1 999")).toBe(1999);
    expect(cellNumber("-10.3")).toBe(-10.3);
    expect(cellNumber("0.6%")).toBe(0.6);
    expect(cellNumber("reference")).toBeNull();
    expect(cellNumber("10/12/2024")).toBeNull();
    expect(findDate("10/12/2024 14:19:47")).toBe("2024-12-10");
    expect(findDate("31.08.2018")).toBe("2018-08-31");
    expect(findDate("31 August 2018 ID: X")).toBe("2018-08-31");
    expect(findDate("31/02/2024")).toBeNull();
    expect(regionFromLabel("L Arm")).toBe("left_arm");
    expect(regionFromLabel("SubTotal")).toBe("subtotal");
    expect(regionFromLabel("Android (A)")).toBe("android");
    expect(regionFromLabel("Total body weight (kg)")).toBeNull();
  });
});

describe("Medix DR report", () => {
  const parsed = parseDexaPages([MEDIX_COMPOSITION, MEDIX_BONE, MEDIX_DIAGNOSTIC, MEDIX_TREND]);

  it("reads the scan details without keeping who the patient is", () => {
    expect(parsed).not.toBeNull();
    const report = parsed!.report;
    expect(report.format).toBe("medix-dr");
    expect(report.provider).toBe("Example Imaging");
    expect(report.device).toBe("Medix DR");
    expect(report.software).toBe("5.2.5.1");
    expect(report.scanDate).toBe("2025-03-05");
    expect(report.analysisDate).toBe("2025-03-05");
    expect(report.sex).toBe("female");
    expect(report.heightCm).toBe(161);
    expect(report.weightKg).toBe(49);
    expect(report.ageYears).toBe(65);
    expect(parsed!.birthDate).toBe("1960-01-02");
    expect(JSON.stringify(report)).not.toContain("TEST01");
    expect(JSON.stringify(report)).not.toContain("1960");
  });

  it("reads every composition index against its own label", () => {
    expect(parsed!.report.indices).toEqual({
      totalMassKg: 48.6,
      bmi: 18.75,
      metabolicRateKcal: 1250.5,
      percentFat: 28.8,
      fatMassIndex: 5.4,
      androidGynoidRatio: 0.92,
      trunkLegsFatRatio: 1.1,
      trunkLimbFatMassRatio: 0.95,
      vatAreaCm2: 70.5,
      vatMassG: 230.4,
      vatVolumeCm3: 245.1,
      satAreaCm2: 120,
      percentLean: 66.7,
      leanMassIndex: 12.5,
      appendicularLeanIndex: 6.1,
      percentBone: 4.5,
      bmcHeightIndex: 0.8,
      totalBmd: 1.139,
    });
  });

  it("reads the region table row by row", () => {
    const { composition } = parsed!.report;
    expect(composition.map((row) => row.region)).toEqual([
      "left_arm",
      "right_arm",
      "pelvis",
      "left_leg",
      "right_leg",
      "subtotal",
      "head",
      "total",
      "android",
      "gynoid",
    ]);
    expect(composition.find((row) => row.region === "total")).toMatchObject({
      percentFat: 30.2,
      tissueG: 46400,
      tissueAreaCm2: 9660.5,
      fatG: 14000,
      leanG: 32400,
      bmcG: 2200,
      bmcAreaCm2: 1740,
      totalMassKg: 48.6,
      totalMassG: null,
    });
  });

  it("reads the bone table and ignores the chart printed beside it", () => {
    const { bone, boneSummary } = parsed!.report;
    expect(bone.find((row) => row.region === "left_arm")).toEqual({
      region: "left_arm",
      bmd: 0.952,
      bmcG: 200,
      areaCm2: 210,
    });
    expect(bone.find((row) => row.region === "right_leg")).toEqual({
      region: "right_leg",
      bmd: 1.259,
      bmcG: 510,
      areaCm2: 405,
    });
    expect(boneSummary).toEqual({ tScore: 0.4, tScorePercent: 104, zScore: 1.2, zScorePercent: 115 });
  });

  it("keeps the fat mass index scale as the report drew it", () => {
    expect(parsed!.report.fmiScale).toEqual({
      stops: [0, 5, 9, 13, 17, 21, 25],
      labels: ["Fat Deficit", "Normal", "Excess Fat", "Obese Class I", "Obese Class II", "Obese Class III"],
    });
  });

  it("reads the earlier scans from the trend page", () => {
    expect(parsed!.report.history).toEqual([
      expect.objectContaining({
        scanDate: "2025-03-05",
        ageYears: 65.2,
        totalMassG: 48600,
        fatFreeG: 34600,
        fatG: 14000,
      }),
      expect.objectContaining({
        scanDate: "2024-01-10",
        ageYears: 64,
        totalMassG: 50000,
        fatFreeG: 34000,
        fatG: 16000,
      }),
    ]);
  });

  it("reads cleanly, with the report's own footnotes", () => {
    expect(parsed!.warnings).toEqual([]);
    expect(parsed!.problems).toEqual([]);
    expect(parsed!.report.diagnosticBone).toEqual({
      spineTScore: -0.2,
      spineZScore: -0.1,
      hipLeftTScore: -0.6,
      hipLeftZScore: -0.1,
      hipRightTScore: null,
      hipRightZScore: null,
    });
    expect(parsed!.report.boneSummary.tScore).toBe(0.4);
    expect(parsed!.report.notes).toEqual(
      expect.arrayContaining([
        "Body composition reference values: NHANES 2009.",
        "Bone density from a whole body scan is not for diagnostic use.",
        "Bone density reference curve: Australian V1.0.",
      ])
    );
    expect(checkDexaReport(parsed!.report).ok).toBe(true);
  });

  it("takes the scan date from the trend page when that is the only file", () => {
    const trendOnly = parseDexaPages([MEDIX_TREND]);
    expect(trendOnly?.report.scanDate).toBe("2025-03-05");
    expect(trendOnly?.warnings).toContain("No body composition table was found in this file.");
  });

  it("names each page so its pictures can be captioned", () => {
    expect(dexaPageKind(MEDIX_COMPOSITION)).toBe("composition");
    expect(dexaPageKind(MEDIX_BONE)).toBe("bone");
    expect(dexaPageKind(MEDIX_TREND)).toBe("trend");
  });
});

describe("Hologic report", () => {
  const parsed = parseDexaPages(HOLOGIC_PAGES);

  it("reads the scan details and never the patient's name or number", () => {
    expect(parsed).not.toBeNull();
    const report = parsed!.report;
    expect(report.format).toBe("hologic");
    expect(report.provider).toBe("Example Scan Clinic");
    expect(report.device).toBe("Hologic Horizon A");
    expect(report.software).toBe("13.6.0.5");
    expect(report.scanDate).toBe("2025-06-12");
    expect(report.sex).toBe("male");
    expect(report.heightCm).toBe(180);
    expect(report.ageYears).toBe(31);
    expect(parsed!.birthDate).toBe("1994-03-04");
    const stored = JSON.stringify(report);
    expect(stored).not.toContain("SAMPLE");
    expect(stored).not.toContain("999999");
    expect(stored).not.toContain("000000X");
    expect(stored).not.toContain("Practitioner");
  });

  it("joins the two composition tables by region", () => {
    const { composition } = parsed!.report;
    expect(composition.map((row) => row.region)).toEqual([
      "left_arm",
      "right_arm",
      "trunk",
      "left_leg",
      "right_leg",
      "subtotal",
      "head",
      "total",
      "android",
      "gynoid",
    ]);
    expect(composition.find((row) => row.region === "total")).toMatchObject({
      bmcG: 2670,
      fatG: 13410,
      leanG: 61000,
      leanPlusBmcG: 63670,
      totalMassG: 77080,
      percentFat: 17.4,
      percentFatYoungNormal: 30,
      percentFatAgeMatched: 24,
    });
    expect(composition.find((row) => row.region === "head")).toMatchObject({
      fatG: 1100,
      percentFatYoungNormal: null,
    });
    expect(composition.find((row) => row.region === "android")).toMatchObject({
      fatG: 950,
      leanPlusBmcG: 4600,
      totalMassG: 5550,
      percentFat: 17.1,
      leanG: null,
    });
  });

  it("reads the indices printed beside the region table, with their percentiles", () => {
    const { indices, percentiles } = parsed!.report;
    expect(indices).toMatchObject({
      percentFat: 17.4,
      fatMassIndex: 4.14,
      androidGynoidRatio: 0.82,
      trunkLegsFatRatio: 0.64,
      trunkLimbFatMassRatio: 0.68,
      vatMassG: 210,
      vatVolumeCm3: 227,
      vatAreaCm2: 43.5,
      leanMassIndex: 18.8,
      appendicularLeanIndex: 8.4,
      metabolicRateKcal: 1950,
      totalBmd: 1.271,
      bmi: null,
    });
    expect(percentiles.percentFat).toEqual({ youngNormal: 30, ageMatched: 24 });
    expect(percentiles.appendicularLeanIndex).toEqual({ youngNormal: 39, ageMatched: 36 });
    expect(percentiles.androidGynoidRatio).toBeUndefined();
  });

  it("reads the bone table when a caption sits to its left", () => {
    const { bone, boneSummary } = parsed!.report;
    expect(bone.find((row) => row.region === "left_leg")).toEqual({
      region: "left_leg",
      areaCm2: 440,
      bmcG: 550,
      bmd: 1.25,
    });
    expect(bone).toHaveLength(8);
    expect(boneSummary.tScore).toBe(1.1);
  });

  it("keeps the provider's own wording from the cover page", () => {
    expect(parsed!.report.printed).toEqual({
      bodyFatRecommended: "8% to 20%",
      vatRisk: "Normal risk",
      comments: "Our suggested goal is to hold lean tissue.",
      macros: { proteinG: 160, carbohydrateG: 280, fatG: 110, kcalPerDay: 2750 },
    });
  });

  it("reads the earlier scan from the trend tables", () => {
    expect(parsed!.report.history).toEqual([
      {
        scanDate: "2025-06-12",
        ageYears: 31,
        totalMassG: 77080,
        fatFreeG: null,
        leanG: 61000,
        fatG: 13410,
        percentFat: 17.4,
        bmd: 1.271,
        tScore: 1.1,
      },
      {
        scanDate: "2025-02-01",
        ageYears: 31,
        totalMassG: 80000,
        fatFreeG: null,
        leanG: 60200,
        fatG: 16500,
        percentFat: 20.5,
        bmd: 1.264,
        tScore: 1,
      },
    ]);
  });

  it("reads cleanly", () => {
    expect(parsed!.warnings).toEqual([
      "Spine and hip scores were not found on this file. Whole-body bone density is not a diagnostic site scan.",
    ]);
    expect(parsed!.problems).toEqual([]);
    expect(parsed!.report.notes).toEqual(
      expect.arrayContaining([
        "T-score and Z-score reference: White Male, 2012 BMDCS/NHANES.",
        "Body fat reference: NHANES Classic White Male.",
        "Least significant change for bone density: 0.014 g/cm².",
      ])
    );
    expect(dexaPageKind(HOLOGIC_COMPOSITION)).toBe("composition");
    expect(dexaPageKind(HOLOGIC_BONE)).toBe("bone");
    expect(dexaPageKind(HOLOGIC_BMD_TREND)).toBe("other");
    expect(dexaPageKind(HOLOGIC_TRENDS)).toBe("trend");
  });
});

describe("a report that cannot be trusted", () => {
  it("refuses a file that is not a DEXA report", () => {
    expect(parseDexaPages([page(["Pathology report", "Haemoglobin | 140 | g/L"])])).toBeNull();
    expect(parseDexaPages([{ rows: [] }])).toBeNull();
  });

  it("flags a row whose numbers were read from the wrong place", () => {
    const shifted = page([
      "Example Scan Clinic",
      "DXA Results Summary:",
      "Region | BMC | Fat | Lean | Lean + | Total | % Fat",
      "L Arm | 15 | 12931 | 31.1 | 1250 | 3872.2 | 32.3",
      "Total | 2670.00 | 13410.0 | 61000.0 | 63670.0 | 77080.0 | 17.4",
    ]);
    const parsed = parseDexaPages([shifted]);
    expect(parsed?.problems).toHaveLength(1);
    expect(parsed?.problems[0]).toContain("Left arm");
    expect(checkDexaReport({ ...parsed!.report, scanDate: "2025-06-12" })).toEqual({
      ok: false,
      error: "That report did not read cleanly, so it was not saved",
    });
  });

  it("flags bone density that does not match mineral over area", () => {
    const report = emptyDexaReport("hologic");
    report.bone.push({ region: "total", bmd: 2.4, bmcG: 2670, areaCm2: 2100 });
    expect(dexaReadingProblems(report)).toEqual([
      "Bone, Total: density does not match mineral content over area.",
    ]);
  });

  it("flags parts that do not add up to the total", () => {
    const report = emptyDexaReport("medix-dr");
    const row = (region: "subtotal" | "head" | "total", fatG: number) => ({
      ...emptyCompositionRow(region),
      fatG,
    });
    report.composition.push(row("subtotal", 13200), row("head", 800), row("total", 19000));
    expect(dexaReadingProblems(report)).toEqual([
      "Body composition: subtotal and head do not add up to the total.",
    ]);
  });
});

describe("checking a report before it is stored", () => {
  const good = parseDexaPages([MEDIX_COMPOSITION, MEDIX_BONE, MEDIX_TREND])!.report;

  it("needs a real scan date that is not in the future", () => {
    expect(checkDexaReport({ ...good, scanDate: "" })).toEqual({ ok: false, error: "Enter the scan date" });
    expect(checkDexaReport({ ...good, scanDate: "2025-02-31" }).ok).toBe(false);
    expect(checkDexaReport({ ...good, scanDate: "2999-01-01" })).toEqual({
      ok: false,
      error: "The scan date cannot be in the future",
    });
  });

  it("keeps only known fields and real numbers", () => {
    const checked = checkDexaReport({
      ...good,
      patientName: "Someone",
      indices: { ...good.indices, percentFat: "28.8", bmi: Number.NaN, madeUp: 4 },
      composition: [...good.composition, { region: "tail", fatG: 5 }, good.composition[0]],
      notes: ["  A note  ", 7],
    });
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    expect(checked.report).not.toHaveProperty("patientName");
    expect(checked.report.indices.percentFat).toBeNull();
    expect(checked.report.indices.bmi).toBeNull();
    expect(checked.report.indices).not.toHaveProperty("madeUp");
    expect(checked.report.composition).toHaveLength(good.composition.length);
    expect(checked.report.notes).toEqual(["A note"]);
  });

  it("refuses an unknown layout and an empty report", () => {
    expect(checkDexaReport(null).ok).toBe(false);
    expect(checkDexaReport({ ...good, format: "other" }).ok).toBe(false);
    expect(checkDexaReport({ ...emptyDexaReport("hologic"), scanDate: "2025-06-12" })).toEqual({
      ok: false,
      error: "That report has no results to save",
    });
  });
});

describe("change between scans", () => {
  it("works out each scan's totals in the units the trend tables use", () => {
    const medix = parseDexaPages([MEDIX_COMPOSITION, MEDIX_BONE])!.report;
    expect(dexaScanTotals(medix)).toMatchObject({
      scanDate: "2025-03-05",
      totalMassG: 48600,
      fatFreeG: 34600,
      leanG: 32400,
      fatG: 14000,
      percentFat: 28.8,
      bmd: 1.139,
      tScore: 0.4,
    });
  });

  it("matches the change the provider printed", () => {
    const report = parseDexaPages([MEDIX_COMPOSITION, MEDIX_BONE, MEDIX_TREND])!.report;
    const trends = buildDexaTrends([report]);
    expect(trends.map((series) => series.key)).toEqual(["totalMassG", "fatFreeG", "fatG"]);
    const total = trends[0].rows;
    expect(total.map((row) => row.scanDate)).toEqual(["2025-03-05", "2024-01-10"]);
    expect(total[0].changePrevious).toBe(-1400);
    expect(total[0].changePreviousPercent).toBeCloseTo(-2.8, 1);
    expect(total[0].changeFirstPercent).toBeCloseTo(-2.8, 1);
    expect(total[1]).toMatchObject({ changePrevious: null, changeFirst: null });
    expect(trends[2].rows[0].changePreviousPercent).toBeCloseTo(-12.5, 1);
  });

  it("puts a scan on file ahead of the line an older report printed for the same day", () => {
    const older = emptyDexaReport("medix-dr");
    older.scanDate = "2024-01-10";
    older.indices.totalMassKg = 50.25;
    const newer = parseDexaPages([MEDIX_COMPOSITION, MEDIX_BONE, MEDIX_TREND])!.report;
    const total = buildDexaTrends([newer, older]).find((series) => series.key === "totalMassG")!;
    expect(total.rows.map((row) => row.value)).toEqual([48600, 50250]);
  });

  it("shows nothing with a single scan and no printed history", () => {
    const single = parseDexaPages([MEDIX_COMPOSITION, MEDIX_BONE])!.report;
    expect(buildDexaTrends([single])).toEqual([]);
  });
});

describe("the report template", () => {
  const medix = parseDexaPages([MEDIX_COMPOSITION, MEDIX_BONE])!.report;
  const hologic = parseDexaPages(HOLOGIC_PAGES)!.report;

  it("leads with fat, lean, visceral fat and bone, with the provider's wording kept as theirs", () => {
    expect(dexaHeadlines(medix)).toEqual([
      { id: "fat", label: "Total body fat", value: "28.8", unit: "%", detail: "14.0 kg of fat", providerNote: null },
      { id: "lean", label: "Lean mass", value: "32.4", unit: "kg", detail: "12.5 kg/m² for your height", providerNote: null },
      { id: "visceral", label: "Visceral fat area", value: "70.5", unit: "cm²", detail: "230.4 g estimated mass", providerNote: null },
      { id: "bone", label: "Total body bone density", value: "1.139", unit: "g/cm²", detail: "T-score 0.4, Z-score 1.2", providerNote: null },
    ]);
    const cards = dexaHeadlines(hologic);
    expect(cards.find((card) => card.id === "fat")?.providerNote).toBe(
      "Provider's recommended limits: 8% to 20%"
    );
    expect(cards.find((card) => card.id === "visceral")?.providerNote).toBe("Provider's label: Normal risk");
  });

  it("shows only the columns and indices each report printed", () => {
    expect(dexaCompositionColumns(medix).map((column) => column.key)).toEqual([
      "percentFat",
      "tissueG",
      "tissueAreaCm2",
      "fatG",
      "leanG",
      "bmcG",
      "bmcAreaCm2",
      "totalMassKg",
    ]);
    expect(dexaCompositionColumns(hologic).map((column) => column.key)).toEqual([
      "percentFat",
      "fatG",
      "leanG",
      "bmcG",
      "leanPlusBmcG",
      "totalMassG",
      "percentFatYoungNormal",
      "percentFatAgeMatched",
    ]);
    expect(dexaIndexGroups(medix).map((group) => group.lines.length)).toEqual([4, 4, 4, 6]);
    const lines = dexaIndexGroups(hologic).flatMap((group) => group.lines.map((line) => line.key));
    expect(lines).not.toContain("bmi");
    expect(lines).toContain("vatAreaCm2");
  });

  it("formats numbers and places the scale marker", () => {
    expect(formatDexaNumber(55700, 0, 1)).toBe("55,700");
    expect(formatDexaNumber(1.07, 3, 3)).toBe("1.070");
    expect(formatDexaNumber(-10.34, 1, 1)).toBe("\u221210.3");
    expect(formatDexaChange(511, 0, 0)).toBe("+511");
    expect(formatDexaChange(-2183, 0, 0)).toBe("\u22122,183");
    expect(formatDexaChange(0.02, 1, 1)).toBe("0.0");
    expect(dexaScalePosition([0, 5, 9, 13, 17, 21, 25], 7.5)).toBe(30);
    expect(dexaScalePosition([0, 5, 25], 40)).toBe(100);
  });
});

describe("importing a file", () => {
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);

  it("takes up to three PDFs within the size limit", () => {
    expect(dexaFilesError([])).toBe("Choose the report PDF");
    expect(dexaFilesError([{ fileName: "a.pdf", bytes: pdf }])).toBeNull();
    expect(dexaFilesError(Array(4).fill({ fileName: "a.pdf", bytes: pdf }))).toBe(
      "Choose up to 3 files for one scan"
    );
    expect(dexaFilesError([{ fileName: "a.pdf", bytes: new Uint8Array([1, 2, 3, 4]) }])).toBe(
      "The report must be a PDF"
    );
    const large = new Uint8Array(MAX_DEXA_BYTES + 1);
    large.set(pdf);
    expect(dexaFilesError([{ fileName: "a.pdf", bytes: large }])).toBe(
      "The report files must be 5 MB or smaller in total"
    );
  });

  it("compares the birth date on the report with the member's", () => {
    expect(compareBirthDates("1994-03-04", new Date("1994-03-04T00:00:00.000Z"))).toBe("match");
    expect(compareBirthDates("1994-03-04", new Date("1994-03-03T14:00:00.000Z"))).toBe("match");
    expect(compareBirthDates("1994-03-04", new Date("1994-04-03T00:00:00.000Z"))).toBe("mismatch");
    expect(compareBirthDates(null, new Date("1994-03-04T00:00:00.000Z"))).toBe("unknown");
    expect(compareBirthDates("1994-03-04", null)).toBe("unknown");
  });

  it("writes scan pictures as PNG files", () => {
    const png = encodePng({ width: 2, height: 3, channels: 3, data: new Uint8Array(18).fill(200) });
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const view = new DataView(png.buffer);
    expect(view.getUint32(16)).toBe(2);
    expect(view.getUint32(20)).toBe(3);
    expect(png[25]).toBe(2);
  });
});
