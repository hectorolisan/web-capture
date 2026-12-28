import type { EncodeRequest } from "./encoder";
import type { Exporter } from "./export";

const CANVAS_AREA = 2 ** 28;

/** Height of each file when the page is taller than one file can be. */
export function splitHeight(width: number, height: number, maxHeight: number) {
  const limit = Math.min(maxHeight, Math.floor(CANVAS_AREA / width));
  return Array.from({ length: Math.ceil(height / limit) }, (_, index) => Math.min(limit, height - index * limit));
}

/** Draws the page on as few canvases as possible and keeps the lightest of the given qualities. */
export function canvasExporter(type: string, maxHeight: number, qualities: number[]): Exporter {
  let parts: { canvas: OffscreenCanvas; top: number }[] = [];
  let started = false;
  const files: Promise<Blob>[] = [];

  const encodeAs = (image: ImageBitmap, quality: number) =>
    new Promise<Blob>((resolve, reject) => {
      const worker = new Worker(new URL("./encoder.ts", import.meta.url), { type: "module" });
      worker.addEventListener("message", ({ data }: MessageEvent<Blob>) => resolve(data));
      worker.addEventListener("error", () => reject(new Error("Encoding failed")));
      worker.postMessage({ image, type, quality } satisfies EncodeRequest, [image]);
    });

  async function encode(canvas: OffscreenCanvas) {
    const images = await Promise.all(qualities.map(() => createImageBitmap(canvas)));
    canvas.width = canvas.height = 0; // frees the memory now, not when it is collected
    const blobs = await Promise.all(images.map((image, index) => encodeAs(image, qualities[index]!)));
    return blobs.reduce((lightest, blob) => (blob.size < lightest.size ? blob : lightest));
  }

  return {
    async add({ image, top, pageHeight }) {
      if (!started) {
        started = true;
        let start = 0;
        parts = splitHeight(image.width, pageHeight, maxHeight).map((height) => {
          const part = { canvas: new OffscreenCanvas(image.width, height), top: start };
          start += height;
          return part;
        });
      }
      for (const { canvas, top: start } of parts) {
        if (start >= top + image.height) break;
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) throw new Error("Canvas unavailable");
        context.drawImage(image, 0, top - start);
      }
      // encode the parts no other screen can reach while the capture goes on
      while (parts[0] && parts[0].top + parts[0].canvas.height <= top) {
        const file = encode(parts.shift()!.canvas);
        file.catch(() => {});
        files.push(file);
      }
    },
    finish: () => Promise.all([...files, ...parts.map(({ canvas }) => encode(canvas))]),
  };
}
