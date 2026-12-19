import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  formatVo2Change,
  formatVo2Clock,
  formatVo2Number,
  formatVo2StartTime,
  vo2LoadPlot,
  vo2Metrics,
  vo2PeakTime,
  vo2PercentileBand,
  vo2PercentilePosition,
  vo2Stats,
  vo2ThresholdTime,
  vo2ZoneRows,
} from "@/lib/vo2/display";
import { MAX_VO2_BYTES, pairVo2Files, VO2_FILES_HINT } from "@/lib/vo2/import-policy";
import { isVo2Details, parseVo2Details, readLongDate } from "@/lib/vo2/parse-details";
import { parseVo2Test, readVo2Samples } from "@/lib/vo2/parse-test";
import { checkVo2Report, vo2ReadingProblems, vo2TestedAt, type Vo2ReportData } from "@/lib/vo2/report";
import { isZip, readXlsxSheet, unzip } from "@/lib/vo2/xlsx";

/* Every name, date and number below is made up for these tests. */

const ATHLETE = "Jordan Example";

interface DetailsOptions {
  date?: string;
  birth?: string;
  age?: number;
  elapsed?: string;
  height?: string;
  weight?: string;
  vo2?: string;
  thresholds?: string[];
  zones?: string[];
  intensity?: string;
}

/** A details file in the analyser's layout, with its odd bytes: CRLF, a NUL and a narrow space. */
function detailsText(options: DetailsOptions = {}): string {
  const unit = options.intensity ?? "W";
  return [
    "Workout Name: Bike baseline",
    "Workout Activity: Cycling",
    `Athlete Name: ${ATHLETE}`,
    "Time Zone: (UTC+10:00) Australia/Sydney",
    `Workout Date: ${options.date ?? "3/2/2026"}`,
    "Start Time: 2:05:09\u202Fpm",
    `Elapsed Time: ${options.elapsed ?? "8:00"}`,
    "Notes: ",
    "Felt strong",
    "",
    `Date Of Birth: ${options.birth ?? "1990 May 17"}`,
    `Age: ${options.age ?? 35}`,
    `Height: ${options.height ?? "170 cm"}`,
    `Weight: ${options.weight ?? "70 kg"}`,
    "Sex: Female",
    "",
    "Analyzer User Piece: Medium",
    "Data Average Period: 30s",
    "",
    "VO2 Master Manager Version: 0.0.1 \u0000",
    "",
    "Testing Protocol: Graded Exercise Test",
    "Intensity Type: Wattage",
    "     Warm-Up",
    "          Duration: 2.0 min",
    `          Intensity: 50 ${unit}`,
    "     Test",
    "          Step Duration: 1.0 min",
    `          (1) Starting Intensity: 50 ${unit}`,
    `          (1) Step Intensity Increment: 25 ${unit}`,
    "     Cool-Down",
    "          Duration: 3.0 min",
    `          Intensity: 40 ${unit}`,
    "",
    "Maximal Metrics:",
    `VO2: ${options.vo2 ?? "38.5"} [mL/kg/min] Power: 200 [W] HR: 180 [bpm]`,
    "Ve: 95.0 [L/min] Tv: 2.4 [L] Rf: 40.1 [bpm]",
    "",
    ...(options.thresholds ?? [
      "Ventilatory Thresholds:VT1 HR: 130 [bpm] Power: 90 [W]",
      "VT2 HR: 160 [bpm] Power: 150.5 [W]",
    ]),
    "",
    "Training Zones: Warm Up | Fat Burning | Endurance | Vigorous | Maximal",
    ...(options.zones ?? [
      "Heart Rate [bpm]: \t\t120\t\t135\t\t155\t\t172",
      "Calories [kcal/hr]: \t\t300\t\t420\t\t610\t\t800",
      "Power [W]: \t\t50\t\t90\t\t150\t\t190",
    ]),
    "",
    "",
    "Devices:",
    "1. VO2 Master 0001 (0001)",
    "     (1.0.0 ABCDEF VO2 Master Health Sensors Inc.)   FW:1 SW:2 HW:3",
    " Rf, Tv, Ve, VO2, FeO2, VO2, EqO2, Calories,",
    "2. Heart strap AB12 (AB12)",
    "     (H1 0000 Strap Maker)   FW:1.0.0",
    " HR, RR, HRV,",
    "3. Trainer",
    "     (  )    P:FTMS ",
    "     - No Data Recorded For Device Id XX",
    "",
  ].join("\r\n");
}

const HEADINGS = [
  "Time[s]", "Time[hh:mm:ss]", "VO2[mL/kg/min]", "VO2[mL/min]", "HR[bpm]", "Rf[bpm]", "Tv[L]", "Ve[L/min]",
  "EqO2", "FeO2[%]", "Pressure[hPa]", "Temp[C]", "HUM[%RH]", "Target Pwr[W]", "HRV", "RR[ms]", "Calories[kcal/hr]",
];

const VO2 = [12, 14, 15, 15, 18, 20, 23, 25, 27, 29, 31, 33, 35, 37, 38, 39.2];
const HR = [95, 100, 104, 106, 112, 118, 124, 130, 137, 143, 150, 157, 163, 170, 176, 181];
const POWER = [50, 50, 50, 50, 75, 75, 100, 100, 125, 125, 150, 150, 175, 175, 200, 200];

/** Sixteen 30-second readings, then two empty rows as the analyser pads the sheet. */
function sheetRows(options: { weightKg?: number; drop?: string } = {}): string[][] {
  const weight = options.weightKg ?? 70;
  const rows = [
    HEADINGS,
    ...VO2.map((vo2, index) => [
      String((index + 1) * 30),
      "00:00:00",
      String(vo2),
      String(vo2 * weight),
      String(HR[index]),
      String(20 + index),
      String(1.5 + index * 0.05),
      String(30 + index * 4),
      "25.5",
      "16.4",
      "1010",
      "21",
      "40",
      String(POWER[index]),
      "30",
      "600",
      String(300 + index * 30),
    ]),
    ...[510, 540].map((t) => [String(t), "00:00:00", ...Array.from({ length: 15 }, () => "0")]),
  ];
  if (!options.drop) return rows;
  const at = HEADINGS.indexOf(options.drop);
  return rows.map((row) => row.filter((_, index) => index !== at));
}

/** A zip with the entries either stored or deflated. Checksums are left empty; the reader does not use them. */
function zip(entries: Record<string, string>, method: 0 | 8): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  for (const [name, body] of Object.entries(entries)) {
    const full = encoder.encode(body);
    const packed = method === 8 ? new Uint8Array(deflateRawSync(full)) : full;
    const nameBytes = encoder.encode(name);

    const local = new Uint8Array(30 + nameBytes.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(8, method, true);
    localView.setUint32(18, packed.length, true);
    localView.setUint32(22, full.length, true);
    localView.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);

    const central = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(10, method, true);
    centralView.setUint32(20, packed.length, true);
    centralView.setUint32(24, full.length, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    chunks.push(local, packed);
    directory.push(central);
    offset += local.length + packed.length;
  }
  const directorySize = directory.reduce((sum, entry) => sum + entry.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, directory.length, true);
  endView.setUint16(10, directory.length, true);
  endView.setUint32(12, directorySize, true);
  endView.setUint32(16, offset, true);

  const all = [...chunks, ...directory, end];
  const bytes = new Uint8Array(all.reduce((sum, entry) => sum + entry.length, 0));
  let at = 0;
  for (const entry of all) {
    bytes.set(entry, at);
    at += entry.length;
  }
  return bytes;
}

function column(index: number): string {
  return String.fromCharCode(65 + index);
}

/** A workbook holding the rows: headings as shared strings, the rest as numbers. */
function workbook(rows: string[][], method: 0 | 8 = 8, created: string | null = "2026-02-03T04:10:00Z"): Uint8Array {
  const shared = rows[0];
  const sheet = rows
    .map((row, rowIndex) => {
      const cells = row
        .map((value, index) => {
          const ref = `${column(index)}${rowIndex + 1}`;
          return rowIndex === 0
            ? `<c r="${ref}" t="s"><v>${index}</v></c>`
            : `<c r="${ref}"><v>${value}</v></c>`;
        })
        .join("");
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    })
    .join("");
  const entries: Record<string, string> = {
    "[Content_Types].xml": "<Types/>",
    "xl/sharedStrings.xml": `<sst>${shared.map((name) => `<si><t>${name}</t></si>`).join("")}</sst>`,
    "xl/worksheets/sheet1.xml": `<worksheet><sheetData>${sheet}</sheetData></worksheet>`,
  };
  if (created) {
    entries["docProps/core.xml"] =
      `<cp:coreProperties><dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created></cp:coreProperties>`;
  }
  return zip(entries, method);
}

function parsed(options: DetailsOptions = {}, rows = sheetRows(), createdAt: string | null = "2026-02-03T04:10:00.000Z") {
  const result = parseVo2Test(detailsText(options), { rows, createdAt });
  if (!result) throw new Error("the test files did not parse");
  return result;
}

const TODAY = new Date("2026-12-16T00:00:00.000Z");

describe("reading the readings workbook", () => {
  it("reads a deflated workbook into rows of text with its made time", () => {
    const sheet = readXlsxSheet(workbook(sheetRows()));
    expect(sheet?.createdAt).toBe("2026-02-03T04:10:00.000Z");
    expect(sheet?.rows).toHaveLength(19);
    expect(sheet?.rows[0]).toEqual(HEADINGS);
    expect(sheet?.rows[1][0]).toBe("30");
    expect(sheet?.rows[16][2]).toBe("39.2");
  });

  it("reads a stored workbook the same way", () => {
    expect(readXlsxSheet(workbook(sheetRows(), 0))?.rows).toEqual(readXlsxSheet(workbook(sheetRows(), 8))?.rows);
  });

  it("gives no made time when the workbook does not say", () => {
    expect(readXlsxSheet(workbook(sheetRows(), 8, null))?.createdAt).toBeNull();
  });

  it("places cells by their column letter and reads inline text", () => {
    const bytes = zip(
      {
        "xl/worksheets/sheet1.xml":
          '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>a &amp; b</t></is></c><c r="B1"/><c r="D1"><v>4</v></c></row></sheetData></worksheet>',
      },
      0
    );
    expect(readXlsxSheet(bytes)?.rows).toEqual([["a & b", "", "", "4"]]);
  });

  it("refuses anything that is not a workbook", () => {
    const text = new TextEncoder().encode("Workout Date: 3/2/2026");
    expect(isZip(text)).toBe(false);
    expect(readXlsxSheet(text)).toBeNull();
    expect(readXlsxSheet(zip({ "notes.txt": "hello" }, 0))).toBeNull();
    const cut = workbook(sheetRows()).subarray(0, 200);
    expect(unzip(cut)).toBeNull();
  });
});

describe("reading the details file", () => {
  it("knows a details file from other text", () => {
    expect(isVo2Details(detailsText())).toBe(true);
    expect(isVo2Details("Workout Date: 3/2/2026")).toBe(false);
    expect(parseVo2Details("hello")).toBeNull();
  });

  it("reads the headline numbers, thresholds and zones", () => {
    const read = parseVo2Details(detailsText(), "2026-02-03T04:10:00.000Z");
    expect(read?.report).toMatchObject({
      analyser: "VO2 Master",
      testDate: "2026-02-03",
      startTime: "14:05:09",
      elapsedSeconds: 480,
      workoutName: "Bike baseline",
      activity: "Cycling",
      protocolName: "Graded Exercise Test",
      ageYears: 35,
      sex: "female",
      heightCm: 170,
      weightKg: 70,
      averagingSeconds: 30,
      notes: "Felt strong",
      percentile: null,
      maximal: { vo2: 38.5, powerW: 200, heartRate: 180, ventilation: 95, tidalVolume: 2.4, breathingRate: 40.1 },
      thresholds: {
        vt1: { heartRate: 130, powerW: 90, caloriesPerHour: null },
        vt2: { heartRate: 160, powerW: 150.5, caloriesPerHour: null },
      },
      zones: {
        heartRate: [120, 135, 155, 172],
        caloriesPerHour: [300, 420, 610, 800],
        powerW: [50, 90, 150, 190],
      },
      protocol: {
        warmUpMinutes: 2,
        warmUpPowerW: 50,
        stepMinutes: 1,
        startPowerW: 50,
        stepPowerW: 25,
        coolDownMinutes: 3,
        coolDownPowerW: 40,
      },
    });
    expect(read?.intensityUnit).toBe("W");
    expect(read?.report.devices).toEqual([
      { name: "VO2 Master 0001", measures: ["Rf", "Tv", "Ve", "VO2", "FeO2", "EqO2", "Calories"] },
      { name: "Heart strap AB12", measures: ["HR", "RR", "HRV"] },
      { name: "Trainer", measures: [] },
    ]);
  });

  it("never holds the athlete's name, and keeps the birth date out of the report", () => {
    const read = parseVo2Details(detailsText(), "2026-02-03T04:10:00.000Z");
    expect(read?.birthDate).toBe("1990-05-17");
    const stored = JSON.stringify(read?.report);
    expect(stored).not.toContain("Jordan");
    expect(stored).not.toContain("Example");
    expect(stored).not.toContain("1990");
    expect(JSON.stringify(read)).not.toContain("Jordan");
  });

  it("reads a threshold that was not found as empty", () => {
    const read = parseVo2Details(
      detailsText({ thresholds: ["Ventilatory Thresholds:VT1 HR: - Power: -", "VT2 HR: 160 [bpm] Power: 150 [W]"] })
    );
    expect(read?.report.thresholds.vt1).toEqual({ heartRate: null, powerW: null, caloriesPerHour: null });
    expect(read?.report.thresholds.vt2.heartRate).toBe(160);
  });

  it("drops a zone line that does not have four edges", () => {
    const read = parseVo2Details(detailsText({ zones: ["Heart Rate [bpm]: \t\t120\t\t135\t\t155"] }));
    expect(read?.report.zones).toEqual({ heartRate: [], caloriesPerHour: [], powerW: [] });
  });

  it("converts inches and pounds", () => {
    const read = parseVo2Details(detailsText({ height: "70 in", weight: "154 lb" }));
    expect(read?.report.heightCm).toBe(178);
    expect(read?.report.weightKg).toBe(69.9);
  });

  it("settles a day-or-month date from when the workbook was made", () => {
    expect(parseVo2Details(detailsText(), "2026-02-03T04:10:00.000Z")?.report.testDate).toBe("2026-02-03");
    const monthFirst = parseVo2Details(detailsText(), "2026-03-02T04:10:00.000Z");
    expect(monthFirst?.report.testDate).toBe("2026-03-02");
    expect(monthFirst?.ambiguousDate).toBeNull();
  });

  it("falls back on the age, then flags the date for staff", () => {
    const byAge = parseVo2Details(detailsText({ birth: "1990 February 20", age: 36 }));
    expect(byAge?.report.testDate).toBe("2026-03-02");
    expect(byAge?.ambiguousDate).toBeNull();

    const unsure = parseVo2Details(detailsText());
    expect(unsure?.report.testDate).toBe("2026-02-03");
    expect(unsure?.ambiguousDate).toEqual({ text: "3/2/2026", dayFirst: "2026-02-03", monthFirst: "2026-03-02" });
  });

  it("reads dates that can only mean one day", () => {
    expect(parseVo2Details(detailsText({ date: "25/6/2026" }))?.report.testDate).toBe("2026-06-25");
    expect(parseVo2Details(detailsText({ date: "6/25/2026" }))?.report.testDate).toBe("2026-06-25");
    expect(parseVo2Details(detailsText({ date: "2026-06-25" }))?.report.testDate).toBe("2026-06-25");
    expect(parseVo2Details(detailsText({ date: "soon" }))?.report.testDate).toBe("");
  });

  it("reads long dates", () => {
    expect(readLongDate("1990 May 17")).toBe("1990-05-17");
    expect(readLongDate("17 May 1990")).toBe("1990-05-17");
    expect(readLongDate("1990/05/17")).toBe("1990-05-17");
    expect(readLongDate("30 February 1990")).toBeNull();
    expect(readLongDate("")).toBeNull();
  });
});

describe("reading the readings", () => {
  it("maps the columns and trims the empty rows after the test", () => {
    const read = readVo2Samples(sheetRows());
    expect(read?.missing).toEqual([]);
    expect(read?.samples).toHaveLength(16);
    expect(read?.samples[0]).toEqual({
      t: 30, vo2: 12, hr: 95, rf: 20, tv: 1.5, ve: 30, eqO2: 25.5, feO2: 16.4, power: 50, calories: 300,
    });
    expect(read?.samples[15].t).toBe(480);
    expect(read?.absolute[0]).toBe(840);
  });

  it("treats a zero breath or heart reading as not taken, but keeps zero power", () => {
    const rows = sheetRows();
    rows[3][4] = "0";
    rows[3][13] = "0";
    const read = readVo2Samples(rows);
    expect(read?.samples[2].hr).toBeNull();
    expect(read?.samples[2].power).toBe(0);
  });

  it("names the columns the sheet does not have", () => {
    expect(readVo2Samples(sheetRows({ drop: "Calories[kcal/hr]" }))?.missing).toEqual(["calories"]);
  });

  it("refuses a sheet without the analyser's headings", () => {
    expect(readVo2Samples([["Date", "Steps"], ["1", "2"]])).toBeNull();
    expect(readVo2Samples([])).toBeNull();
  });
});

describe("putting the two files together", () => {
  it("reads a clean test with nothing to flag", () => {
    const result = parsed();
    expect(result.problems).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.birthDate).toBe("1990-05-17");
    expect(result.report.samples).toHaveLength(16);
    expect(result.report.testDate).toBe("2026-02-03");
  });

  it("reads the same test from real workbook bytes", () => {
    const sheet = readXlsxSheet(workbook(sheetRows()));
    const result = parseVo2Test(detailsText(), sheet!);
    expect(result?.problems).toEqual([]);
    expect(result?.report.testDate).toBe("2026-02-03");
    expect(result?.report.samples).toHaveLength(16);
  });

  it("gives nothing when either file is not from the analyser", () => {
    expect(parseVo2Test("hello", { rows: sheetRows(), createdAt: null })).toBeNull();
    expect(parseVo2Test(detailsText(), { rows: [["Date"]], createdAt: null })).toBeNull();
  });

  it("stops a readings file made for a different body weight", () => {
    expect(parsed({ weight: "90 kg" }).problems).toContain(
      "The readings do not match the body weight in the details file"
    );
  });

  it("stops readings that run for a different length of time", () => {
    expect(parsed({ elapsed: "20:00" }).problems).toContain(
      "The readings do not cover the same length of time as the test details"
    );
  });

  it("stops a VO2 max the readings do not back up", () => {
    expect(parsed({ vo2: "55.0" }).problems).toContain("VO2 max in the test details does not agree with the readings");
    expect(parsed({ vo2: "20.0" }).problems).toContain("VO2 max in the test details does not agree with the readings");
  });

  it("stops a test with too few readings", () => {
    const result = parsed({ elapsed: "1:00" }, sheetRows().slice(0, 3));
    expect(result.problems).toContain("The readings file has too few readings");
  });

  it("warns about a date staff must check, missing columns, zones and thresholds", () => {
    const result = parsed(
      {
        zones: [],
        thresholds: ["Ventilatory Thresholds:VT1 HR: - Power: -", "VT2 HR: - Power: -"],
        intensity: "km/h",
      },
      sheetRows({ drop: "Calories[kcal/hr]" }),
      null
    );
    expect(result.problems).toEqual([]);
    expect(result.warnings).toEqual([
      "The file writes the test date as 3/2/2026. Check the date below against the report.",
      "This test was stepped in km/h, not watts. The power numbers may not be watts.",
      "The readings file has no column for calories.",
      "The details file has no training zones.",
      "No ventilatory threshold was found in this test.",
    ]);
  });

  it("asks staff for a date it could not read", () => {
    expect(parsed({ date: "soon" }).warnings).toContain("The test date could not be read. Enter it from the report.");
  });
});

describe("checking a report before it is saved", () => {
  const report = () => parsed().report;

  it("keeps a clean report as it is", () => {
    const check = checkVo2Report(report(), TODAY);
    expect(check).toEqual({ ok: true, report: report() });
  });

  it("keeps only the fields it knows", () => {
    const check = checkVo2Report({ ...report(), athleteName: ATHLETE, birthDate: "1990-05-17" }, TODAY);
    expect(check.ok).toBe(true);
    expect(JSON.stringify(check)).not.toContain("Jordan");
    expect(JSON.stringify(check)).not.toContain("1990");
  });

  it("rounds a typed percentile and drops one that is out of range", () => {
    const rounded = checkVo2Report({ ...report(), percentile: 79.6 }, TODAY);
    expect(rounded.ok && rounded.report.percentile).toBe(80);
    const dropped = checkVo2Report({ ...report(), percentile: 140 }, TODAY);
    expect(dropped.ok && dropped.report.percentile).toBeNull();
  });

  it("keeps typed threshold calories within bounds", () => {
    const base = report();
    const typed = checkVo2Report(
      { ...base, thresholds: { ...base.thresholds, vt2: { ...base.thresholds.vt2, caloriesPerHour: 640 } } },
      TODAY
    );
    expect(typed.ok && typed.report.thresholds.vt2.caloriesPerHour).toBe(640);
    const wild = checkVo2Report(
      { ...base, thresholds: { ...base.thresholds, vt2: { ...base.thresholds.vt2, caloriesPerHour: 90_000 } } },
      TODAY
    );
    expect(wild.ok && wild.report.thresholds.vt2.caloriesPerHour).toBeNull();
  });

  it("refuses a report with no date, a future date, no VO2 max or no readings", () => {
    expect(checkVo2Report(null, TODAY)).toEqual({ ok: false, error: "That test could not be read" });
    expect(checkVo2Report({ ...report(), testDate: "" }, TODAY)).toEqual({ ok: false, error: "Enter the test date" });
    expect(checkVo2Report({ ...report(), testDate: "2026-02-30" }, TODAY)).toEqual({
      ok: false,
      error: "Enter the test date",
    });
    expect(checkVo2Report({ ...report(), testDate: "2027-01-05" }, TODAY)).toEqual({
      ok: false,
      error: "The test date cannot be in the future",
    });
    const base = report();
    expect(checkVo2Report({ ...base, maximal: { ...base.maximal, vo2: null } }, TODAY)).toEqual({
      ok: false,
      error: "That test has no VO2 max to save",
    });
    expect(checkVo2Report({ ...base, samples: base.samples.slice(0, 3) }, TODAY)).toEqual({
      ok: false,
      error: "That test has no readings to save",
    });
  });

  it("refuses a report whose numbers disagree", () => {
    const base = report();
    expect(checkVo2Report({ ...base, maximal: { ...base.maximal, vo2: 60 } }, TODAY)).toEqual({
      ok: false,
      error: "Those files did not read cleanly, so the test was not saved",
    });
  });

  it("finds each way the details and readings can disagree", () => {
    const base = report();
    expect(vo2ReadingProblems(base)).toEqual([]);
    expect(vo2ReadingProblems({ ...base, samples: [...base.samples].reverse() })).toContain(
      "The readings are not in time order"
    );
    expect(vo2ReadingProblems({ ...base, maximal: { ...base.maximal, heartRate: 195 } })).toContain(
      "Heart rate at VO2 max is higher than any reading"
    );
    expect(vo2ReadingProblems({ ...base, maximal: { ...base.maximal, powerW: 260 } })).toContain(
      "Power at VO2 max is higher than any reading"
    );
    expect(
      vo2ReadingProblems({ ...base, zones: { ...base.zones, heartRate: [120, 155, 135, 172] } })
    ).toContain("The training zones for heart rate are not in rising order");
  });

  it("stores the test at its clock time, or midday when the time is not known", () => {
    expect(vo2TestedAt(report()).toISOString()).toBe("2026-02-03T14:05:09.000Z");
    expect(vo2TestedAt({ testDate: "2026-02-03", startTime: null }).toISOString()).toBe("2026-02-03T12:00:00.000Z");
  });
});

describe("pairing the two files", () => {
  const details = { fileName: "anything.bin", bytes: new TextEncoder().encode(detailsText()) };
  const readings = { fileName: "anything-else.bin", bytes: workbook(sheetRows()) };

  it("tells the files apart by what is inside, in either order", () => {
    expect(pairVo2Files([details, readings])).toEqual({ ok: true, details, readings });
    expect(pairVo2Files([readings, details])).toEqual({ ok: true, details, readings });
  });

  it("needs exactly one of each", () => {
    expect(pairVo2Files([details])).toEqual({ ok: false, error: VO2_FILES_HINT });
    expect(pairVo2Files([details, details])).toEqual({ ok: false, error: VO2_FILES_HINT });
    expect(pairVo2Files([readings, readings])).toEqual({ ok: false, error: VO2_FILES_HINT });
    expect(pairVo2Files([details, readings, readings])).toEqual({ ok: false, error: VO2_FILES_HINT });
  });

  it("refuses files that are too big", () => {
    const big = { fileName: "big.txt", bytes: new Uint8Array(MAX_VO2_BYTES) };
    expect(pairVo2Files([big, readings])).toEqual({
      ok: false,
      error: "The two files must be 2 MB or smaller in total",
    });
  });
});

describe("laying the report out", () => {
  const report = (): Vo2ReportData => parsed().report;

  it("formats numbers, changes and times", () => {
    expect(formatVo2Number(1234.56)).toBe("1,234.6");
    expect(formatVo2Number(38.5, 1, 1)).toBe("38.5");
    expect(formatVo2Number(-2)).toBe("\u22122");
    expect(formatVo2Number(-0.04)).toBe("0");
    expect(formatVo2Change(1.26)).toBe("+1.3");
    expect(formatVo2Change(-2)).toBe("\u22122");
    expect(formatVo2Change(0)).toBe("0");
    expect(formatVo2Clock(733)).toBe("12:13");
    expect(formatVo2Clock(3725)).toBe("1:02:05");
    expect(formatVo2StartTime("14:05:09")).toBe("2:05 pm");
    expect(formatVo2StartTime("00:10:00")).toBe("12:10 am");
    expect(formatVo2StartTime(null)).toBeNull();
  });

  it("lists the headline cards with the change from the earlier test", () => {
    const now = report();
    expect(vo2Metrics(now).map((metric) => [metric.label, metric.value, metric.change])).toEqual([
      ["VO2 max", 38.5, null],
      ["Power", 200, null],
      ["Heart rate", 180, null],
      ["Ventilation", 95, null],
      ["Tidal volume", 2.4, null],
      ["Breathing rate", 40.1, null],
    ]);
    const before = { ...now, maximal: { ...now.maximal, vo2: 36, powerW: null } };
    const changed = vo2Metrics(now, before);
    expect(changed[0].change).toBeCloseTo(2.5);
    expect(changed[1].change).toBeNull();
    expect(vo2Metrics({ ...now, maximal: { ...now.maximal, tidalVolume: null } })).toHaveLength(5);
  });

  it("turns zone edges into ranges", () => {
    expect(vo2ZoneRows(report())).toEqual([
      { zone: 1, name: "Warm up", heartRate: "Up to 120", calories: "Up to 300", power: "Up to 50" },
      { zone: 2, name: "Fat burning", heartRate: "120 to 135", calories: "300 to 420", power: "50 to 90" },
      { zone: 3, name: "Endurance", heartRate: "135 to 155", calories: "420 to 610", power: "90 to 150" },
      { zone: 4, name: "Vigorous", heartRate: "155 to 172", calories: "610 to 800", power: "150 to 190" },
      { zone: 5, name: "Maximal", heartRate: "172 and over", calories: "800 and over", power: "190 and over" },
    ]);
    const flat = { ...report(), zones: { heartRate: [], caloriesPerHour: [], powerW: [0, 0, 60, 215] } };
    expect(vo2ZoneRows(flat).map((row) => row.power)).toEqual(["0", "0", "0 to 60", "60 to 215", "215 and over"]);
    expect(vo2ZoneRows(flat)[0].heartRate).toBeNull();
    expect(vo2ZoneRows({ ...report(), zones: { heartRate: [], caloriesPerHour: [], powerW: [] } })).toEqual([]);
  });

  it("places a percentile along the comparison bar", () => {
    expect(vo2PercentilePosition(0)).toBe(0);
    expect(vo2PercentilePosition(10)).toBeCloseTo(15);
    expect(vo2PercentilePosition(80)).toBeCloseTo(66);
    expect(vo2PercentilePosition(99)).toBeCloseTo(96.8);
    expect(vo2PercentilePosition(100)).toBeCloseTo(100);
    expect(vo2PercentilePosition(140)).toBeCloseTo(100);
    expect(vo2PercentileBand(10)).toBe("Very poor");
    expect(vo2PercentileBand(79)).toBe("Good");
    expect(vo2PercentileBand(80)).toBe("Excellent");
    expect(vo2PercentileBand(99)).toBe("Superior");
  });

  it("works out low, high and average of a reading", () => {
    const stats = vo2Stats(report().samples, "hr");
    expect(stats?.min).toBe(95);
    expect(stats?.max).toBe(181);
    expect(stats?.avg).toBeCloseTo(HR.reduce((sum, value) => sum + value, 0) / HR.length);
    expect(vo2Stats([], "hr")).toBeNull();
  });

  it("marks VO2 max at the end of the best minute", () => {
    expect(vo2PeakTime(report())).toBe(480);
    const early = report();
    early.samples[5].vo2 = 45;
    early.samples[6].vo2 = 45;
    expect(vo2PeakTime(early)).toBe(210);
    expect(vo2PeakTime({ ...report(), samples: [] })).toBeNull();
  });

  it("marks a threshold where heart rate last climbed through it before VO2 max", () => {
    expect(vo2ThresholdTime(report(), 160)).toBeCloseTo(375);
    expect(vo2ThresholdTime(report(), 130)).toBeCloseTo(240);
    expect(vo2ThresholdTime(report(), 200)).toBeNull();
    expect(vo2ThresholdTime(report(), null)).toBeNull();
  });

  it("plots power against heart rate and oxygen use while the load was rising", () => {
    const plot = vo2LoadPlot(report(), "hr");
    expect(plot?.points).toHaveLength(11);
    expect(plot?.points[0]).toEqual({ x: 112, power: 75 });
    expect(plot?.points[10]).toEqual({ x: 176, power: 200 });
    expect(plot?.fit).toHaveLength(2);
    expect(plot!.fit[0].x).toBe(112);
    expect(plot!.fit[1].x).toBe(176);
    expect(plot!.fit[0].power).toBeLessThan(plot!.fit[1].power);
    expect(vo2LoadPlot(report(), "vo2")?.points[0]).toEqual({ x: 18, power: 75 });
  });

  it("fits a straight line exactly when the points sit on one", () => {
    const base = report();
    const line = {
      ...base,
      samples: base.samples.map((entry, index) => ({ ...entry, hr: 100 + index * 5, power: index < 2 ? 50 : 50 + index * 10 })),
    };
    const plot = vo2LoadPlot(line, "hr");
    expect(plot?.fit).toEqual([
      { x: 110, power: 70 },
      { x: 175, power: 200 },
    ]);
  });

  it("gives no plot when the load never rose", () => {
    const base = report();
    const flat = { ...base, samples: base.samples.map((entry) => ({ ...entry, power: 50 })) };
    expect(vo2LoadPlot(flat, "hr")).toBeNull();
    const none = { ...base, samples: base.samples.map((entry) => ({ ...entry, power: null })) };
    expect(vo2LoadPlot(none, "hr")).toBeNull();
  });
});
