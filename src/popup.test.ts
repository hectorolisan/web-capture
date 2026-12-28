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
let states: { state: string; error?: string }[];
const openTab = vi.fn(async () => {});

function start() {
  document.documentElement.innerHTML = html;
  initPopup();
}

async function capture() {
  $("capture").click();
  await vi.waitFor(() => expect($<HTMLButtonElement>("capture").disabled).toBe(false), { timeout: 3_000 });
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  files = [new Blob()];
  downloads = [];
  states = [{ state: "in_progress" }, { state: "complete" }];
  vi.mocked(capturePage).mockResolvedValue("Mi web");
  vi.mocked(startExporter).mockReturnValue({ add: async () => {}, finish: async () => files, stop });
  vi.stubGlobal("chrome", {
    tabs: { query: async () => [{ id: 7 }], create: openTab },
    downloads: {
      download: async ({ filename }: { filename: string }) => downloads.push(filename),
      search: async () => [states.length > 1 ? states.shift() : states[0]],
    },
    runtime: { connect: vi.fn(() => ({ disconnect })) },
  });
  URL.createObjectURL = () => "blob:x";
  URL.revokeObjectURL = () => {};
  start();
});

it("captures in PDF by default, saves it and opens it in a new tab", async () => {
  await capture();
  expect(startExporter).toHaveBeenCalledWith("pdf");
  expect(downloads).toEqual(["Mi web.pdf"]);
  expect($("status").textContent).toBe("PDF guardado correctamente");
  expect(openTab).toHaveBeenCalledWith({ url: "blob:x" });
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

it.each([
  ["png", "PNG"],
  ["jpg", "JPG"],
  ["webp", "WebP"],
])("confirms that the %s was saved without opening it", async (format, name) => {
  option(format).click();
  await capture();
  expect($("status").textContent).toBe(`${name} guardado correctamente`);
  expect(openTab).not.toHaveBeenCalled();
});

it.each([
  ["USER_CANCELED", "Guardado cancelado"],
  ["FILE_NO_SPACE", "No se pudo guardar"],
])("never says it was saved when it was not: %s", async (error, text) => {
  states = [{ state: "interrupted", error }];
  await capture();
  expect($("status").textContent).toContain(text);
  expect(openTab).not.toHaveBeenCalled();
});

it("numbers the files when the page needs several", async () => {
  files = [new Blob(), new Blob()];
  option("webp").click();
  await capture();
  expect(downloads).toEqual(["Mi web-1.webp", "Mi web-2.webp"]);
  expect($("status").textContent).toBe("2 archivos WebP guardados correctamente");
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
