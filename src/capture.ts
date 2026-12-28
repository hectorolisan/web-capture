import { preparePage, restorePage, showScreen } from "./page";

export interface Screen {
  png: Blob;
  /** Distance from the top of the page, in image pixels. */
  top: number;
  /** Where the last screen of the page starts. */
  lastTop: number;
}

const MIN_SCALE = 2;

async function send<T>(tabId: number, method: string, params?: object) {
  return (await chrome.debugger.sendCommand({ tabId }, method, params as Record<string, unknown>)) as T;
}

/** Opens an isolated world, where the page's own scripts cannot interfere, and returns a way to run functions there. */
async function openWorld(tabId: number) {
  const { frameTree } = await send<{ frameTree: { frame: { id: string } } }>(tabId, "Page.getFrameTree");
  const { executionContextId } = await send<{ executionContextId: number }>(tabId, "Page.createIsolatedWorld", {
    frameId: frameTree.frame.id,
    worldName: "web-capture",
  });
  return async function run<A extends number[], T>(fn: (...args: A) => T, ...args: A): Promise<Awaited<T>> {
    const { result, exceptionDetails } = await send<{
      result: { value: Awaited<T> };
      exceptionDetails?: { text: string };
    }>(tabId, "Runtime.evaluate", {
      expression: `(${fn})(${args.join()})`,
      contextId: executionContextId,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.text);
    return result.value;
  };
}

/** Leaves the tab as it was. Safe to call twice. */
export async function release(tabId: number) {
  try {
    await (
      await openWorld(tabId)
    )(restorePage);
  } catch {
    // already detached or the page is gone
  }
  try {
    await chrome.debugger.detach({ tabId });
  } catch {}
}

/** Captures the page screen by screen and hands each one over while the next is being taken. */
export async function capturePage(
  tab: chrome.tabs.Tab & { id: number },
  onScreen: (screen: Screen) => Promise<void>,
  onProgress: (done: number, total: number) => void,
): Promise<string> {
  await chrome.debugger.attach({ tabId: tab.id }, "1.3");
  const run = await openWorld(tab.id);
  const zoom = await chrome.tabs.getZoom(tab.id);
  const density = Math.max(MIN_SCALE, (await run(() => devicePixelRatio)) / zoom);
  const metrics = { width: tab.width ?? 0, height: tab.height ?? 0, deviceScaleFactor: density, mobile: false };
  await send(tab.id, "Emulation.setScrollbarsHidden", { hidden: true });
  // the size from before the debugging bar took its space
  await send(tab.id, "Emulation.setDeviceMetricsOverride", metrics);
  const overflow = await run(() => {
    const root = document.scrollingElement ?? document.documentElement;
    return root.scrollWidth > root.clientWidth ? root.scrollWidth : 0;
  });
  if (overflow) {
    // scrolls sideways: widen it so nothing is cut
    await send(tab.id, "Emulation.setDeviceMetricsOverride", { ...metrics, width: Math.ceil(overflow * zoom) });
  }

  const { title, screens, lastTop } = await run(preparePage);
  let handover = Promise.resolve();
  for (let index = 0; index < screens; index++) {
    onProgress(index, screens);
    const top = await run(showScreen, index);
    // captureBeyondViewport would take fewer calls, but it hangs the tab on long complex pages
    const { data } = await send<{ data: string }>(tab.id, "Page.captureScreenshot", {
      format: "png",
      optimizeForSpeed: true,
    });
    await handover;
    handover = onScreen({ png: new Blob([Uint8Array.fromBase64(data)], { type: "image/png" }), top, lastTop });
    // reported by the await above or below, not as an unhandled rejection
    handover.catch(() => {});
  }
  await handover;
  return title;
}
