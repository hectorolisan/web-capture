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

function download(file: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

function explain(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (/cannot (access|attach|be scripted)/i.test(message)) return "El navegador no permite capturar esta página.";
  if (/detached|not attached/i.test(message)) return "Captura cancelada.";
  return "No se pudo capturar la página. Inténtalo de nuevo.";
}

export function initPopup() {
  const button = element("capture", HTMLButtonElement);
  const formats = element("formats", HTMLFieldSetElement);
  const status = element("status", HTMLElement);
  const selected = () => formats.querySelector<HTMLInputElement>("input:checked")?.value;

  const stored = read("format");
  if (isFormat(stored)) formats.querySelector<HTMLInputElement>(`[value=${stored}]`)!.checked = true;
  formats.addEventListener("change", () => write("format", selected() ?? ""));

  button.addEventListener("click", async () => {
    const format = selected();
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
      const files = await exporter.finish();
      for (const [index, file] of files.entries()) {
        download(file, fileName(title, format, index, files.length));
      }
      status.textContent = files.length > 1 ? `Descargado en ${files.length} archivos` : "Descargado";
    } catch (error) {
      status.textContent = explain(error);
    } finally {
      exporter?.stop();
      button.disabled = formats.disabled = false;
    }
  });
}
