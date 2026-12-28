export interface EncodeRequest {
  image: ImageBitmap;
  type: string;
  quality: number;
}

// encoding blocks its thread: each file gets its own worker, which ends with it
addEventListener("message", async ({ data: { image, type, quality } }: MessageEvent<EncodeRequest>) => {
  const canvas = new OffscreenCanvas(image.width, image.height);
  canvas.getContext("bitmaprenderer")?.transferFromImageBitmap(image);
  postMessage(await canvas.convertToBlob({ type, quality }));
  close();
});
