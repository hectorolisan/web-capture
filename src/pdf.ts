import { type Exporter, LOSSY_QUALITY } from "./export";
import { isLight, lightestRows, pixelReader } from "./rows";

// PDF readers reject pages over 14400 points per side
const MAX_POINTS = 14_400;
const POINTS_PER_PIXEL = 72 / 96 / 2;

export interface PdfImage {
  top: number;
  width: number;
  height: number;
  filter: string;
  data: Blob;
}

/** One continuous page. Each screen goes in lossless unless it is a photo that weighs less as JPEG. */
export function pdfExporter(): Exporter {
  const read = pixelReader();
  const images: PdfImage[] = [];
  return {
    async add({ image: { width, height }, image, top }) {
      const { canvas, pixels } = read(image);
      const { deflated } = await lightestRows(pixels, 0, height);
      const lossless = {
        filter: `/FlateDecode /DecodeParms << /Predictor 15 /Colors 3 /Columns ${width} >>`,
        data: deflated,
      };
      const jpeg = isLight(deflated.size, width * height)
        ? undefined
        : await canvas.convertToBlob({ type: "image/jpeg", quality: LOSSY_QUALITY });
      const lightest = jpeg && jpeg.size < deflated.size ? { filter: "/DCTDecode", data: jpeg } : lossless;
      images.push({ top, width, height, ...lightest });
    },
    finish: async (title) => [buildPdf(images, title)],
  };
}

/** Hexadecimal UTF-16, so nothing in the title can break out of the string. */
const pdfText = (text: string) =>
  `<FEFF${Array.from({ length: text.length }, (_, index) => text.charCodeAt(index).toString(16).padStart(4, "0")).join("")}>`;

export function buildPdf(images: PdfImage[], title: string): Blob {
  const width = Math.max(...images.map((image) => image.width));
  const height = Math.max(...images.map((image) => image.top + image.height));
  const scale = Math.min(POINTS_PER_PIXEL, MAX_POINTS / Math.max(width, height));
  const points = (pixels: number) => (pixels * scale).toFixed(3);

  const parts: BlobPart[] = [];
  const offsets: number[] = [];
  let length = 0;
  const write = (part: string | Blob) => {
    parts.push(part);
    length += typeof part === "string" ? part.length : part.size;
  };
  const object = (dictionary: string, stream?: string | Blob) => {
    offsets.push(length);
    write(`${offsets.length} 0 obj\n${dictionary}\n`);
    if (stream !== undefined) {
      write("stream\n");
      write(stream);
      write("\nendstream\n");
    }
    write("endobj\n");
  };

  // later screens are drawn over the overlap of the previous ones
  const content = images
    .map(
      (image, index) =>
        `q ${points(image.width)} 0 0 ${points(image.height)} 0 ${points(height - image.top - image.height)} cm /I${index} Do Q`,
    )
    .join("\n");
  const names = images.map((_, index) => `/I${index} ${index + 5} 0 R`).join(" ");

  write("%PDF-1.4\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${points(width)} ${points(height)}] /Contents 4 0 R /Resources << /XObject << ${names} >> >> >>`,
  );
  object(`<< /Length ${content.length} >>`, content);
  for (const image of images) {
    object(
      `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter ${image.filter} /Length ${image.data.size} >>`,
      image.data,
    );
  }
  object(`<< /Title ${pdfText(title)} >>`);

  const xref = length;
  const entries = offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  write(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${entries}`);
  write(
    `trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R /Info ${offsets.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
  );
  return new Blob(parts, { type: "application/pdf" });
}
