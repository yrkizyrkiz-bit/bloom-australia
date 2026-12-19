/**
 * Read a VALD report PDF into a report for staff to check.
 * The PDF is a grid of tiles. Each tile has a test name, a measure, one or two results, and
 * sometimes a percentile, an asymmetry and a small chart with a shaded range.
 * This works from the words and the drawn shapes with their positions, so each number is read
 * from inside its own tile. The header above the tiles is not read, apart from the report date
 * and the age line, so the person's name and the clinic's details are never held.
 */
import { findDate } from "@/lib/dexa/layout";
import {
  emptyValdReport,
  MAX_VALD_TILES,
  valdAsymmetryRange,
  type ValdAsymmetry,
  type ValdChart,
  type ValdReading,
  type ValdReportData,
  type ValdSide,
  type ValdTile,
} from "@/lib/vald/report";

/** A word on the page. x and y are the left end of its baseline, in points from the bottom left. */
export interface ValdWord {
  x: number;
  y: number;
  /** Size of the type, in points. */
  height: number;
  text: string;
}

/** The box around something drawn on the page, and how it was painted. */
export interface ValdShape {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  paint: "fill" | "stroke";
  /** #rrggbb, lower case. */
  colour: string;
}

export interface ValdPage {
  words: ValdWord[];
  shapes: ValdShape[];
}

export interface ValdParseResult {
  report: ValdReportData;
  /** YYYY-MM-DD from the age line, for one comparison with the member's. Never stored. */
  birthDate: string | null;
  /** Things staff should look at before saving. */
  warnings: string[];
  /** Reasons the file cannot be imported. */
  problems: string[];
}

interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const NUMBER = /^-?\d+(?:\.\d+)?$/;
const PERCENT = /^(\d+(?:\.\d+)?)\s*%$/;
const PERCENTILE = /^(\d{1,3})(?:st|nd|rd|th)\b/i;

/** Tick labels on a chart are the smallest numbers on a tile. Results are the largest. */
const TICK_MAX_HEIGHT = 8.5;
const RESULT_MIN_HEIGHT = 11;
/** The test name and the measure sit in this much of the top of a tile. */
const TITLE_DEPTH = 48;

function inside(box: Box, x: number, y: number): boolean {
  return x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1;
}

function decimalsOf(text: string): number {
  const at = text.indexOf(".");
  return at < 0 ? 0 : Math.min(4, text.length - at - 1);
}

/** The tiles on a page: the large outlined cards, top row first, left to right. */
function tileBoxes(page: ValdPage): Box[] {
  const boxes: Box[] = [];
  for (const shape of page.shapes) {
    if (shape.paint !== "stroke") continue;
    if (shape.x1 - shape.x0 < 150 || shape.y1 - shape.y0 < 90) continue;
    const known = boxes.some(
      (box) =>
        Math.abs(box.x0 - shape.x0) < 2 &&
        Math.abs(box.x1 - shape.x1) < 2 &&
        Math.abs(box.y0 - shape.y0) < 2 &&
        Math.abs(box.y1 - shape.y1) < 2
    );
    if (!known) boxes.push({ x0: shape.x0, x1: shape.x1, y0: shape.y0, y1: shape.y1 });
  }
  // A box that holds another is a frame around the page, not a tile.
  const tiles = boxes.filter(
    (box) =>
      !boxes.some(
        (other) =>
          other !== box && other.x0 >= box.x0 && other.x1 <= box.x1 && other.y0 >= box.y0 && other.y1 <= box.y1
      )
  );
  return tiles.sort((a, b) => (Math.abs(a.y1 - b.y1) > 5 ? b.y1 - a.y1 : a.x0 - b.x0));
}

/** Words on one printed line, left to right. */
function rowOf(words: readonly ValdWord[], y: number, tolerance = 2.5): ValdWord[] {
  return words.filter((word) => Math.abs(word.y - y) <= tolerance).sort((a, b) => a.x - b.x);
}

function hue(colour: string): ValdSide | "plain" {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(colour);
  if (!match) return "plain";
  const red = parseInt(match[1], 16);
  const blue = parseInt(match[3], 16);
  // The report draws the left side in blue and the right side in orange.
  if (blue - red > 60) return "left";
  if (red - blue > 60) return "right";
  return "plain";
}

/** Round to a step that suits the size of the scale, so a value read from a drawing is tidy. */
function tidy(value: number, span: number): number {
  if (!(span > 0)) return value;
  const step = 10 ** Math.floor(Math.log10(span)) / 100;
  return Number((Math.round(value / step) * step).toPrecision(10));
}

interface ChartRead {
  chart: ValdChart;
  /** The values of the dots drawn on the chart. Null when the scale could not be measured. */
  dots: number[] | null;
}

/** Read a tile's chart: the scale from its labels and lines, and the shaded range from its drawing. */
function readChart(ticks: readonly ValdWord[], shapes: readonly ValdShape[]): ChartRead | null {
  const labels = [...ticks]
    .map((word) => ({ value: Number(word.text), y: word.y, height: word.height }))
    .sort((a, b) => a.value - b.value);
  for (let index = 1; index < labels.length; index++) {
    if (labels[index].value === labels[index - 1].value) return null;
  }
  if (labels.length < 2) return null;
  const values = labels.map((label) => label.value);
  const step = (values[values.length - 1] - values[0]) / (values.length - 1);
  const plain: ChartRead = {
    chart: {
      min: values[0] - step * 0.2,
      max: values[values.length - 1] + step * 0.2,
      ticks: values,
      band: null,
    },
    dots: null,
  };

  // The lines across the plot: thin and wide.
  const lines = shapes
    .filter((shape) => shape.y1 - shape.y0 <= 1.2 && shape.x1 - shape.x0 >= 60)
    .map((shape) => ({ y: (shape.y0 + shape.y1) / 2, x0: shape.x0, width: shape.x1 - shape.x0 }));
  if (lines.length < 2) return plain;

  // Each label sits a little under its line. Find that gap, then pair every label with its line.
  const gaps = labels
    .map((label) => {
      const want = label.y + label.height * 0.36;
      const nearest = lines.reduce((best, line) => (Math.abs(line.y - want) < Math.abs(best.y - want) ? line : best));
      return nearest.y - label.y;
    })
    .sort((a, b) => a - b);
  const gap = gaps[Math.floor(gaps.length / 2)];
  const pairs = labels.flatMap((label) => {
    const want = label.y + gap;
    const nearest = lines.reduce((best, line) => (Math.abs(line.y - want) < Math.abs(best.y - want) ? line : best));
    return Math.abs(nearest.y - want) <= 0.8 ? [{ value: label.value, y: nearest.y }] : [];
  });
  if (pairs.length < 2) return plain;

  const first = pairs[0];
  const last = pairs[pairs.length - 1];
  const slope = (last.y - first.y) / (last.value - first.value);
  if (!(slope > 0)) return plain;
  if (pairs.some((pair) => Math.abs(first.y + (pair.value - first.value) * slope - pair.y) > 1.2)) return plain;
  const valueAt = (y: number) => first.value + (y - first.y) / slope;

  const bottom = Math.min(...lines.map((line) => line.y));
  const top = Math.max(...lines.map((line) => line.y));
  const width = Math.max(...lines.map((line) => line.width));
  const left = Math.min(...lines.map((line) => line.x0));
  const span = valueAt(top) - valueAt(bottom);

  const bands = shapes.filter(
    (shape) =>
      shape.paint === "fill" &&
      shape.colour !== "#ffffff" &&
      shape.y1 - shape.y0 > 1.5 &&
      shape.x1 - shape.x0 >= width * 0.9 &&
      shape.y0 >= bottom - 1 &&
      shape.y1 <= top + 1 &&
      shape.y1 - shape.y0 < top - bottom - 1
  );
  const band =
    bands.length === 1
      ? { low: tidy(valueAt(bands[0].y0), span), high: tidy(valueAt(bands[0].y1), span) }
      : null;

  const dots = shapes
    .filter((shape) => {
      const w = shape.x1 - shape.x0;
      const h = shape.y1 - shape.y0;
      const y = (shape.y0 + shape.y1) / 2;
      return (
        shape.paint === "stroke" &&
        w >= 3 && w <= 8 && h >= 3 && h <= 8 && Math.abs(w - h) <= 1 &&
        shape.x0 >= left && y >= bottom - 3 && y <= top + 3
      );
    })
    .map((shape) => valueAt((shape.y0 + shape.y1) / 2));

  return {
    chart: {
      min: tidy(valueAt(bottom), span),
      max: tidy(valueAt(top), span),
      ticks: values,
      band: band && band.high > band.low ? band : null,
    },
    dots,
  };
}

interface TileRead {
  tile: ValdTile | null;
  name: string;
  warnings: string[];
}

function readTile(box: Box, page: ValdPage): TileRead {
  const words = page.words.filter((word) => inside(box, word.x, word.y));
  const shapes = page.shapes.filter(
    (shape) => shape.x0 >= box.x0 - 1 && shape.x1 <= box.x1 + 1 && shape.y0 >= box.y0 - 1 && shape.y1 <= box.y1 + 1
  );
  const warnings: string[] = [];

  // The test name is the top line, the measure is under it.
  const titles = words.filter((word) => word.y >= box.y1 - TITLE_DEPTH).sort((a, b) => b.y - a.y || a.x - b.x);
  const titleRows: string[] = [];
  let rowY: number | null = null;
  for (const word of titles) {
    if (rowY !== null && Math.abs(rowY - word.y) <= 2.5) titleRows[titleRows.length - 1] += ` ${word.text}`;
    else titleRows.push(word.text);
    rowY = word.y;
  }
  const test = titleRows[0]?.trim() ?? "";
  const metric = titleRows.slice(1).join(" ").trim();
  const name = test || "a test with no name";

  const body = words.filter((word) => word.y < box.y1 - TITLE_DEPTH);
  const ticks = body.filter((word) => NUMBER.test(word.text) && word.height <= TICK_MAX_HEIGHT);

  // Asymmetry, printed either as "Asym. 4.2% Right" or as a number over the word Asymmetry.
  let asymmetry: ValdAsymmetry | null = null;
  const used = new Set<ValdWord>();
  const inline = body.find((word) => /^Asym\.?(\s|$)/i.test(word.text));
  const barLabel = body.find((word) => /^Asymmetry$/i.test(word.text));
  if (inline) {
    const row = rowOf(body, inline.y).filter((word) => word.x >= inline.x);
    row.forEach((word) => used.add(word));
    const printed = /^Asym\.?\s+(\d+(?:\.\d+)?)\s*%(?:\s+(left|right))?/i.exec(
      row.map((word) => word.text).join(" ")
    );
    if (printed) {
      asymmetry = {
        percent: Number(printed[1]),
        decimals: Math.min(2, decimalsOf(printed[1])),
        side: printed[2] ? (printed[2].toLowerCase() as ValdSide) : null,
      };
    }
  } else if (barLabel) {
    used.add(barLabel);
    const percent = body
      .filter((word) => PERCENT.test(word.text) && word.y > barLabel.y && word.y - barLabel.y <= 30)
      .sort((a, b) => a.y - b.y)[0];
    if (percent) {
      used.add(percent);
      const number = PERCENT.exec(percent.text)![1];
      asymmetry = { percent: Number(number), decimals: Math.min(2, decimalsOf(number)), side: null };
    }
  }

  const sideLabels = body.filter((word) => /^(left|right)$/i.test(word.text) && !used.has(word));

  // Results: the large numbers. A result under a Left or Right label belongs to that side.
  let unit: string | null = null;
  const sides: Partial<Record<ValdSide, ValdReading>> = {};
  const totals: ValdReading[] = [];
  const results = body
    .filter((word) => NUMBER.test(word.text) && word.height >= RESULT_MIN_HEIGHT && !used.has(word))
    .sort((a, b) => b.y - a.y || a.x - b.x);
  for (const result of results) {
    const reading: ValdReading = {
      value: Number(result.text),
      decimals: decimalsOf(result.text),
      percentile: null,
    };
    const beside = rowOf(body, result.y).find(
      (word) =>
        word.x > result.x &&
        word.x - result.x <= 90 &&
        !NUMBER.test(word.text) &&
        !PERCENT.test(word.text) &&
        !PERCENTILE.test(word.text) &&
        !/^(left|right|pct\.?)$/i.test(word.text) &&
        word.text.length <= 12
    );
    if (beside && !unit) unit = beside.text;
    const label = sideLabels
      .filter((word) => Math.abs(word.x - result.x) <= 3 && word.y > result.y && word.y - result.y <= 40)
      .sort((a, b) => a.y - b.y)[0];
    const side = label ? (label.text.toLowerCase() as ValdSide) : null;
    if (side && !sides[side]) sides[side] = reading;
    else if (side) warnings.push(`${name} has more than one ${side} result. Check it against the report.`);
    else totals.push(reading);
  }
  if (totals.length > 1) warnings.push(`${name} has more than one result. Check it against the report.`);
  const left = sides.left ?? null;
  const right = sides.right ?? null;
  const total = totals[0] ?? null;

  // Percentiles: "79th pct." with a small marker to its left in the colour of its side.
  const chips = body
    .filter((word) => PERCENTILE.test(word.text))
    .filter(
      (word) =>
        /pct/i.test(word.text) ||
        rowOf(body, word.y).some((other) => /^pct\.?$/i.test(other.text) && other.x > word.x && other.x - word.x <= 40)
    )
    .sort((a, b) => a.x - b.x)
    .map((word) => {
      const marker = shapes.find((shape) => {
        const w = shape.x1 - shape.x0;
        const h = shape.y1 - shape.y0;
        const y = (shape.y0 + shape.y1) / 2;
        return (
          shape.paint === "stroke" &&
          w >= 3 && w <= 8 && h >= 3 && h <= 8 &&
          Math.abs(y - (word.y + 3)) <= 5 &&
          shape.x1 <= word.x + 1 &&
          word.x - shape.x1 <= 16
        );
      });
      return { value: Number(PERCENTILE.exec(word.text)![1]), side: marker ? hue(marker.colour) : ("plain" as const) };
    })
    .filter((chip) => chip.value >= 0 && chip.value <= 100);

  const open: ValdReading[] = [];
  if (left) open.push(left);
  if (right) open.push(right);
  if (total) open.push(total);
  const plainChips: number[] = [];
  for (const chip of chips) {
    const target = chip.side === "left" ? left : chip.side === "right" ? right : null;
    if (target && target.percentile === null) target.percentile = chip.value;
    else plainChips.push(chip.value);
  }
  const waiting = open.filter((reading) => reading.percentile === null);
  if (plainChips.length > 0) {
    // Markers with no side colour go to the results in the order the report prints them.
    const unsided = total && total.percentile === null ? [total] : waiting;
    if (plainChips.length === unsided.length) {
      plainChips.forEach((value, index) => (unsided[index].percentile = value));
    } else {
      warnings.push(`A percentile for ${name} could not be matched to a result. Check it against the report.`);
    }
  }

  // The chart, checked against the results: each result must have its dot where the scale says.
  let chart: ValdChart | null = null;
  const read = readChart(ticks, shapes);
  if (read) {
    chart = read.chart;
    if (read.dots === null) {
      warnings.push(`The shaded range for ${name} could not be read from its chart, so it is left out.`);
    } else {
      const span = chart.max - chart.min;
      const agrees = open.every((reading) =>
        read.dots!.some((dot) => Math.abs(dot - reading.value) <= span * 0.03)
      );
      if (!agrees) {
        chart = { ...chart, band: null };
        warnings.push(`The chart for ${name} does not line up with its results, so the shaded range is left out.`);
      }
    }
  }

  // The printed asymmetry should follow from the printed left and right results.
  if (asymmetry && left && right) {
    const range = valdAsymmetryRange(left, right);
    const higher: ValdSide | null = left.value > right.value ? "left" : right.value > left.value ? "right" : null;
    const offSide = asymmetry.side !== null && higher !== null && asymmetry.side !== higher;
    // The printed percentage is rounded too, so allow half of its last place either way.
    const slack = 0.5 / 10 ** asymmetry.decimals + 0.1;
    const offSize =
      range !== null && (asymmetry.percent < range.low - slack || asymmetry.percent > range.high + slack);
    if (offSide || offSize) {
      warnings.push(`The asymmetry for ${name} does not follow from its left and right results. Check all three.`);
    }
  }

  if (!test || (!left && !right && !total)) return { tile: null, name, warnings };
  return {
    tile: { test, metric, unit, left, right, total, asymmetry, chart },
    name,
    warnings,
  };
}

/** True when the pages look like a VALD report: outlined tiles under a report date. */
export function isValdReport(pages: readonly ValdPage[]): boolean {
  const dated = pages.some((page) => page.words.some((word) => /^Report Date\b/i.test(word.text)));
  return dated && pages.some((page) => tileBoxes(page).length > 0);
}

/** Read a report from its pages. Null when the file is not a VALD report. */
export function parseValdPages(pages: readonly ValdPage[]): ValdParseResult | null {
  if (!isValdReport(pages)) return null;
  const report = emptyValdReport();
  const warnings: string[] = [];
  const problems: string[] = [];
  let birthDate: string | null = null;

  for (const page of pages) {
    // The report date: the words on the line of its label.
    if (!report.reportDate) {
      const label = page.words.find((word) => /^Report Date\b/i.test(word.text));
      if (label) {
        const line = rowOf(page.words, label.y, 3)
          .filter((word) => word.x >= label.x)
          .map((word) => word.text)
          .join(" ");
        report.reportDate = findDate(line.replace(/^Report Date\s*:?/i, "")) ?? "";
      }
    }
    // The age line: "Age: 28 (05 Jun 1998)". The birth date is handed back and not kept.
    if (report.ageYears === null) {
      const age = page.words.map((word) => /^Age:\s*(\d{1,3})\b(.*)$/i.exec(word.text.trim())).find(Boolean);
      if (age) {
        report.ageYears = Number(age[1]);
        birthDate = findDate(age[2]);
      }
    }

    for (const box of tileBoxes(page)) {
      const read = readTile(box, page);
      warnings.push(...read.warnings);
      if (!read.tile) {
        problems.push(`No result could be read for ${read.name}`);
      } else if (report.tiles.length < MAX_VALD_TILES) {
        report.tiles.push(read.tile);
      } else if (!problems.includes("The report has more results than one report can hold")) {
        problems.push("The report has more results than one report can hold");
      }
    }
  }

  if (report.tiles.length === 0 && problems.length === 0) return null;
  if (!report.reportDate) warnings.push("The report date could not be read. Enter it from the report.");
  if (report.tiles.some((entry) => /(\.\.\.|\u2026)$/.test(entry.test))) {
    warnings.push("A test name is cut short on the report. You can write it out in full below.");
  }
  return { report, birthDate, warnings, problems };
}
