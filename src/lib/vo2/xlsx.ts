/**
 * Read the first sheet of a small .xlsx workbook into rows of text.
 * A workbook is a zip of XML files, so this unpacks the few it needs and reads the cells.
 * It reads values only: no formulas, no styles. Sizes are capped so a crafted file cannot grow.
 */
import { inflateRawSync } from "node:zlib";

const MAX_ENTRIES = 200;
const MAX_ENTRY_BYTES = 8 * 1024 * 1024;
const MAX_ROWS = 5000;
const MAX_COLUMNS = 64;

export interface XlsxSheet {
  rows: string[][];
  /** When the workbook says it was made, as an ISO time. Null when it does not say. */
  createdAt: string | null;
}

export function isZip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/** The files inside a zip, by name. Null when it is not a zip we can read. */
export function unzip(bytes: Uint8Array): Map<string, Uint8Array> | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The directory of files sits at the end, after an optional comment.
  let end = -1;
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 22 - 65_535); at--) {
    if (view.getUint32(at, true) === 0x06054b50) {
      end = at;
      break;
    }
  }
  if (end < 0) return null;
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  if (count > MAX_ENTRIES) return null;

  const files = new Map<string, Uint8Array>();
  const decoder = new TextDecoder();
  for (let entry = 0; entry < count; entry++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) return null;
    const method = view.getUint16(at + 10, true);
    const packedSize = view.getUint32(at + 20, true);
    const fullSize = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const headerAt = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + extraLength + commentLength;

    if (fullSize > MAX_ENTRY_BYTES || packedSize > MAX_ENTRY_BYTES) return null;
    if (headerAt + 30 > bytes.length || view.getUint32(headerAt, true) !== 0x04034b50) return null;
    const dataAt =
      headerAt + 30 + view.getUint16(headerAt + 26, true) + view.getUint16(headerAt + 28, true);
    if (dataAt + packedSize > bytes.length) return null;
    const packed = bytes.subarray(dataAt, dataAt + packedSize);

    if (method === 0) {
      files.set(name, packed);
    } else if (method === 8) {
      try {
        files.set(name, new Uint8Array(inflateRawSync(packed, { maxOutputLength: MAX_ENTRY_BYTES })));
      } catch {
        return null;
      }
    } else {
      return null;
    }
  }
  return files;
}

function decodeXml(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** All the text runs inside one string item or inline string. */
function runsText(xml: string): string {
  let text = "";
  for (const match of xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) text += decodeXml(match[1]);
  return text;
}

function columnIndex(reference: string): number {
  let index = 0;
  for (const letter of reference.replace(/[^A-Z]/g, "")) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

/** The first sheet of a workbook. Null when the file is not a workbook we can read. */
export function readXlsxSheet(bytes: Uint8Array): XlsxSheet | null {
  if (!isZip(bytes)) return null;
  const files = unzip(bytes);
  if (!files) return null;
  const decoder = new TextDecoder();
  const sheetName =
    [...files.keys()]
      .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
      .sort((a, b) => Number(a.replace(/\D/g, "")) - Number(b.replace(/\D/g, "")))[0] ?? null;
  if (!sheetName) return null;

  const shared: string[] = [];
  const sharedFile = files.get("xl/sharedStrings.xml");
  if (sharedFile) {
    for (const match of decoder.decode(sharedFile).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
      shared.push(runsText(match[1]));
    }
  }

  const rows: string[][] = [];
  const sheet = decoder.decode(files.get(sheetName));
  for (const rowMatch of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    if (rows.length >= MAX_ROWS) break;
    const row: string[] = [];
    let next = 0;
    for (const cell of rowMatch[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attributes = cell[1];
      const reference = /\br="([A-Z]+)\d+"/.exec(attributes);
      const column = reference ? columnIndex(reference[1]) : next;
      next = column + 1;
      if (column < 0 || column >= MAX_COLUMNS) continue;
      const body = cell[2] ?? "";
      const type = /\bt="([^"]+)"/.exec(attributes)?.[1] ?? "n";
      const raw = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "";
      let value: string;
      if (type === "s") value = shared[Number(raw)] ?? "";
      else if (type === "inlineStr") value = runsText(body);
      else value = decodeXml(raw);
      while (row.length < column) row.push("");
      row[column] = value.trim();
    }
    rows.push(row);
  }

  const core = files.get("docProps/core.xml");
  const created = core ? /<dcterms:created\b[^>]*>([^<]+)</.exec(decoder.decode(core))?.[1] ?? null : null;
  const createdAt = created && !Number.isNaN(Date.parse(created)) ? new Date(created).toISOString() : null;

  return { rows, createdAt };
}
