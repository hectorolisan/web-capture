import { expect, it, vi } from "vitest";
import { startExporter } from "./client";
import type { Reply, Request } from "./export";

const terminate = vi.fn();
let reply: Reply;
let requests: Request[] = [];

vi.stubGlobal(
  "Worker",
  class extends EventTarget {
    terminate = terminate;
    postMessage(request: Request) {
      requests.push(request);
      this.dispatchEvent(new MessageEvent("message", { data: reply }));
    }
  },
);

it("sends each screen with the format and returns the files", async () => {
  const file = new Blob(["x"]);
  const screen = { png: new Blob(), top: 0, lastTop: 0 };
  const exporter = startExporter("pdf");
  reply = { files: [] };
  await exporter.add(screen);
  reply = { files: [file] };
  expect(await exporter.finish("Hola")).toEqual([file]);
  expect(requests).toEqual([{ format: "pdf", screen }, { title: "Hola" }]);
  exporter.stop();
  expect(terminate).toHaveBeenCalledOnce();
});

it("fails when the worker reports an error", async () => {
  reply = { error: "full" };
  await expect(startExporter("png").finish("")).rejects.toThrow("full");
});
