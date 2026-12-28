import { type Request, createExporter } from "./export";

let exporter: ReturnType<typeof createExporter> | undefined;

async function handle(request: Request) {
  if ("title" in request) return exporter?.finish(request.title) ?? [];
  exporter ??= createExporter(request.format);
  const { png, top, lastTop } = request.screen;
  const image = await createImageBitmap(png);
  await exporter.add({ image, top, pageHeight: lastTop + image.height });
  image.close();
  return [];
}

addEventListener("message", async ({ data }: MessageEvent<Request>) => {
  try {
    postMessage({ files: await handle(data) });
  } catch (error) {
    postMessage({ error: String(error) });
  }
});
