/**
 * Open a VALD report PDF: the words and the drawn shapes, each with its position on the page.
 * Server only. A scanned report with no selectable text returns pages with no words.
 */
import { getDocumentProxy, getResolvedPDFJS } from "unpdf";
import type { ValdPage, ValdShape, ValdWord } from "@/lib/vald/parse-report";

const MAX_PAGES = 12;
const MAX_SHAPES = 6000;
const MAX_WORDS = 4000;

type Matrix = [number, number, number, number, number, number];

function multiply(m1: Matrix, m2: Matrix): Matrix {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

/** A colour as #rrggbb, from either form the PDF reader gives: a hex string or three numbers. */
function colourOf(args: unknown): string {
  const list = Array.isArray(args) ? args : [];
  if (typeof list[0] === "string" && /^#[0-9a-f]{6}$/i.test(list[0])) return list[0].toLowerCase();
  if (list.length >= 3 && list.slice(0, 3).every((entry) => typeof entry === "number")) {
    const hex = (list.slice(0, 3) as number[])
      .map((entry) => Math.max(0, Math.min(255, Math.round(entry <= 1 ? entry * 255 : entry))))
      .map((entry) => entry.toString(16).padStart(2, "0"))
      .join("");
    return `#${hex}`;
  }
  return "#000000";
}

type PdfPage = Awaited<ReturnType<Awaited<ReturnType<typeof getDocumentProxy>>["getPage"]>>;

async function pageShapes(page: PdfPage, OPS: Record<string, number>): Promise<ValdShape[]> {
  const operators = await page.getOperatorList();
  const shapes: ValdShape[] = [];
  const stack: Matrix[] = [];
  let matrix: Matrix = [1, 0, 0, 1, 0, 0];
  let fill = "#000000";
  let stroke = "#000000";
  const fills = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const strokes = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);

  for (let i = 0; i < operators.fnArray.length && shapes.length < MAX_SHAPES; i++) {
    const fn = operators.fnArray[i];
    const args = operators.argsArray[i] as unknown[] | null;
    if (fn === OPS.save) {
      stack.push(matrix);
    } else if (fn === OPS.restore) {
      matrix = stack.pop() ?? matrix;
    } else if (fn === OPS.transform) {
      matrix = multiply(matrix, args as unknown as Matrix);
    } else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(matrix);
      const inner = args?.[0];
      if (Array.isArray(inner) && inner.length === 6) matrix = multiply(matrix, inner as Matrix);
    } else if (fn === OPS.paintFormXObjectEnd) {
      matrix = stack.pop() ?? matrix;
    } else if (fn === OPS.setFillRGBColor) {
      fill = colourOf(args);
    } else if (fn === OPS.setStrokeRGBColor) {
      stroke = colourOf(args);
    } else if (fn === OPS.constructPath) {
      // The reader gives each path with how it is painted and the box around it.
      const paint = args?.[0];
      const bounds = args?.[2] as ArrayLike<number> | null | undefined;
      if (typeof paint !== "number" || !bounds || bounds.length !== 4) continue;
      const corners = [
        [bounds[0], bounds[1]],
        [bounds[2], bounds[1]],
        [bounds[0], bounds[3]],
        [bounds[2], bounds[3]],
      ].map(([x, y]) => [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]]);
      const xs = corners.map((corner) => corner[0]);
      const ys = corners.map((corner) => corner[1]);
      if ([...xs, ...ys].some((value) => !Number.isFinite(value))) continue;
      const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
      if (fills.has(paint)) shapes.push({ ...box, paint: "fill", colour: fill });
      if (strokes.has(paint)) shapes.push({ ...box, paint: "stroke", colour: stroke });
    }
  }
  return shapes;
}

export async function readValdPdf(bytes: Uint8Array): Promise<ValdPage[]> {
  const pdf = await getDocumentProxy(bytes.slice());
  const { OPS } = await getResolvedPDFJS();
  const pages: ValdPage[] = [];
  try {
    const pageCount = Math.min(pdf.numPages, MAX_PAGES);
    for (let number = 1; number <= pageCount; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      const words: ValdWord[] = [];
      for (const item of content.items) {
        if (words.length >= MAX_WORDS) break;
        if (!("str" in item) || !item.str.trim()) continue;
        const height = item.height || Math.abs(item.transform[3]);
        words.push({
          x: item.transform[4],
          y: item.transform[5],
          height,
          text: item.str.replace(/\s+/g, " ").trim(),
        });
      }
      let shapes: ValdShape[] = [];
      try {
        shapes = await pageShapes(page, OPS as unknown as Record<string, number>);
      } catch {
        // With no shapes the page has no tiles, and the report is refused as unreadable.
      }
      pages.push({ words, shapes });
    }
  } finally {
    const closing = pdf as unknown as { destroy?: () => Promise<void>; cleanup?: () => Promise<void> };
    await (closing.destroy?.() ?? closing.cleanup?.() ?? Promise.resolve()).catch(() => undefined);
  }
  return pages;
}
