export interface Rows {
  /** PNG rows: a filter byte followed by RGB pixels. */
  bytes: Uint8Array<ArrayBuffer>;
  deflated: Blob;
}

const NONE = 0;
const UP = 2;

export function packRows({ data, width }: ImageData, from: number, to: number, filter: typeof NONE | typeof UP) {
  const bytes = new Uint8Array((to - from) * (1 + width * 3));
  const above = width * 4;
  let target = 0;
  for (let row = from; row < to; row++) {
    // the first row has nothing above that the decoder knows
    const up = filter === UP && row > from;
    bytes[target++] = up ? UP : NONE;
    for (let source = row * above, end = source + above; source < end; source += 4) {
      bytes[target++] = data[source]! - (up ? data[source - above]! : 0);
      bytes[target++] = data[source + 1]! - (up ? data[source + 1 - above]! : 0);
      bytes[target++] = data[source + 2]! - (up ? data[source + 2 - above]! : 0);
    }
  }
  return bytes;
}

// under this weight there are no photos, so nothing else would make it lighter
const LIGHT_BYTES_PER_PIXEL = 0.15;

export const isLight = (size: number, pixels: number) => size < pixels * LIGHT_BYTES_PER_PIXEL;

async function deflateRows(image: ImageData, from: number, to: number, filter: typeof NONE | typeof UP): Promise<Rows> {
  const bytes = packRows(image, from, to, filter);
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"));
  return { bytes, deflated: await new Response(stream).blob() };
}

/** Text compresses best unfiltered and photos filtered: keeps the lighter one. */
export async function lightestRows(image: ImageData, from: number, to: number): Promise<Rows> {
  const plain = await deflateRows(image, from, to, NONE);
  if (isLight(plain.deflated.size, image.width * (to - from))) return plain;
  const filtered = await deflateRows(image, from, to, UP);
  return filtered.deflated.size < plain.deflated.size ? filtered : plain;
}

/** Turns bitmaps into pixels, reusing one canvas. */
export function pixelReader() {
  let canvas: OffscreenCanvas | undefined;
  return (image: ImageBitmap) => {
    canvas ??= new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
    if (!context) throw new Error("Canvas unavailable");
    context.drawImage(image, 0, 0);
    return { canvas, pixels: context.getImageData(0, 0, image.width, image.height) };
  };
}
