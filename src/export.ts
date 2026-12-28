import { canvasExporter } from "./canvas";
import type { Screen } from "./capture";
import { pdfExporter } from "./pdf";
import { pngExporter } from "./png";

export interface Drawing {
  image: ImageBitmap;
  top: number;
  pageHeight: number;
}

export interface Exporter {
  add: (drawing: Drawing) => Promise<void>;
  finish: (title: string) => Promise<Blob[]>;
}

/** Messages to and from the worker. */
export type Request = { format: Format; screen: Screen } | { title: string };
export type Reply = { files: Blob[] } | { error: string };

export const LOSSY_QUALITY = 0.85;

const EXPORTERS = {
  pdf: pdfExporter,
  png: pngExporter,
  jpg: () => canvasExporter("image/jpeg", 65_535, [LOSSY_QUALITY]),
  // 1 is lossless WebP, lighter than lossy except with photos
  webp: () => canvasExporter("image/webp", 16_383, [1, LOSSY_QUALITY]),
} satisfies Record<string, () => Exporter>;

export type Format = keyof typeof EXPORTERS;

export const isFormat = (value: unknown): value is Format =>
  typeof value === "string" && Object.hasOwn(EXPORTERS, value);

export const createExporter = (format: Format): Exporter => EXPORTERS[format]();

/** The title comes from the page: keep only what is safe in a file name. */
export function fileName(title: string, format: Format, index: number, total: number) {
  const name = title
    .replace(/[\\/:*?"<>|~\p{C}]+/gu, " ")
    .replace(/\s+/g, " ")
    .slice(0, 100)
    .replace(/^[. ]+|[. ]+$/g, "")
    .replace(/^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i, "_$1"); // names Windows keeps for itself
  return `${name || "captura"}${total > 1 ? `-${index + 1}` : ""}.${format}`;
}
