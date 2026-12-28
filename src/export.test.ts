import { expect, it } from "vitest";
import { splitHeight } from "./canvas";
import { fileName, isFormat } from "./export";

it("splits only the pages that do not fit in one file and loses no pixel", () => {
  expect(splitHeight(2_000, 16_383, 16_383)).toEqual([16_383]);
  expect(splitHeight(2_000, 40_000, 16_383)).toEqual([16_383, 16_383, 7_234]);
  const wide = splitHeight(8_000, 100_000, 65_535);
  expect(Math.max(...wide) * 8_000).toBeLessThanOrEqual(2 ** 28);
  expect(wide.reduce((sum, height) => sum + height)).toBe(100_000);
});

it("builds safe file names from the page title", () => {
  expect(fileName("Inicio | Mi web: ofertas/2026", "pdf", 0, 1)).toBe("Inicio Mi web ofertas 2026.pdf");
  expect(fileName("../../..\\evil\u202Egnp.exe", "png", 0, 1)).toBe("evil gnp.exe.png");
  expect(fileName("Con", "pdf", 0, 1)).toBe("_Con.pdf");
  expect(fileName("Contacto", "pdf", 0, 1)).toBe("Contacto.pdf");
  expect(fileName(" ... ", "jpg", 0, 1)).toBe("captura.jpg");
  expect(fileName("a".repeat(300), "webp", 1, 3)).toBe(`${"a".repeat(100)}-2.webp`);
});

it("accepts only known formats", () => {
  expect(["pdf", "png", "jpg", "webp"].every(isFormat)).toBe(true);
  expect([null, "gif", "toString", "constructor"].some(isFormat)).toBe(false);
});
