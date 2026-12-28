import { inflateSync } from "node:zlib";
import { expect, it } from "vitest";
import { lightestRows, packRows } from "./rows";

const image = (width: number, height: number, color: (x: number, y: number, channel: number) => number) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < data.length; index++) {
    const pixel = index >> 2;
    data[index] = index % 4 === 3 ? 255 : color(pixel % width, Math.floor(pixel / width), index % 4);
  }
  return { data, width, height } as ImageData;
};

it("packs RGB rows without alpha, only the asked ones", () => {
  const source = image(2, 3, (x, y, channel) => y * 100 + x * 10 + channel);
  expect([...packRows(source, 1, 2, 0)]).toEqual([0, 100, 101, 102, 110, 111, 112]);
});

it("filters every row but the first against the one above", () => {
  const source = image(1, 3, (_, y, channel) => [10, 5, 7][y]! + channel);
  expect([...packRows(source, 0, 3, 2)]).toEqual([0, 10, 11, 12, 2, 251, 251, 251, 2, 2, 2, 2]);
});

it("keeps the filter that weighs less", async () => {
  const flat = await lightestRows(
    image(64, 64, () => 255),
    0,
    64,
  );
  expect(flat.bytes[1 + 64 * 3]).toBe(0);

  // noise that repeats with a small change per row only compresses when filtered
  const noise = Array.from({ length: 256 * 3 }, (_, index) => (index * 7919 + index * index * 31) % 251);
  const photo = await lightestRows(
    image(256, 64, (x, y, channel) => (noise[x * 3 + channel]! + y * 3) % 256),
    0,
    64,
  );
  expect(photo.bytes[1 + 256 * 3]).toBe(2);
  expect(inflateSync(await photo.deflated.bytes()).equals(photo.bytes)).toBe(true);
});
