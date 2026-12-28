import type { Screen } from "./capture";
import type { Format, Reply, Request } from "./export";

/** Runs an exporter in a worker, so compressing never slows the capture down. One call at a time. */
export function startExporter(format: Format) {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  const call = (request: Request) =>
    new Promise<Blob[]>((resolve, reject) => {
      worker.addEventListener(
        "message",
        ({ data }: MessageEvent<Reply>) => ("files" in data ? resolve(data.files) : reject(new Error(data.error))),
        { once: true },
      );
      worker.addEventListener("error", () => reject(new Error("Worker failed")), { once: true });
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker has no origin
      worker.postMessage(request);
    });
  return {
    async add(screen: Screen) {
      await call({ format, screen });
    },
    finish: (title: string) => call({ title }),
    stop: () => worker.terminate(),
  };
}
