import { crc32, inflateSync } from "node:zlib";
import { expect, it, vi } from "vitest";
import { pngExporter } from "./png";

const WIDTH = 2;

// a bitmap here is the list of values of its rows
vi.stubGlobal(
  "OffscreenCanvas",
  class {
    rows: number[] = [];
    getContext = () => ({
      drawImage: (image: { rows: number[] }) => (this.rows = image.rows),
      getImageData: () => ({
        width: WIDTH,
        height: this.rows.length,
        data: Uint8ClampedArray.from(this.rows.flatMap((row) => Array<number>(WIDTH * 4).fill(row))),
      }),
    });
  },
);
const bitmap = (...rows: number[]) => ({ rows, width: WIDTH, height: rows.length }) as unknown as ImageBitmap;

it("joins overlapping screens into one valid PNG, the later one on top", async () => {
  const exporter = pngExporter();
  await exporter.add({ image: bitmap(1, 2, 3), top: 0, pageHeight: 6 });
  await exporter.add({ image: bitmap(3, 4, 5), top: 2, pageHeight: 6 });
  await exporter.add({ image: bitmap(40, 50, 6), top: 3, pageHeight: 6 });
  const [file] = await exporter.finish("");
  const bytes = Buffer.from(await file!.arrayBuffer());

  const chunks: Record<string, Buffer> = {};
  for (let offset = 8; offset < bytes.length;) {
    const end = offset + 8 + bytes.readUInt32BE(offset);
    expect(bytes.readUInt32BE(end)).toBe(crc32(bytes.subarray(offset + 4, end)));
    chunks[bytes.toString("latin1", offset + 4, offset + 8)] = bytes.subarray(offset + 8, end);
    offset = end + 4;
  }
  expect(Object.keys(chunks)).toEqual(["IHDR", "IDAT", "IEND"]);
  expect([chunks.IHDR!.readUInt32BE(0), chunks.IHDR!.readUInt32BE(4)]).toEqual([WIDTH, 6]);

  const rows = inflateSync(chunks.IDAT!);
  const length = 1 + WIDTH * 3;
  const values: number[] = [];
  for (let row = 0; row < 6; row++) {
    const above = rows[row * length] === 2 ? values[row - 1]! : 0;
    values.push((rows[row * length + 1]! + above) % 256);
  }
  expect(values).toEqual([1, 2, 3, 40, 50, 6]);
});
