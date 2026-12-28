import { capturePage, release } from "./capture";
import { startExporter } from "./client";
import { fileName, isFormat } from "./export";

// storage may be blocked by the browser: only the remembered format is lost
function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

function element<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`Missing #${id}`);
  return found;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Resolves once the file is on disk and returns a URL to open it. */
async function save(file: Blob, filename: string) {
  const url = URL.createObjectURL(file);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  const id = await chrome.downloads.download({ url, filename });
  for (;;) {
    const [item] = await chrome.downloads.search({ id });
    if (item?.state === "complete") return url;
    if (item?.state !== "in_progress") throw new Error(item?.error ?? "Download lost");
    await wait(50);
  }
}

function explain(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (/cannot (access|attach|be scripted)/i.test(message)) return "El navegador no permite capturar esta página.";
  if (/detached|not attached/i.test(message)) return "Captura cancelada.";
  if (/cancel/i.test(message)) return "Guardado cancelado.";
  if (/^FILE_|download|filename/i.test(message)) return "No se pudo guardar el archivo. Inténtalo de nuevo.";
  return "No se pudo capturar la página. Inténtalo de nuevo.";
}

export function initPopup() {
  const button = element("capture", HTMLButtonElement);
  const formats = element("formats", HTMLFieldSetElement);
  const status = element("status", HTMLElement);
  const checked = () => formats.querySelector<HTMLInputElement>("input:checked");

  const stored = read("format");
  if (isFormat(stored)) formats.querySelector<HTMLInputElement>(`[value=${stored}]`)!.checked = true;
  formats.addEventListener("change", () => write("format", checked()?.value ?? ""));

  button.addEventListener("click", async () => {
    const format = checked()?.value;
    if (!isFormat(format)) return;
    button.disabled = formats.disabled = true;
    status.textContent = "Preparando la página…";
    let exporter;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id === undefined) throw new Error("No active tab");
      const { id } = tab;
      exporter = startExporter(format);
      const port = chrome.runtime.connect({ name: String(id) });
      let title;
      try {
        title = await capturePage({ ...tab, id }, exporter.add, (done, total) => {
          status.textContent = `Capturando… ${Math.round((done / total) * 100)} %`;
        });
      } finally {
        await release(id);
        port.disconnect();
      }
      status.textContent = "Generando el archivo…";
      const files = await exporter.finish(title);
      const urls: string[] = [];
      for (const [index, file] of files.entries()) {
        urls.push(await save(file, fileName(title, format, index, files.length)));
      }
      const name = checked()?.labels?.[0]?.textContent.trim();
      status.textContent =
        files.length > 1
          ? `${files.length} archivos ${name} guardados correctamente`
          : `${name} guardado correctamente`;
      if (format === "pdf") {
        // the new tab closes the popup: leave time to read the message
        await wait(1_000);
        // the file is safe already: failing to open it must not look like a failed capture
        await chrome.tabs.create({ url: urls[0] }).catch(() => {});
      }
    } catch (error) {
      status.textContent = explain(error);
    } finally {
      exporter?.stop();
      button.disabled = formats.disabled = false;
    }
  });
}
