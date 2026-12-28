import { beforeEach, expect, it, vi } from "vitest";
import { capturePage, release } from "./capture";

const tab = { id: 7, width: 1_000, height: 800 } as chrome.tabs.Tab & { id: number };
let overflow = 0;

const sendCommand = vi.fn(async (_: unknown, method: string, params?: { expression?: string }) => {
  if (method === "Page.getFrameTree") return { frameTree: { frame: { id: "frame" } } };
  if (method === "Page.createIsolatedWorld") return { executionContextId: 5 };
  if (method === "Page.captureScreenshot") return { data: btoa("png") };
  if (method !== "Runtime.evaluate") return {};
  const { expression = "" } = params ?? {};
  if (expression.includes("scrollWidth") && !expression.includes("lazy")) return { result: { value: overflow } };
  if (expression.includes("lazy")) return { result: { value: { title: "Hola", screens: 3, lastTop: 300 } } };
  const index = /\((\d+)\)$/.exec(expression)?.[1];
  return { result: { value: index ? Number(index) * 150 : 1 } };
});
const attach = vi.fn(async () => {});
const detach = vi.fn(async () => {});

beforeEach(() => {
  overflow = 0;
  vi.clearAllMocks();
  vi.stubGlobal("chrome", { debugger: { attach, detach, sendCommand }, tabs: { getZoom: async () => 1 } });
});

const commands = (method: string) => sendCommand.mock.calls.filter((call) => call[1] === method).map((call) => call[2]);

it("hands every screen over in order and at least at 2x", async () => {
  const tops: number[] = [];
  const progress = vi.fn();
  const title = await capturePage(tab, async ({ top, lastTop }) => void tops.push(top, lastTop), progress);
  expect(title).toBe("Hola");
  expect(tops).toEqual([0, 300, 150, 300, 300, 300]);
  expect(progress.mock.calls).toEqual([
    [0, 3],
    [1, 3],
    [2, 3],
  ]);
  expect(commands("Emulation.setDeviceMetricsOverride")).toEqual([
    { width: 1_000, height: 800, deviceScaleFactor: 2, mobile: false },
  ]);
});

it("runs only in the isolated world", async () => {
  await capturePage(tab, async () => {}, vi.fn());
  for (const params of commands("Runtime.evaluate")) expect(params).toMatchObject({ contextId: 5 });
});

it("widens the page when it scrolls sideways", async () => {
  overflow = 1_900;
  await capturePage(tab, async () => {}, vi.fn());
  expect(commands("Emulation.setDeviceMetricsOverride").at(-1)).toMatchObject({ width: 1_900 });
});

it("stops when a screen cannot be processed", async () => {
  await expect(capturePage(tab, () => Promise.reject(new Error("full")), vi.fn())).rejects.toThrow("full");
});

it("restores the page and detaches, even if the page is gone", async () => {
  await release(7);
  expect(commands("Runtime.evaluate")).toHaveLength(1);
  expect(detach).toHaveBeenCalledWith({ tabId: 7 });

  sendCommand.mockRejectedValueOnce(new Error("Debugger is not attached"));
  detach.mockRejectedValueOnce(new Error("Debugger is not attached"));
  await expect(release(7)).resolves.toBeUndefined();
});
