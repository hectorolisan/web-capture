// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import html from "../index.html?raw";
import { capturePage, release } from "./capture";
import { startExporter } from "./client";
import { initPopup } from "./popup";

vi.mock("./capture", () => ({ capturePage: vi.fn(), release: vi.fn(async () => {}) }));
vi.mock("./client", () => ({ startExporter: vi.fn() }));

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const option = (format: string) => document.querySelector<HTMLInputElement>(`[value=${format}]`)!;
const disconnect = vi.fn();
const stop = vi.fn();
let files: Blob[];
let downloads: string[];

function start() {
  document.documentElement.innerHTML = html;
  initPopup();
}

async function capture() {
  $("capture").click();
  await vi.waitFor(() => expect($<HTMLButtonElement>("capture").disabled).toBe(false));
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  files = [new Blob()];
  downloads = [];
  vi.mocked(capturePage).mockResolvedValue("Mi web");
  vi.mocked(startExporter).mockReturnValue({ add: async () => {}, finish: async () => files, stop });
  vi.stubGlobal("chrome", {
    tabs: { query: async () => [{ id: 7 }] },
    runtime: { connect: vi.fn(() => ({ disconnect })) },
  });
  URL.createObjectURL = () => "blob:x";
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
  start();
});

it("captures in PDF by default and downloads the file", async () => {
  await capture();
  expect(startExporter).toHaveBeenCalledWith("pdf");
  expect(downloads).toEqual(["Mi web.pdf"]);
  expect($("status").textContent).toBe("Descargado");
  expect(release).toHaveBeenCalledWith(7);
  expect(disconnect).toHaveBeenCalledOnce();
  expect(stop).toHaveBeenCalledOnce();
});

it("remembers the format and ignores tampered storage", () => {
  option("webp").click();
  start();
  expect(option("webp").checked).toBe(true);
  localStorage.setItem("format", "x],body");
  start();
  expect(option("pdf").checked).toBe(true);
});

it("numbers the files when the page needs several", async () => {
  files = [new Blob(), new Blob()];
  option("webp").click();
  await capture();
  expect(downloads).toEqual(["Mi web-1.webp", "Mi web-2.webp"]);
  expect($("status").textContent).toBe("Descargado en 2 archivos");
});

it.each([
  ["Cannot access a chrome:// URL", "no permite capturar"],
  ["The extensions gallery cannot be scripted.", "no permite capturar"],
  ["Detached while handling command.", "Captura cancelada"],
  ["boom", "No se pudo capturar"],
])("explains the failure: %s", async (message, text) => {
  vi.mocked(capturePage).mockRejectedValueOnce(new Error(message));
  await capture();
  expect($("status").textContent).toContain(text);
  expect(release).toHaveBeenCalledWith(7);
  expect(downloads).toEqual([]);
});
