import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  formatValdAsymmetry,
  formatValdValue,
  valdAsymmetrySide,
  valdBandPlace,
  valdBarReach,
  valdChartPosition,
  valdChartSummary,
  valdHasComparisons,
  valdOrdinal,
  valdReadings,
  valdTileLayout,
} from "@/lib/vald/display";
import { MAX_VALD_BYTES, VALD_FILE_HINT, valdFileError } from "@/lib/vald/import-policy";
import {
  isValdReport,
  parseValdPages,
  type ValdPage,
  type ValdShape,
  type ValdWord,
} from "@/lib/vald/parse-report";
import { readValdPdf } from "@/lib/vald/read-pdf";
import {
  checkValdReport,
  MAX_VALD_TILES,
  valdAsymmetryRange,
  valdReportedAt,
  type ValdReportData,
  type ValdTile,
} from "@/lib/vald/report";

/* Every name, date and number below is made up for these tests. */

const PERSON = "Jordan Example";
const CLINIC = "Example Movement Clinic";

const BLUE = "#0085d2";
const ORANGE = "#ff7a00";
const GREY = "#404040";

interface Reading {
  text: string;
  /** Percentile to print, with the colour of its marker. */
  pct?: { text: string; colour: string };
}

interface ChartSpec {
  ticks: number[];
  /** Points up the page for one unit of the scale. */
  scale: number;
  band?: [number, number];
  /** Values to draw dots at. Defaults to the tile's results. */
  dots?: number[];
  /** Leave the lines across the plot out, as if they could not be read. */
  noLines?: boolean;
}

interface TileSpec {
  test: string;
  metric: string;
  unit: string;
  left?: Reading;
  right?: Reading;
  total?: Reading;
  /** "Asym. 8.0% Right" under the results. */
  asym?: { percent: string; side?: "Left" | "Right" };
  /** A percentage over the word Asymmetry, as the bar tiles print it. */
  bar?: string;
  chart?: ChartSpec;
  /** Print the right percentile before the left one. */
  chipsReversed?: boolean;
}

const word = (x: number, y: number, height: number, text: string): ValdWord => ({ x, y, height, text });

/** One tile as the report lays it out, in a box whose top-left corner is given. */
function tile(left: number, top: number, spec: TileSpec): ValdPage {
  const words: ValdWord[] = [];
  const shapes: ValdShape[] = [];
  const box = { x0: left, x1: left + 278, y0: top - 168, y1: top };
  shapes.push({ ...box, paint: "fill", colour: "#ffffff" }, { ...box, paint: "stroke", colour: "#e5e5e5" });
  // The device picture: a small grey square with drawing inside it.
  shapes.push({ x0: left + 10, x1: left + 50, y0: top - 50, y1: top - 10, paint: "fill", colour: "#e5e5e5" });
  words.push(word(left + 56, top - 24.7, 12, spec.test), word(left + 56, top - 39, 9, spec.metric));

  const values: number[] = [];
  if (spec.chart) {
    // Results stacked down the left edge, then the chart.
    let y = top - 63;
    for (const [label, reading] of [["Left", spec.left], ["Right", spec.right]] as const) {
      if (!reading) continue;
      words.push(word(left + 9.7, y, 7.8, label));
      words.push(word(left + 9.7, y - 15.7, 15, reading.text), word(left + 40.7, y - 15.7, 13.5, spec.unit));
      values.push(Number(reading.text));
      y -= 45;
    }
    if (spec.total) {
      words.push(word(left + 9.7, top - 105, 15, spec.total.text), word(left + 52.5, top - 105, 10, spec.unit));
      values.push(Number(spec.total.text));
    }
    if (spec.asym) {
      words.push(word(left + 9.7, top - 155.2, 9, "Asym."), word(left + 37.8, top - 155.2, 9, `${spec.asym.percent}%`));
      if (spec.asym.side) words.push(word(left + 59.9, top - 155.2, 9, spec.asym.side));
    }

    const chips = [spec.left?.pct, spec.right?.pct, spec.total?.pct].filter(
      (chip): chip is { text: string; colour: string } => Boolean(chip)
    );
    if (spec.chipsReversed) chips.reverse();
    chips.forEach((chip, index) => {
      const x = left + 104.5 + index * 87;
      shapes.push({ x0: x - 11.8, x1: x - 6.6, y0: top - 68, y1: top - 62.7, paint: "stroke", colour: chip.colour });
      shapes.push({ x0: x - 15.2, x1: x - 3.2, y0: top - 65.4, y1: top - 65.3, paint: "stroke", colour: chip.colour });
      words.push(word(x, top - 66.7, 9, chip.text), word(x + 20.7, top - 66.7, 9, "pct."));
    });

    const { ticks, scale } = spec.chart;
    const plot = { x0: left + 105, x1: left + 261 };
    const bottom = top - 154.5;
    const lineY = (value: number) => bottom + 3.4 + (value - ticks[0]) * scale;
    const topLine = lineY(ticks[ticks.length - 1]) + 2.2;
    ticks.forEach((tick) => words.push(word(left + 86, lineY(tick) - 2.7, 7.5, String(tick))));
    if (!spec.chart.noLines) {
      shapes.push({ ...plot, y0: bottom, y1: bottom, paint: "stroke", colour: "#c3c3c3" });
      for (const y of [...ticks.map(lineY), topLine]) {
        shapes.push({ x0: plot.x0, x1: plot.x1 - 1.5, y0: y - 0.35, y1: y + 0.35, paint: "fill", colour: "#e5e5e5" });
      }
    }
    if (spec.chart.band) {
      const [low, high] = spec.chart.band;
      shapes.push({ ...plot, y0: lineY(low), y1: lineY(high), paint: "fill", colour: "#f3f1f1" });
      for (const y of [lineY(low), lineY(high)]) {
        shapes.push({ ...plot, y0: y - 0.35, y1: y + 0.35, paint: "fill", colour: "#a8a29e" });
      }
    }
    const colours = [spec.left && BLUE, spec.right && ORANGE, spec.total && GREY].filter(Boolean) as string[];
    (spec.chart.dots ?? values).forEach((value, index) => {
      const y = lineY(value);
      shapes.push({ x0: left + 180.7, x1: left + 185.3, y0: y - 2.3, y1: y + 2.3, paint: "fill", colour: "#ffffff" });
      shapes.push({ x0: left + 180.7, x1: left + 185.3, y0: y - 2.3, y1: y + 2.3, paint: "stroke", colour: colours[index] ?? GREY });
    });
  } else if (spec.left || spec.right) {
    // Two large results side by side over the asymmetry bar.
    if (spec.left) {
      words.push(word(left + 9.7, top - 80, 12, "Left"));
      words.push(word(left + 9.7, top - 109.2, 27, spec.left.text), word(left + 60.6, top - 109.2, 18, spec.unit));
    }
    if (spec.right) {
      words.push(word(left + 144, top - 80, 12, "Right"));
      words.push(word(left + 144, top - 109.2, 27, spec.right.text), word(left + 194.9, top - 109.2, 18, spec.unit));
    }
    if (spec.bar) {
      shapes.push({ x0: left + 11.2, x1: left + 139.5, y0: top - 149.7, y1: top - 137.7, paint: "fill", colour: "#e5e5e5" });
      shapes.push({ x0: left + 123, x1: left + 136.5, y0: top - 146.7, y1: top - 140.7, paint: "stroke", colour: BLUE });
      words.push(word(left + 103.4, top - 146, 7.3, `${spec.bar}%`), word(left + 116.3, top - 161.7, 9, "Asymmetry"));
    }
  } else if (spec.total) {
    words.push(word(left + 9.7, top - 111, 27, spec.total.text), word(left + 67.1, top - 111, 18, spec.unit));
  }
  return { words, shapes };
}

/** A page: the letterhead and the person's details, then tiles in two columns. */
function page(specs: TileSpec[], options: { date?: string | null; age?: string | null } = {}): ValdPage {
  const words: ValdWord[] = [
    word(83.7, 808.9, 9, CLINIC),
    word(83.7, 796.2, 9, "1 Example Street, Sampletown"),
    word(83.7, 782.7, 9, "ph: 0000 000 000"),
    word(477.2, 808.2, 9, "Profile"), word(502.3, 808.2, 9, ":"), word(534, 808.2, 9, PERSON),
    word(477.2, 796.2, 9, "Report By"), word(515.8, 796.2, 9, ":"), word(534, 796.2, 9, "Sam Tester"),
    word(247.4, 29.7, 9, "powered by"),
  ];
  if (options.date !== null) {
    words.push(
      word(477.2, 784.2, 9, "Report Date"),
      word(524.2, 784.2, 9, ":"),
      word(536.8, 784.2, 9, options.date ?? "14 Mar 2026")
    );
  }
  if (options.age !== null) {
    words.push(word(14.2, 731.7, 13.5, PERSON), word(14.2, 716.7, 9, options.age ?? "Age: 41 (02 Feb 1985)"));
  }
  const shapes: ValdShape[] = [];
  specs.forEach((spec, index) => {
    const built = tile(index % 2 === 0 ? 15 : 301.5, 697.9 - Math.floor(index / 2) * 175.5, spec);
    words.push(...built.words);
    shapes.push(...built.shapes);
  });
  return { words, shapes };
}

const KNEE: TileSpec = {
  test: "Knee Extension",
  metric: "Max Force - Left and Right",
  unit: "N",
  left: { text: "412", pct: { text: "61st", colour: BLUE } },
  right: { text: "448", pct: { text: "72nd", colour: ORANGE } },
  asym: { percent: "8.0", side: "Right" },
  chart: { ticks: [200, 300, 400, 500, 600], scale: 0.17, band: [330, 470] },
};

const JUMP: TileSpec = {
  test: "Countermovement Jump",
  metric: "Jump Height (Flight Time)",
  unit: "cm",
  total: { text: "31.6", pct: { text: "42nd", colour: GREY } },
  chart: { ticks: [0, 20, 40, 60], scale: 1.05, band: [28, 40] },
};

const HOP: TileSpec = {
  test: "Single Leg Hop",
  metric: "Max Distance",
  unit: "mm",
  left: { text: "512" },
  right: { text: "498" },
  bar: "2.7",
};

const DROP: TileSpec = {
  test: "Drop Jump",
  metric: "Reactive Strength Index",
  unit: "m/s",
  total: { text: "1.85" },
};

const PULL: TileSpec = {
  test: "Isometric Pull",
  metric: "Peak Force - Both Sides",
  unit: "N",
  total: { text: "2260", pct: { text: "23rd", colour: GREY } },
  asym: { percent: "1.4", side: "Left" },
  chart: { ticks: [0, 1000, 2000, 3000, 4000], scale: 0.0134, band: [2400, 3300] },
};

function parsed(pages: ValdPage[]) {
  const result = parseValdPages(pages);
  if (!result) throw new Error("the report did not parse");
  return result;
}

const TODAY = new Date("2026-12-16T00:00:00.000Z");

describe("reading a report", () => {
  it("reads the date, the age and every tile in the order they are printed", () => {
    const result = parsed([page([KNEE, JUMP, HOP, DROP]), page([PULL])]);
    expect(result.problems).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.birthDate).toBe("1985-02-02");
    expect(result.report.reportDate).toBe("2026-03-14");
    expect(result.report.ageYears).toBe(41);
    expect(result.report.tiles.map((entry) => entry.test)).toEqual([
      "Knee Extension",
      "Countermovement Jump",
      "Single Leg Hop",
      "Drop Jump",
      "Isometric Pull",
    ]);
  });

  it("reads a left and right result with percentiles, asymmetry and the chart", () => {
    const [knee] = parsed([page([KNEE])]).report.tiles;
    expect(knee).toEqual({
      test: "Knee Extension",
      metric: "Max Force - Left and Right",
      unit: "N",
      left: { value: 412, decimals: 0, percentile: 61 },
      right: { value: 448, decimals: 0, percentile: 72 },
      total: null,
      asymmetry: { percent: 8, decimals: 1, side: "right" },
      chart: { min: 180, max: 613, ticks: [200, 300, 400, 500, 600], band: { low: 330, high: 470 } },
    });
  });

  it("reads a single result with its percentile and chart", () => {
    const [jump] = parsed([page([JUMP])]).report.tiles;
    expect(jump.total).toEqual({ value: 31.6, decimals: 1, percentile: 42 });
    expect(jump.left).toBeNull();
    expect(jump.unit).toBe("cm");
    expect(jump.chart?.ticks).toEqual([0, 20, 40, 60]);
    expect(jump.chart?.band).toEqual({ low: 28, high: 40 });
    expect(jump.chart?.min).toBeCloseTo(-3.2, 1);
  });

  it("reads two large results with an asymmetry bar, which names no side", () => {
    const [hop] = parsed([page([HOP])]).report.tiles;
    expect(hop.left).toEqual({ value: 512, decimals: 0, percentile: null });
    expect(hop.right).toEqual({ value: 498, decimals: 0, percentile: null });
    expect(hop.asymmetry).toEqual({ percent: 2.7, decimals: 1, side: null });
    expect(hop.chart).toBeNull();
    expect(hop.unit).toBe("mm");
  });

  it("reads one large result on its own, keeping its decimal places", () => {
    const [drop] = parsed([page([DROP])]).report.tiles;
    expect(drop.total).toEqual({ value: 1.85, decimals: 2, percentile: null });
    expect(drop.asymmetry).toBeNull();
    expect(drop.chart).toBeNull();
  });

  it("reads a both-sides total that still prints an asymmetry", () => {
    const [pull] = parsed([page([PULL])]).report.tiles;
    expect(pull.total).toEqual({ value: 2260, decimals: 0, percentile: 23 });
    expect(pull.asymmetry).toEqual({ percent: 1.4, decimals: 1, side: "left" });
    expect(pull.chart?.band).toEqual({ low: 2400, high: 3300 });
  });

  it("never holds the person's name, their birth date or the clinic", () => {
    const result = parsed([page([KNEE, JUMP, HOP, DROP])]);
    const stored = JSON.stringify(result.report);
    for (const secret of ["Jordan", "Example", "Clinic", "Sampletown", "Tester", "1985", "0000"]) {
      expect(stored).not.toContain(secret);
    }
    expect(JSON.stringify(result)).not.toContain("Jordan");
  });

  it("gives each percentile to the side its marker is coloured for, whatever the order", () => {
    const [knee] = parsed([page([{ ...KNEE, chipsReversed: true }])]).report.tiles;
    expect(knee.left?.percentile).toBe(61);
    expect(knee.right?.percentile).toBe(72);
  });

  it("gives uncoloured percentiles to the results in printed order", () => {
    const plain: TileSpec = {
      ...KNEE,
      left: { text: "412", pct: { text: "61st", colour: GREY } },
      right: { text: "448", pct: { text: "72nd", colour: GREY } },
    };
    const [knee] = parsed([page([plain])]).report.tiles;
    expect(knee.left?.percentile).toBe(61);
    expect(knee.right?.percentile).toBe(72);
  });

  it("flags a percentile it cannot match to a result", () => {
    const odd: TileSpec = { ...KNEE, right: { text: "448" }, left: { text: "412", pct: { text: "61st", colour: GREY } } };
    const result = parsed([page([odd])]);
    expect(result.report.tiles[0].left?.percentile).toBeNull();
    expect(result.warnings).toContain(
      "A percentile for Knee Extension could not be matched to a result. Check it against the report."
    );
  });

  it("leaves the shaded range out when a dot is not where the scale says the result is", () => {
    const result = parsed([page([{ ...KNEE, chart: { ...KNEE.chart!, dots: [300, 448] } }])]);
    expect(result.report.tiles[0].chart).toEqual({
      min: 180,
      max: 613,
      ticks: [200, 300, 400, 500, 600],
      band: null,
    });
    expect(result.warnings).toContain(
      "The chart for Knee Extension does not line up with its results, so the shaded range is left out."
    );
  });

  it("keeps the scale but no shaded range when the chart's lines cannot be read", () => {
    const result = parsed([page([{ ...JUMP, chart: { ...JUMP.chart!, noLines: true } }])]);
    expect(result.report.tiles[0].chart).toEqual({ min: -4, max: 64, ticks: [0, 20, 40, 60], band: null });
    expect(result.warnings).toContain(
      "The shaded range for Countermovement Jump could not be read from its chart, so it is left out."
    );
  });

  it("accepts a printed asymmetry that was rounded to a whole number", () => {
    const rounded: TileSpec = { ...HOP, left: { text: "1310" }, right: { text: "742" }, bar: "43" };
    expect(parsed([page([rounded])]).warnings).toEqual([]);
  });

  it("warns when the asymmetry does not follow from the two results", () => {
    const wrongSize = parsed([page([{ ...KNEE, asym: { percent: "18.0", side: "Right" } }])]);
    expect(wrongSize.warnings).toEqual([
      "The asymmetry for Knee Extension does not follow from its left and right results. Check all three.",
    ]);
    const wrongSide = parsed([page([{ ...KNEE, asym: { percent: "8.0", side: "Left" } }])]);
    expect(wrongSide.warnings).toHaveLength(1);
    expect(parsed([page([{ ...HOP, bar: "12" }])]).warnings).toHaveLength(1);
  });

  it("stops a report with a tile it cannot read a result from", () => {
    const empty: TileSpec = { test: "Hip Abduction", metric: "Max Force", unit: "N" };
    const result = parsed([page([KNEE, empty])]);
    expect(result.problems).toEqual(["No result could be read for Hip Abduction"]);
    expect(result.report.tiles).toHaveLength(1);
  });

  it("tells staff when a test name is cut short", () => {
    const result = parsed([page([{ ...KNEE, test: "Shoulder External Rotation 90° Ab..." }])]);
    expect(result.warnings).toContain("A test name is cut short on the report. You can write it out in full below.");
  });

  it("asks staff for a date it cannot read", () => {
    const result = parsed([page([DROP], { date: "soon" })]);
    expect(result.report.reportDate).toBe("");
    expect(result.warnings).toContain("The report date could not be read. Enter it from the report.");
  });

  it("reads a report with no age line", () => {
    const result = parsed([page([DROP], { age: null })]);
    expect(result.report.ageYears).toBeNull();
    expect(result.birthDate).toBeNull();
  });

  it("refuses pages that are not a report", () => {
    expect(isValdReport([page([KNEE])])).toBe(true);
    expect(parseValdPages([page([KNEE], { date: null })])).toBeNull();
    expect(parseValdPages([page([])])).toBeNull();
    expect(parseValdPages([{ words: [word(10, 700, 12, "Invoice 0001")], shapes: [] }])).toBeNull();
    expect(parseValdPages([])).toBeNull();
  });
});

describe("reading a report from a PDF file", () => {
  it("finds the words, the tile and the chart drawn in a real PDF", async () => {
    const pdf = await PDFDocument.create();
    const sheet = pdf.addPage([595, 842]);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const text = (value: string, x: number, y: number, size: number) =>
      sheet.drawText(value, { x, y, size, font, color: rgb(0.2, 0.2, 0.2) });
    const grey = rgb(0.9, 0.9, 0.9);

    text(CLINIC, 84, 809, 9);
    text(PERSON, 14, 732, 13.5);
    text("Age: 41 (02 Feb 1985)", 14, 717, 9);
    text("Report Date", 400, 784, 9);
    text("14 Mar 2026", 520, 784, 9);

    sheet.drawRectangle({ x: 15, y: 530, width: 278, height: 168, color: rgb(1, 1, 1), borderColor: grey, borderWidth: 2 });
    text("Countermovement Jump", 71, 673, 12);
    text("Jump Height (Flight Time)", 71, 659, 9);
    text("31.6", 25, 593, 15);
    text("cm", 68, 593, 10);
    text("42nd pct.", 238, 621, 9);
    // The scale: 0 at y 543.4 and 1.05 points for each unit.
    const lineY = (value: number) => 543.4 + value * 1.05;
    for (const tick of [0, 20, 40, 60]) {
      text(String(tick), 100, lineY(tick) - 2.7, 7.5);
      sheet.drawRectangle({ x: 124, y: lineY(tick) - 0.35, width: 152, height: 0.7, color: grey });
    }
    sheet.drawRectangle({ x: 124, y: lineY(28), width: 152, height: lineY(40) - lineY(28), color: rgb(0.95, 0.94, 0.94) });
    sheet.drawCircle({ x: 200, y: lineY(31.6), size: 2.3, borderColor: rgb(0.25, 0.25, 0.25), borderWidth: 1 });

    const result = parseValdPages(await readValdPdf(await pdf.save()));
    expect(result?.problems).toEqual([]);
    expect(result?.birthDate).toBe("1985-02-02");
    expect(result?.report.reportDate).toBe("2026-03-14");
    expect(result?.report.ageYears).toBe(41);
    expect(result?.report.tiles).toHaveLength(1);
    const [jump] = result!.report.tiles;
    expect(jump.test).toBe("Countermovement Jump");
    expect(jump.metric).toBe("Jump Height (Flight Time)");
    expect(jump.unit).toBe("cm");
    expect(jump.total).toEqual({ value: 31.6, decimals: 1, percentile: 42 });
    expect(jump.chart?.ticks).toEqual([0, 20, 40, 60]);
    expect(jump.chart?.band).toEqual({ low: 28, high: 40 });
    expect(JSON.stringify(result?.report)).not.toContain("Jordan");
  });

  it("gives no report for a PDF that is not one", async () => {
    const pdf = await PDFDocument.create();
    const sheet = pdf.addPage([595, 842]);
    sheet.drawText("Invoice 0001", { x: 50, y: 700, size: 12, font: await pdf.embedFont(StandardFonts.Helvetica) });
    expect(parseValdPages(await readValdPdf(await pdf.save()))).toBeNull();
  });
});

describe("checking a report before it is saved", () => {
  const report = (): ValdReportData => parsed([page([KNEE, JUMP, HOP, DROP])]).report;

  it("keeps a clean report as it is", () => {
    expect(checkValdReport(report(), TODAY)).toEqual({ ok: true, report: report() });
  });

  it("keeps only the fields it knows", () => {
    const base = report();
    const check = checkValdReport(
      { ...base, profile: PERSON, tiles: base.tiles.map((entry) => ({ ...entry, reportBy: "Sam Tester" })) },
      TODAY
    );
    expect(check.ok).toBe(true);
    expect(JSON.stringify(check)).not.toContain("Jordan");
    expect(JSON.stringify(check)).not.toContain("Tester");
  });

  it("refuses a report with no date, a future date or no results", () => {
    expect(checkValdReport(null, TODAY)).toEqual({ ok: false, error: "That report could not be read" });
    expect(checkValdReport({ ...report(), reportDate: "" }, TODAY)).toEqual({ ok: false, error: "Enter the report date" });
    expect(checkValdReport({ ...report(), reportDate: "2026-02-30" }, TODAY)).toEqual({
      ok: false,
      error: "Enter the report date",
    });
    expect(checkValdReport({ ...report(), reportDate: "2027-01-05" }, TODAY)).toEqual({
      ok: false,
      error: "The report date cannot be in the future",
    });
    expect(checkValdReport({ ...report(), tiles: [] }, TODAY)).toEqual({
      ok: false,
      error: "That report has no results to save",
    });
  });

  it("refuses a tile with no test name or no result, and too many tiles", () => {
    const base = report();
    const unnamed = { ...base, tiles: [{ ...base.tiles[0], test: "  " }] };
    const empty = { ...base, tiles: [{ ...base.tiles[0], left: null, right: null, total: null }] };
    for (const bad of [unnamed, empty]) {
      expect(checkValdReport(bad, TODAY)).toEqual({
        ok: false,
        error: "That report did not read cleanly, so it was not saved",
      });
    }
    const many = { ...base, tiles: Array.from({ length: MAX_VALD_TILES + 1 }, () => base.tiles[0]) };
    expect(checkValdReport(many, TODAY)).toEqual({
      ok: false,
      error: "That report has more results than one report can hold",
    });
  });

  it("drops a percentile, a chart or an asymmetry that makes no sense", () => {
    const base = report();
    const tiles: ValdTile[] = [
      {
        ...base.tiles[0],
        left: { value: 412, decimals: 0, percentile: 140 },
        right: { value: 448, decimals: 9, percentile: 71.6 },
        asymmetry: { percent: -3, decimals: 1, side: "right" },
        chart: { min: 600, max: 200, ticks: [200, 300], band: null },
      },
      { ...base.tiles[1], chart: { min: 0, max: 60, ticks: [40, 20], band: { low: 28, high: 40 } } },
      { ...base.tiles[1], chart: { min: 0, max: 60, ticks: [0, 20, 40, 60], band: { low: 40, high: 28 } } },
    ];
    const check = checkValdReport({ ...base, tiles }, TODAY);
    if (!check.ok) throw new Error(check.error);
    expect(check.report.tiles[0].left?.percentile).toBeNull();
    expect(check.report.tiles[0].right).toEqual({ value: 448, decimals: 0, percentile: 72 });
    expect(check.report.tiles[0].asymmetry).toBeNull();
    expect(check.report.tiles[0].chart).toBeNull();
    expect(check.report.tiles[1].chart).toBeNull();
    expect(check.report.tiles[2].chart).toEqual({ min: 0, max: 60, ticks: [0, 20, 40, 60], band: null });
  });

  it("stores the report at midday on its date", () => {
    expect(valdReportedAt(report()).toISOString()).toBe("2026-03-14T12:00:00.000Z");
  });

  it("works out the asymmetry the printed results allow", () => {
    const range = valdAsymmetryRange(
      { value: 412, decimals: 0, percentile: null },
      { value: 448, decimals: 0, percentile: null }
    );
    expect(range!.low).toBeCloseTo(7.82, 1);
    expect(range!.high).toBeCloseTo(8.25, 1);
    const same = valdAsymmetryRange(
      { value: 30.2, decimals: 1, percentile: null },
      { value: 30.2, decimals: 1, percentile: null }
    );
    expect(same!.low).toBe(0);
    expect(valdAsymmetryRange({ value: 0, decimals: 0, percentile: null }, { value: 0, decimals: 0, percentile: null })).toBeNull();
  });
});

describe("choosing the file", () => {
  const pdf = { fileName: "report.pdf", bytes: new TextEncoder().encode("%PDF-1.7 made up") };

  it("takes one PDF", () => {
    expect(valdFileError([pdf])).toBeNull();
  });

  it("refuses none, more than one, a file that is not a PDF, or one that is too big", () => {
    expect(valdFileError([])).toBe(VALD_FILE_HINT);
    expect(valdFileError([pdf, pdf])).toBe("Choose one report PDF at a time");
    expect(valdFileError([{ fileName: "report.pdf", bytes: new TextEncoder().encode("hello") }])).toBe(
      "The report must be a PDF"
    );
    expect(valdFileError([{ fileName: "big.pdf", bytes: new Uint8Array(MAX_VALD_BYTES + 1) }])).toBe(
      "The report must be 5 MB or smaller"
    );
  });
});

describe("laying the report out", () => {
  const tiles = () => parsed([page([KNEE, JUMP, HOP, DROP])]).report.tiles;

  it("prints results as the report does", () => {
    expect(formatValdValue({ value: 2260, decimals: 0, percentile: null })).toBe("2260");
    expect(formatValdValue({ value: 31.6, decimals: 1, percentile: null })).toBe("31.6");
    expect(formatValdValue({ value: 1.8, decimals: 2, percentile: null })).toBe("1.80");
    expect(formatValdAsymmetry({ percent: 8, decimals: 1, side: "right" })).toBe("8.0%");
    expect(formatValdAsymmetry({ percent: 43, decimals: 0, side: null })).toBe("43%");
  });

  it("writes percentiles as ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 42, 61, 100].map(valdOrdinal)).toEqual([
      "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "42nd", "61st", "100th",
    ]);
  });

  it("picks a layout for each kind of tile", () => {
    expect(tiles().map(valdTileLayout)).toEqual(["chart", "chart", "sides", "single"]);
    expect(valdReadings(tiles()[0]).map((entry) => entry.side)).toEqual(["left", "right"]);
    expect(valdReadings(tiles()[3]).map((entry) => entry.side)).toEqual([null]);
  });

  it("leans the asymmetry to the named side, or to the higher result", () => {
    const [knee, jump, hop] = tiles();
    expect(valdAsymmetrySide(knee)).toBe("right");
    expect(valdAsymmetrySide(jump)).toBeNull();
    expect(valdAsymmetrySide(hop)).toBe("left");
    expect(valdAsymmetrySide({ ...hop, right: hop.left })).toBeNull();
  });

  it("sizes the asymmetry bar", () => {
    expect(valdBarReach(15)).toBe(15);
    expect(valdBarReach(0.6)).toBe(4);
    expect(valdBarReach(240)).toBe(100);
  });

  it("places results and the shaded range on the chart", () => {
    const chart = tiles()[1].chart!;
    expect(valdChartPosition(chart, chart.min)).toBe(0);
    expect(valdChartPosition(chart, chart.max)).toBe(100);
    expect(valdChartPosition(chart, 9999)).toBe(100);
    expect(valdChartPosition(chart, -9999)).toBe(0);
    expect(valdChartPosition({ min: 0, max: 60, ticks: [0, 60], band: null }, 15)).toBe(25);
    expect(valdBandPlace(chart, 20)).toBe("below");
    expect(valdBandPlace(chart, 31.6)).toBe("inside");
    expect(valdBandPlace(chart, 41)).toBe("above");
    expect(valdBandPlace({ ...chart, band: null }, 31.6)).toBeNull();
    expect(valdBandPlace(null, 31.6)).toBeNull();
  });

  it("describes a chart in words", () => {
    expect(valdChartSummary(tiles()[0])).toBe(
      "Chart of Knee Extension, Max Force - Left and Right. Left 412 N, 61st percentile, inside the shaded range. Right 448 N, 72nd percentile, inside the shaded range."
    );
    expect(valdChartSummary(tiles()[1])).toBe(
      "Chart of Countermovement Jump, Jump Height (Flight Time). 31.6 cm, 42nd percentile, inside the shaded range."
    );
  });

  it("knows when a report has percentiles or shaded ranges to credit", () => {
    expect(valdHasComparisons(tiles())).toBe(true);
    expect(valdHasComparisons(tiles().slice(2))).toBe(false);
  });
});
