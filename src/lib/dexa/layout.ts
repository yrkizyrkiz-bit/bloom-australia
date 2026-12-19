/**
 * Text from a report page, kept with its position.
 * DEXA reports are tables, and plain text extraction returns them column by column.
 * Grouping the words back into the rows they were printed on lets each value be read against its label.
 */
import type { DexaRegion } from "@/lib/dexa/report";

export interface LayoutCell {
  x: number;
  text: string;
}

export interface LayoutRow {
  y: number;
  cells: LayoutCell[];
}

export interface LayoutPage {
  rows: LayoutRow[];
}

/** Words whose baselines sit within this many points are on the same printed line. */
const ROW_TOLERANCE = 4;

/** Group positioned words into rows, top of the page first, each row left to right. */
export function groupRows(
  items: ReadonlyArray<{ x: number; y: number; text: string }>,
  tolerance = ROW_TOLERANCE
): LayoutRow[] {
  const words = items
    .map((item) => ({ x: item.x, y: item.y, text: item.text.replace(/\s+/g, " ").trim() }))
    .filter((item) => item.text !== "")
    .sort((a, b) => b.y - a.y || a.x - b.x);

  const rows: LayoutRow[] = [];
  for (const word of words) {
    const current = rows[rows.length - 1];
    if (current && current.y - word.y <= tolerance) {
      current.cells.push({ x: word.x, text: word.text });
    } else {
      rows.push({ y: word.y, cells: [{ x: word.x, text: word.text }] });
    }
  }
  for (const row of rows) row.cells.sort((a, b) => a.x - b.x);
  return rows;
}

export function rowText(row: LayoutRow): string {
  return row.cells.map((cell) => cell.text).join(" ");
}

export function pageText(page: LayoutPage): string {
  return page.rows.map(rowText).join(" ");
}

export function pageHas(page: LayoutPage, pattern: RegExp): boolean {
  return page.rows.some((row) => row.cells.some((cell) => pattern.test(cell.text)));
}

/** A cell that is only a number, such as "1 999", "17.5%" or "-10.3". */
export function cellNumber(text: string): number | null {
  const clean = text.replace(/\u2212/g, "-").trim();
  if (!/^-?\d[\d ,]*(\.\d+)?%?$/.test(clean)) return null;
  const value = Number(clean.replace(/[ ,%]/g, ""));
  return Number.isFinite(value) ? value : null;
}

/** The run of number cells that follows a position in a row. */
export function numbersAfter(cells: readonly LayoutCell[], index: number, limit = 12): number[] {
  const values: number[] = [];
  for (let i = index + 1; i < cells.length && values.length < limit; i++) {
    const value = cellNumber(cells[i].text);
    if (value === null) break;
    values.push(value);
  }
  return values;
}

/** The number cells in a row, left to right, skipping words between them. */
export function numbersIn(cells: readonly LayoutCell[], limit = 12): number[] {
  const values: number[] = [];
  for (const cell of cells) {
    if (values.length >= limit) break;
    const value = cellNumber(cell.text);
    if (value !== null) values.push(value);
  }
  return values;
}

const MONTHS: Record<string, number> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
};

function dayKey(year: number, month: number, day: number): string | null {
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

/**
 * The first date in a piece of text, as YYYY-MM-DD.
 * Reads day first: 10/12/2024, 31.08.2018 and 31 August 2018.
 */
export function findDate(text: string): string | null {
  const numeric = text.match(/(?<!\d)(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?!\d)/);
  if (numeric) return dayKey(Number(numeric[3]), Number(numeric[2]), Number(numeric[1]));
  const worded = text.match(/(?<!\d)(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})(?!\d)/);
  if (worded) {
    const name = worded[2].toLowerCase();
    const month =
      MONTHS[name] ??
      Object.entries(MONTHS).find(([full]) => name.length === 3 && full.startsWith(name))?.[1];
    if (month) return dayKey(Number(worded[3]), month, Number(worded[1]));
  }
  return null;
}

/** A cell that is a date and nothing else, as the trend tables print it. */
export function cellDate(text: string): string | null {
  return /^\d{1,2}[/.]\d{1,2}[/.]\d{4}$/.test(text.trim()) ? findDate(text) : null;
}

const REGION_LABELS: ReadonlyArray<[RegExp, DexaRegion]> = [
  [/^(l|left) arm$/i, "left_arm"],
  [/^(r|right) arm$/i, "right_arm"],
  [/^(l|left) ribs$/i, "left_ribs"],
  [/^(r|right) ribs$/i, "right_ribs"],
  [/^t spine$/i, "t_spine"],
  [/^l spine$/i, "l_spine"],
  [/^pelvis$/i, "pelvis"],
  [/^trunk$/i, "trunk"],
  [/^(l|left) leg$/i, "left_leg"],
  [/^(r|right) leg$/i, "right_leg"],
  [/^sub ?total$/i, "subtotal"],
  [/^head$/i, "head"],
  [/^total$/i, "total"],
  [/^android( \(a\))?$/i, "android"],
  [/^gynoid( \(g\))?$/i, "gynoid"],
];

export function regionFromLabel(text: string): DexaRegion | null {
  const clean = text.trim();
  for (const [pattern, region] of REGION_LABELS) if (pattern.test(clean)) return region;
  return null;
}

export function sexFromText(text: string): "female" | "male" | null {
  if (/^\s*f(emale)?\b/i.test(text)) return "female";
  if (/^\s*m(ale)?\b/i.test(text)) return "male";
  return null;
}

/** The leading number of a value with a unit, such as "161 cm" or "73 Years". */
export function leadingNumber(text: string): number | null {
  const match = text.replace(/\u2212/g, "-").match(/^\s*(-?\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : null;
}
