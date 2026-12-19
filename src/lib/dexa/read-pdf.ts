/**
 * Open a DEXA report PDF: the words with their positions, and the body pictures the scanner drew.
 * Server only. A scanned report with no selectable text returns pages with no rows.
 */
import { deflateSync } from "node:zlib";
import { getDocumentProxy, getResolvedPDFJS } from "unpdf";
import { groupRows, type LayoutPage } from "@/lib/dexa/layout";
import { dexaPageKind, type DexaPageKind } from "@/lib/dexa/parse-report";

export interface DexaScanImage {
  caption: "Tissue" | "Composition" | "Bone";
  png: Uint8Array;
}

interface RawImage {
  key: string;
  x: number;
  width: number;
  height: number;
  channels: 1 | 3 | 4;
  data: Uint8Array | Uint8ClampedArray;
}

const MAX_PAGES = 12;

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

/** A body picture is a tall panel. Logos, scales and charts are not. */
function isBodyPicture(image: { width: number; height: number }): boolean {
  return image.height >= 200 && image.width >= 60 && image.height / image.width >= 1.8;
}

/** True when the picture is coloured rather than a grey X-ray. */
function isColoured(image: RawImage): boolean {
  const pixels = image.width * image.height;
  if (image.channels === 1) return false;
  const step = Math.max(1, Math.floor(pixels / 4000));
  let spread = 0;
  let count = 0;
  for (let pixel = 0; pixel < pixels; pixel += step) {
    const at = pixel * image.channels;
    const r = image.data[at];
    const g = image.data[at + 1];
    const b = image.data[at + 2];
    spread += Math.max(r, g, b) - Math.min(r, g, b);
    count += 1;
  }
  return count > 0 && spread / count > 18;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
  return chunk;
}

/** Encode raw 8-bit pixels as a PNG. */
export function encodePng(image: {
  width: number;
  height: number;
  channels: 1 | 3 | 4;
  data: Uint8Array | Uint8ClampedArray;
}): Uint8Array {
  const { width, height, channels, data } = image;
  const stride = width * channels;
  const raw = new Uint8Array((stride + 1) * height);
  for (let row = 0; row < height; row++) {
    raw.set(data.subarray(row * stride, (row + 1) * stride), row * (stride + 1) + 1);
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 8;
  header[9] = channels === 1 ? 0 : channels === 3 ? 2 : 6;
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", new Uint8Array(deflateSync(raw))),
    pngChunk("IEND", new Uint8Array(0)),
  ];
  const png = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    png.set(part, offset);
    offset += part.length;
  }
  return png;
}

/** Caption the body pictures on one page. On a bone page the leftmost grey picture is the skeleton. */
function captionImages(kind: DexaPageKind, images: RawImage[]): Array<{ caption: DexaScanImage["caption"]; image: RawImage }> {
  if (kind !== "composition" && kind !== "bone") return [];
  const ordered = [...images].sort((a, b) => a.x - b.x);
  let boneNamed = false;
  return ordered.map((image) => {
    if (isColoured(image)) return { caption: "Composition" as const, image };
    if (kind === "bone" && !boneNamed) {
      boneNamed = true;
      return { caption: "Bone" as const, image };
    }
    return { caption: "Tissue" as const, image };
  });
}

export async function readDexaPdf(bytes: Uint8Array): Promise<{
  pages: LayoutPage[];
  images: DexaScanImage[];
}> {
  const pdf = await getDocumentProxy(bytes.slice());
  const { OPS } = await getResolvedPDFJS();
  const pages: LayoutPage[] = [];
  const captioned: Array<{ caption: DexaScanImage["caption"]; image: RawImage }> = [];

  try {
    const pageCount = Math.min(pdf.numPages, MAX_PAGES);
    for (let number = 1; number <= pageCount; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      const words: Array<{ x: number; y: number; text: string }> = [];
      for (const item of content.items) {
        if (!("str" in item) || !item.str) continue;
        words.push({ x: item.transform[4], y: item.transform[5], text: item.str });
      }
      const layout: LayoutPage = { rows: groupRows(words) };
      pages.push(layout);

      const kind = dexaPageKind(layout);
      if (kind !== "composition" && kind !== "bone") continue;
      try {
        captioned.push(...captionImages(kind, await bodyPictures(page, OPS)));
      } catch {
        // The numbers still import when a picture cannot be read.
      }
    }
  } finally {
    const closing = pdf as unknown as { destroy?: () => Promise<void>; cleanup?: () => Promise<void> };
    await (closing.destroy?.() ?? closing.cleanup?.() ?? Promise.resolve()).catch(() => undefined);
  }

  const images: DexaScanImage[] = [];
  for (const entry of captioned) {
    if (images.some((image) => image.caption === entry.caption)) continue;
    images.push({ caption: entry.caption, png: encodePng(entry.image) });
  }
  return { pages, images };
}

type PdfPage = Awaited<ReturnType<Awaited<ReturnType<typeof getDocumentProxy>>["getPage"]>>;

async function bodyPictures(page: PdfPage, OPS: Record<string, number>): Promise<RawImage[]> {
  const operators = await page.getOperatorList();
  const found: RawImage[] = [];
  const seen = new Set<string>();
  const stack: Matrix[] = [];
  let matrix: Matrix = [1, 0, 0, 1, 0, 0];

  for (let i = 0; i < operators.fnArray.length; i++) {
    const fn = operators.fnArray[i];
    const args = operators.argsArray[i] as unknown[];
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
    } else if (fn === OPS.paintImageXObject) {
      const key = String(args[0]);
      if (seen.has(key)) continue;
      const image = await new Promise<{
        width?: number;
        height?: number;
        data?: Uint8Array | Uint8ClampedArray;
      } | null>((resolve) => {
        (key.startsWith("g_") ? page.commonObjs : page.objs).get(key, resolve);
      });
      if (!image?.data || !image.width || !image.height) continue;
      const channels = image.data.length / (image.width * image.height);
      if (channels !== 1 && channels !== 3 && channels !== 4) continue;
      if (!isBodyPicture({ width: image.width, height: image.height })) continue;
      seen.add(key);
      found.push({
        key,
        x: matrix[4],
        width: image.width,
        height: image.height,
        channels,
        data: image.data,
      });
    }
  }
  return found;
}
