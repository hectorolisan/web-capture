import { expect, it } from "vitest";
import { buildPdf } from "./pdf";

const image = (top: number, width: number, height: number) => ({
  top,
  width,
  height,
  filter: "/DCTDecode",
  data: new Blob([new Uint8Array([0xff, 0xd8, 0x0a, 0xff])]),
});
const read = async (pdf: Blob) => Buffer.from(await pdf.arrayBuffer()).toString("latin1");

it("makes one page as tall as the content and places the screens from the top", async () => {
  const text = await read(buildPdf([image(0, 800, 400), image(300, 800, 400)], ""));
  expect(text).toContain("/Count 1");
  expect(text).toContain("/MediaBox [0 0 300.000 262.500]");
  expect(text).toContain("q 300.000 0 0 150.000 0 112.500 cm /I0 Do Q\nq 300.000 0 0 150.000 0 0.000 cm /I1 Do Q");
});

it("scales pages over the PDF limit down without touching the pixels", async () => {
  const text = await read(buildPdf([image(0, 2_000, 144_000)], ""));
  expect(text).toContain("/MediaBox [0 0 200.000 14400.000]");
  expect(text).toContain("/Width 2000 /Height 144000");
});

it("points the cross-reference table at every object", async () => {
  const text = await read(buildPdf([image(0, 10, 10), image(9, 10, 10)], "Ñ) /X"));
  const xref = Number(/startxref\n(\d+)/.exec(text)![1]);
  expect(text.slice(xref, xref + 4)).toBe("xref");
  const offsets = [...text.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map((match) => Number(match[1]));
  expect(offsets).toHaveLength(7);
  for (const [index, offset] of offsets.entries()) {
    expect(text.slice(offset).startsWith(`${index + 1} 0 obj`)).toBe(true);
  }
  expect(text).toContain("7 0 obj\n<< /Title <FEFF00d100290020002f0058> >>");
  expect(text).toContain("/Info 7 0 R");
});
