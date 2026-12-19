/**
 * Read a Hologic whole body report, with or without the provider's cover page.
 * Values are taken from the row they are printed on. Nothing is estimated.
 * The patient's name and identifier are never read.
 */
import {
  emptyCompositionRow,
  emptyDexaReport,
  emptyHistoryRow,
  type DexaCompositionRow,
  type DexaHistoryRow,
  type DexaIndexKey,
  type DexaReportData,
} from "@/lib/dexa/report";
import {
  cellDate,
  cellNumber,
  findDate,
  numbersAfter,
  numbersIn,
  pageText,
  regionFromLabel,
  rowText,
  sexFromText,
  type LayoutCell,
  type LayoutPage,
} from "@/lib/dexa/layout";

const INDEX_LABELS: ReadonlyArray<[RegExp, DexaIndexKey]> = [
  [/^total body % ?fat$/i, "percentFat"],
  [/^fat mass\/height/i, "fatMassIndex"],
  [/^android\/gynoid ratio/i, "androidGynoidRatio"],
  [/^% ?fat trunk\/% ?fat legs/i, "trunkLegsFatRatio"],
  [/^trunk\/limb fat mass ratio/i, "trunkLimbFatMassRatio"],
  [/^est\.? vat mass/i, "vatMassG"],
  [/^est\.? vat volume/i, "vatVolumeCm3"],
  [/^est\.? vat area/i, "vatAreaCm2"],
  [/^lean\/height/i, "leanMassIndex"],
  [/^appen\.? lean\/height/i, "appendicularLeanIndex"],
];

type TableKind = "bone" | "summary" | "detail";
type TrendMetric = "percentFat" | "fatG" | "leanG" | "totalMassG" | "bmd";

const TREND_TITLES: ReadonlyArray<[RegExp, TrendMetric]> = [
  [/^total body % ?fat results$/i, "percentFat"],
  [/^total fat mass results$/i, "fatG"],
  [/^total lean mass results$/i, "leanG"],
  [/^total mass results$/i, "totalMassG"],
];

function nextCell(cells: readonly LayoutCell[], label: RegExp): string | null {
  const index = cells.findIndex((cell) => label.test(cell.text));
  if (index < 0) return null;
  const inline = cells[index].text.replace(label, "").trim();
  return inline || cells[index + 1]?.text || null;
}

export function isHologicPage(page: LayoutPage): boolean {
  return page.rows.some((row) =>
    row.cells.some((cell) =>
      /^(dxa results summary:?|adipose indices|body composition results)$/i.test(cell.text) ||
      /^total percent body fat$/i.test(cell.text)
    )
  );
}

function setIfEmpty<T extends object, K extends keyof T>(target: T, key: K, value: T[K]) {
  if (target[key] === null || target[key] === undefined) target[key] = value;
}

export function parseHologicPages(pages: readonly LayoutPage[]): {
  report: DexaReportData;
  birthDate: string | null;
} {
  const report = emptyDexaReport("hologic");
  let birthDate: string | null = null;
  let coverDate: string | null = null;
  let coverBmd: number | null = null;
  const composition = new Map<string, DexaCompositionRow>();
  const history = new Map<string, DexaHistoryRow>();
  const notes = new Set<string>();

  const compositionRow = (region: DexaCompositionRow["region"]) => {
    const existing = composition.get(region);
    if (existing) return existing;
    const created = emptyCompositionRow(region);
    composition.set(region, created);
    return created;
  };
  const historyRow = (date: string) => {
    const existing = history.get(date);
    if (existing) return existing;
    const created = emptyHistoryRow(date);
    history.set(date, created);
    return created;
  };

  for (const page of pages) {
    const isCover = page.rows.some((row) =>
      row.cells.some((cell) => /^total percent body fat$/i.test(cell.text))
    );
    let table: { kind: TableKind; left: number; right: number } | null = null;
    let trend: TrendMetric | null = null;
    let macrosNext = false;
    let commentsFrom: number | null = null;
    const comments: string[] = [];

    if (!isCover && !report.provider) {
      const heading = page.rows[0];
      const text = heading ? rowText(heading) : "";
      if (heading?.cells.length === 1 && text.length <= 80 && !/\d/.test(text)) report.provider = text;
    }

    for (const row of page.rows) {
      const cells = row.cells;
      const text = rowText(row);

      for (const cell of cells) {
        const sex = cell.text.match(/^sex:\s*(\w+)/i);
        if (sex && !report.sex) report.sex = sexFromText(sex[1]);
        const height = cell.text.match(/^height:\s*(\d+(?:\.\d+)?)\s*cm/i);
        if (height && report.heightCm === null) report.heightCm = Number(height[1]);
        const weight = cell.text.match(/^weight:\s*(\d+(?:\.\d+)?)\s*kg/i);
        if (weight && report.weightKg === null) report.weightKg = Number(weight[1]);
        const age = cell.text.match(/^age:\s*(\d+(?:\.\d+)?)/i);
        if (age && report.ageYears === null) report.ageYears = Number(age[1]);
        const born = cell.text.match(/^dob:\s*(.+)$/i);
        if (born && !birthDate) birthDate = findDate(born[1]);
      }

      const scanDate = nextCell(cells, /^scan date:\s*/i);
      if (scanDate && !report.scanDate) report.scanDate = findDate(scanDate) ?? "";
      const analysis = nextCell(cells, /^analysis:\s*/i);
      if (analysis) {
        if (!report.analysisDate) report.analysisDate = findDate(analysis);
        const version = analysis.match(/version\s+(\d+(?:\.\d+)+)/i);
        if (version && !report.software) report.software = version[1];
      }
      const model = nextCell(cells, /^model:\s*/i);
      if (model && !report.device) {
        const name = model.replace(/\(s\/n[^)]*\)/i, "").trim();
        if (name && !/:$/.test(name)) report.device = `Hologic ${name}`;
      }

      if (isCover) {
        const date = nextCell(cells, /^date:\s*/i);
        if (date && !coverDate) coverDate = findDate(date);
        for (let i = 0; i < cells.length; i++) {
          const cell = cells[i].text;
          const fat = cell.match(/^(\d+(?:\.\d+)?)\s*%\s*\(recommended limits/i);
          if (fat) {
            setIfEmpty(report.indices, "percentFat", Number(fat[1]));
            const limits = cells
              .slice(i + 1)
              .map((next) => next.text.match(/^\d+(?:\.\d+)?\s*%\s*to\s*\d+(?:\.\d+)?\s*%/i))
              .find((found) => found !== null);
            if (limits) report.printed.bodyFatRecommended = limits[0];
          }
          const vat = cell.match(/^(\d+(?:\.\d+)?)\s*cm\b[^-]*-\s*(.+)$/i);
          if (vat) {
            setIfEmpty(report.indices, "vatAreaCm2", Number(vat[1]));
            report.printed.vatRisk = vat[2].trim();
          }
          const rate = cell.match(/^(\d[\d ]*)\s*kcal\/day$/i);
          if (rate) report.indices.metabolicRateKcal = Number(rate[1].replace(/ /g, ""));
          const density = cell.match(/^(\d+(?:\.\d+)?)\s*g\.?\/?cm/i);
          if (density) coverBmd = Number(density[1]);
        }

        if (cells.some((cell) => /^protein \(g\)$/i.test(cell.text))) {
          macrosNext = true;
        } else if (macrosNext) {
          const values = numbersIn(cells, 5);
          if (values.length === 4) {
            report.printed.macros = {
              proteinG: values[0],
              carbohydrateG: values[1],
              fatG: values[2],
              kcalPerDay: values[3],
            };
            macrosNext = false;
          }
        }

        if (cells.some((cell) => /^comments?:$/i.test(cell.text))) {
          commentsFrom = row.y;
        } else if (commentsFrom !== null) {
          if (commentsFrom - row.y <= 18 && comments.length < 6) {
            comments.push(text);
            commentsFrom = row.y;
          } else {
            commentsFrom = null;
          }
        }
        continue;
      }

      const regionHeader = cells.find((cell) => /^region$/i.test(cell.text));
      if (regionHeader) {
        const index = cells.indexOf(regionHeader);
        const split = cells.find((cell) => /^measure$/i.test(cell.text));
        const inTable = cells.filter((cell) => !split || cell.x < split.x);
        const kind: TableKind = inTable.some((cell) => /^bmd$/i.test(cell.text))
          ? "bone"
          : /^bmc$/i.test(cells[index + 1]?.text ?? "")
            ? "detail"
            : "summary";
        table = { kind, left: regionHeader.x - 8, right: split ? split.x : Number.POSITIVE_INFINITY };
      } else if (table) {
        const scope = table;
        const inTable = cells.filter((cell) => cell.x >= scope.left && cell.x < scope.right);
        const region = inTable[0] ? regionFromLabel(inTable[0].text) : null;
        if (region) {
          const values = numbersAfter(inTable, 0);
          if (table.kind === "bone" && values.length >= 3) {
            if (!report.bone.some((entry) => entry.region === region)) {
              report.bone.push({ region, areaCm2: values[0], bmcG: values[1], bmd: values[2] });
            }
          } else if (table.kind === "detail" && values.length >= 6) {
            const entry = compositionRow(region);
            entry.bmcG = values[0];
            entry.fatG = values[1];
            entry.leanG = values[2];
            entry.leanPlusBmcG = values[3];
            entry.totalMassG = values[4];
            entry.percentFat = values[5];
          } else if (table.kind === "summary" && values.length >= 4) {
            const entry = compositionRow(region);
            setIfEmpty(entry, "fatG", values[0]);
            setIfEmpty(entry, "leanPlusBmcG", values[1]);
            setIfEmpty(entry, "totalMassG", values[2]);
            setIfEmpty(entry, "percentFat", values[3]);
            if (values.length >= 6) {
              entry.percentFatYoungNormal = values[4];
              entry.percentFatAgeMatched = values[5];
            }
          }
        }
      }

      for (let i = 0; i < cells.length; i++) {
        const match = INDEX_LABELS.find(([pattern]) => pattern.test(cells[i].text));
        if (!match) continue;
        const values = numbersAfter(cells, i, 3);
        if (values.length === 0) continue;
        report.indices[match[1]] = values[0];
        if (values.length === 3) {
          report.percentiles[match[1]] = { youngNormal: values[1], ageMatched: values[2] };
        }
      }

      const title = TREND_TITLES.find(([pattern]) => cells.some((cell) => pattern.test(cell.text)));
      if (title) trend = title[1];
      if (
        cells.some((cell) => /^scan date$/i.test(cell.text)) &&
        cells.some((cell) => /^bmd$/i.test(cell.text))
      ) {
        trend = "bmd";
      }
      const dateIndex = cells.findIndex((cell) => cellDate(cell.text) !== null);
      if (trend && dateIndex >= 0) {
        const date = cellDate(cells[dateIndex].text) as string;
        const values = numbersAfter(cells, dateIndex, 3);
        if (values.length >= 2) {
          const entry = historyRow(date);
          entry.ageYears = values[0];
          entry[trend] = values[1];
          if (trend === "bmd" && values.length >= 3) entry.tScore = values[2];
        }
      }

      const precision = text.match(/total bmd cv\s*(\d+(?:\.\d+)?)\s*%/i);
      if (precision) notes.add(`Total bone density coefficient of variation: ${precision[1]}%.`);
      const change = text.match(/lsc is\s*(\d+(?:\.\d+)?)\s*g\/cm/i);
      if (change) notes.add(`Least significant change for bone density: ${change[1]} g/cm².`);
    }

    if (comments.length > 0 && !report.printed.comments) {
      report.printed.comments = comments.join(" ");
    }

    const whole = pageText(page);
    const scores = whole.match(/t-score vs\.\s*([^.]+)\.\s*source:\s*(\d{4}\s*[A-Za-z/]+)/i);
    if (scores) notes.add(`T-score and Z-score reference: ${scores[1].trim()}, ${scores[2].trim()}.`);
    const fat = whole.match(/source:\s*(nhanes[^.]*)\./i);
    if (fat) notes.add(`Body fat reference: ${fat[1].trim()}.`);
    if (/images? not for diagnostic use/i.test(whole)) notes.add("Scan images are not for diagnostic use.");
  }

  if (!report.scanDate && coverDate) report.scanDate = coverDate;
  report.composition = [...composition.values()];
  report.history = [...history.values()].sort((a, b) => b.scanDate.localeCompare(a.scanDate));
  report.boneSummary.tScore =
    report.history.find((row) => row.scanDate === report.scanDate)?.tScore ?? null;
  report.indices.totalBmd = report.bone.find((row) => row.region === "total")?.bmd ?? coverBmd;
  report.notes = [...notes];

  return { report, birthDate };
}
