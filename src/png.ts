import type { Exporter } from "./export";
import { lightestRows, pixelReader } from "./rows";

const SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});

function chunk(type: string, data: Uint8Array) {
  const bytes = new Uint8Array(data.length + 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(data, 8);
  let crc = ~0;
  for (let index = 4; index < bytes.length - 4; index++) crc = CRC_TABLE[(crc ^ bytes[index]!) & 0xff]! ^ (crc >>> 8);
  view.setUint32(bytes.length - 4, ~crc >>> 0);
  return bytes;
}

/** Writes the PNG row by row: no canvas for the whole page, so no size limit and little memory. */
export function pngExporter(): Exporter {
  const read = pixelReader();
  const { readable, writable } = new CompressionStream("deflate");
  const compressed = new Response(readable).bytes();
  const writer = writable.getWriter();
  let pending: { pixels: ImageData; top: number } | undefined;
  let width = 0;
  let height = 0;

  // each screen is written up to where the next one starts
  async function flush(end: number) {
    if (!pending) return;
    const { bytes } = await lightestRows(pending.pixels, 0, end - pending.top);
    await writer.write(bytes);
  }

  return {
    async add({ image, top, pageHeight }) {
      await flush(top);
      pending = { pixels: read(image).pixels, top };
      width = image.width;
      height = pageHeight;
    },
    async finish() {
      await flush(height);
      await writer.close();
      const header = new Uint8Array(13);
      const view = new DataView(header.buffer);
      view.setUint32(0, width);
      view.setUint32(4, height);
      header.set([8, 2], 8); // 8 bits per channel, RGB
      const chunks = [chunk("IHDR", header), chunk("IDAT", await compressed), chunk("IEND", new Uint8Array())];
      return [new Blob([SIGNATURE, ...chunks], { type: "image/png" })];
    },
  };
}
