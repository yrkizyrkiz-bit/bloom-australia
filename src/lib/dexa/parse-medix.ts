/**
 * Read a Medix DR whole body report: the composition page, the bone page and the trend page.
 * Values are taken from the row they are printed on. Nothing is estimated.
 */
import {
  emptyCompositionRow,
  emptyDexaReport,
  emptyHistoryRow,
  type DexaHistoryRow,
  type DexaIndexKey,
  type DexaReportData,
} from "@/lib/dexa/report";
import {
  cellDate,
  cellNumber,
  findDate,
  leadingNumber,
  numbersIn,
  regionFromLabel,
  rowText,
  sexFromText,
  type LayoutCell,
  type LayoutPage,
} from "@/lib/dexa/layout";

const INDEX_LABELS: ReadonlyArray<[RegExp, DexaIndexKey]> = [
  [/^total body weight/i, "totalMassKg"],
  [/^body mass index/i, "bmi"],
  [/^basal metabolic rate/i, "metabolicRateKcal"],
  [/^total body % ?fat$/i, "percentFat"],
  [/^fat mass\/height/i, "fatMassIndex"],
  [/^android\/gynoid/i, "androidGynoidRatio"],
  [/^trunk\/legs/i, "trunkLegsFatRatio"],
  [/^trunk\/limb/i, "trunkLimbFatMassRatio"],
  [/^visceral adipose tissue area/i, "vatAreaCm2"],
  [/^visceral adipose tissue mass/i, "vatMassG"],
  [/^visceral adipose tissue volume/i, "vatVolumeCm3"],
  [/^subcutaneous adipose tissue area/i, "satAreaCm2"],
  [/^total body % ?lean$/i, "percentLean"],
  [/^lean mass\/height/i, "leanMassIndex"],
  [/^append\.? lean mass\/height/i, "appendicularLeanIndex"],
  [/^total body % ?bone$/i, "percentBone"],
  [/^bmc\/height/i, "bmcHeightIndex"],
];

type TrendMetric = "totalMassG" | "fatFreeG" | "fatG";

/** The value printed after a "Label:" cell, when there is one. */
function valueAfter(cells: readonly LayoutCell[], label: RegExp): string | null {
  for (let i = 0; i < cells.length; i++) {
    const text = cells[i].text;
    if (!label.test(text)) continue;
    const inline = text.replace(label, "").trim();
    if (inline) return inline;
    const next = cells[i + 1]?.text;
    if (next && !/:\s*$/.test(next)) return next;
  }
  return null;
}

export function isMedixPage(page: LayoutPage): boolean {
  return page.rows.some((row) =>
    row.cells.some((cell) =>
      /^(composition indices|bone data)$/i.test(cell.text) || /^change\/previous/i.test(cell.text)
    )
  );
}

export function parseMedixPages(pages: readonly LayoutPage[]): {
  report: DexaReportData;
  birthDate: string | null;
} {
  const report = emptyDexaReport("medix-dr");
  report.device = "Medix DR";
  let birthDate: string | null = null;
  let scanAge: number | null = null;
  let currentAge: number | null = null;
  let fmiValue: number | null = null;
  let fmiStops: number[] = [];
  let fmiLabels: string[] = [];
  const history = new Map<string, DexaHistoryRow>();
  const notes = new Set<string>();

  for (const page of pages) {
    let section: "composition" | "bone" | null = null;
    let trend: TrendMetric | null = null;
    const isTrendPage = page.rows.some((row) =>
      row.cells.some((cell) => /^change\/previous/i.test(cell.text))
    );
    const hasIndices = page.rows.some((row) =>
      row.cells.some((cell) => /^composition indices$/i.test(cell.text))
    );

    if (!report.provider) {
      const pageCounter = /\s*\d+\s*\/\s*\d+\s*$/;
      const heading = page.rows.find((row) => rowText(row).replace(pageCounter, "") !== "");
      const text = heading ? rowText(heading).replace(pageCounter, "") : "";
      if (text && text.length <= 80 && !/\d{3}/.test(text)) report.provider = text;
    }

    for (const row of page.rows) {
      const cells = row.cells;
      const text = rowText(row);
      const first = cells[0]?.text ?? "";

      const scanDate = valueAfter(cells, /^scan date:\s*/i);
      if (scanDate && !report.scanDate) report.scanDate = findDate(scanDate) ?? "";
      const analysisDate = valueAfter(cells, /^analysis date:\s*/i);
      if (analysisDate && !report.analysisDate) report.analysisDate = findDate(analysisDate);
      const born = valueAfter(cells, /^birth date:\s*/i);
      if (born && !birthDate) birthDate = findDate(born);
      const sex = valueAfter(cells, /^sex:\s*/i);
      if (sex && !report.sex) report.sex = sexFromText(sex);
      const height = valueAfter(cells, /^height:\s*/i);
      if (height && report.heightCm === null) report.heightCm = leadingNumber(height);
      const weight = valueAfter(cells, /^weight:\s*/i);
      if (weight && report.weightKg === null) report.weightKg = leadingNumber(weight);
      const ageAtScan = valueAfter(cells, /^scan age:\s*/i);
      if (ageAtScan && scanAge === null) scanAge = leadingNumber(ageAtScan);
      const ageNow = valueAfter(cells, /^current age:\s*/i);
      if (ageNow && currentAge === null) currentAge = leadingNumber(ageNow);

      if (cells.some((cell) => /^body composition$/i.test(cell.text))) section = "composition";
      if (cells.some((cell) => /^bone data$/i.test(cell.text))) section = "bone";

      for (let i = 0; hasIndices && i < cells.length; i++) {
        const match = INDEX_LABELS.find(([pattern]) => pattern.test(cells[i].text));
        if (!match) continue;
        const value = cells.slice(i + 1).map((cell) => cellNumber(cell.text)).find((n) => n !== null);
        if (value !== undefined && value !== null && report.indices[match[1]] === null) {
          report.indices[match[1]] = value;
        }
        break;
      }

      const fmi = text.match(/fat mass index \(fmi\)\s*=\s*(\d+(?:\.\d+)?)/i);
      if (fmi) fmiValue = Number(fmi[1]);
      if (cells.some((cell) => /^\(fmi\)\s*\d/i.test(cell.text)) && fmiStops.length === 0) {
        fmiStops = cells
          .map((cell) => cellNumber(cell.text.replace(/^\(fmi\)\s*/i, "")))
          .filter((value): value is number => value !== null);
      }
      if (cells.some((cell) => /^fat deficit$/i.test(cell.text)) && fmiLabels.length === 0) {
        fmiLabels = cells.map((cell) => cell.text);
      }

      const region = regionFromLabel(first);
      if (region && section === "composition") {
        const values = numbersIn(cells.slice(1), 8);
        if (values.length === 8 && !report.composition.some((entry) => entry.region === region)) {
          const entry = emptyCompositionRow(region);
          [
            entry.percentFat,
            entry.tissueG,
            entry.tissueAreaCm2,
            entry.fatG,
            entry.leanG,
            entry.bmcG,
            entry.bmcAreaCm2,
            entry.totalMassKg,
          ] = values;
          report.composition.push(entry);
        }
      }
      if (region && section === "bone") {
        const values = numbersIn(cells.slice(1), 3);
        if (values.length === 3 && !report.bone.some((entry) => entry.region === region)) {
          report.bone.push({ region, bmd: values[0], bmcG: values[1], areaCm2: values[2] });
        }
      }

      const zScore = text.match(/z-score\s*:\s*(-?\d+(?:\.\d+)?)(?:\s*\((\d+(?:\.\d+)?)\s*%\))?/i);
      if (zScore) {
        report.boneSummary.zScore = Number(zScore[1]);
        report.boneSummary.zScorePercent = zScore[2] ? Number(zScore[2]) : null;
      }
      const tScore = text.match(/t-score\s*:\s*(-?\d+(?:\.\d+)?)(?:\s*\((\d+(?:\.\d+)?)\s*%\))?/i);
      if (tScore) {
        report.boneSummary.tScore = Number(tScore[1]);
        report.boneSummary.tScorePercent = tScore[2] ? Number(tScore[2]) : null;
      }

      if (isTrendPage) {
        if (cells.some((cell) => /^total mass$/i.test(cell.text))) trend = "totalMassG";
        else if (cells.some((cell) => /^fat free/i.test(cell.text))) trend = "fatFreeG";
        else if (cells.some((cell) => /^fat$/i.test(cell.text))) trend = "fatG";
        const date = cellDate(first);
        if (date && trend) {
          const values = numbersIn(cells.slice(1), 2);
          if (values.length === 2) {
            const entry = history.get(date) ?? emptyHistoryRow(date);
            entry.ageYears = values[0];
            entry[trend] = values[1];
            history.set(date, entry);
          }
        }
      }

      if (/^bmd from whole body mode/i.test(text)) {
        notes.add("Bone density from a whole body scan is not for diagnostic use.");
      }
      const references = text.match(/references? values from ([A-Za-z]+),?\s*(\d{4})/i);
      if (references) notes.add(`Body composition reference values: ${references[1]} ${references[2]}.`);
      if (/bmr according to harris-benedict/i.test(text)) {
        notes.add("Metabolic rate at rest is calculated with the Harris-Benedict equation.");
      }
      const curve = text.match(/normality curve\s*:\s*(.+?)\s+date\b/i);
      if (curve) notes.add(`Bone density reference curve: ${curve[1]}.`);
      const version = text.match(/\bver\.?\s*v?(\d+(?:\.\d+)+)/i);
      if (version && !report.software) report.software = version[1];
    }
  }

  report.ageYears = scanAge ?? currentAge;
  report.history = [...history.values()].sort((a, b) => b.scanDate.localeCompare(a.scanDate));
  if (!report.scanDate && report.history.length > 0) report.scanDate = report.history[0].scanDate;
  if (report.ageYears === null) {
    report.ageYears = report.history.find((row) => row.scanDate === report.scanDate)?.ageYears ?? null;
  }
  if (report.indices.fatMassIndex === null && fmiValue !== null) report.indices.fatMassIndex = fmiValue;
  if (fmiStops.length >= 2 && fmiLabels.length === fmiStops.length - 1) {
    report.fmiScale = { stops: fmiStops, labels: fmiLabels };
  }
  report.indices.totalBmd = report.bone.find((row) => row.region === "total")?.bmd ?? null;
  report.notes = [...notes];

  return { report, birthDate };
}
