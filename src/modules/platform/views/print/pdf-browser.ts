import type { PdfPageSetup } from "./pdf-export.ts";

let lastObjectUrl: string | null = null;
let downloadPageHideWired = false;

/** Trigger a browser download of compiled PDF bytes using a managed Blob URL. */
export function downloadPdfBytes(bytes: Uint8Array, filename: string): void {
  if (typeof document === "undefined") return;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: "application/pdf" });
  if (lastObjectUrl !== null) URL.revokeObjectURL(lastObjectUrl);
  const url = URL.createObjectURL(blob);
  lastObjectUrl = url;

  if (!downloadPageHideWired && typeof window !== "undefined") {
    downloadPageHideWired = true;
    window.addEventListener("pagehide", () => {
      if (lastObjectUrl !== null) {
        URL.revokeObjectURL(lastObjectUrl);
        lastObjectUrl = null;
      }
    });
  }

  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

let activePrintIframe: HTMLIFrameElement | null = null;
let printPageHideWired = false;

function cleanupPrintIframe(): void {
  if (activePrintIframe !== null) {
    activePrintIframe.remove();
    activePrintIframe = null;
  }
}

function pageSizeRule(pageSetup: PdfPageSetup): string {
  if (pageSetup === "a5-landscape") return "A5 landscape";
  if (pageSetup === "a5-portrait") return "A5 portrait";
  return "A4 portrait";
}

/** Print compiled Typst SVG pages through a same-origin hidden iframe cleaned up on afterprint/pagehide. */
export function printSvgPages(
  svgPages: string[],
  pageSetup: PdfPageSetup,
): void {
  if (typeof document === "undefined" || svgPages.length === 0) return;

  cleanupPrintIframe();
  if (!printPageHideWired && typeof window !== "undefined") {
    printPageHideWired = true;
    window.addEventListener("pagehide", cleanupPrintIframe);
  }

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.visibility = "hidden";
  activePrintIframe = iframe;
  document.body.appendChild(iframe);

  const cleanupThis = (): void => {
    if (activePrintIframe === iframe) activePrintIframe = null;
    iframe.remove();
  };

  try {
    const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
    const win = iframe.contentWindow;
    if (!doc || !win) {
      cleanupThis();
      window.print();
      return;
    }

    let triggered = false;
    const trigger = (): void => {
      if (triggered) return;
      triggered = true;
      win.focus();
      win.print();
    };

    win.addEventListener("afterprint", cleanupThis, { once: true });
    iframe.addEventListener("load", trigger, { once: true });

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>@page { size: ${pageSizeRule(pageSetup)}; margin: 0; } html, body { margin: 0; padding: 0; background: #fff; } .typst-print-page { width: 100%; page-break-after: always; break-after: page; } .typst-print-page:last-child { page-break-after: avoid; break-after: avoid; } .typst-print-page > svg { display: block; width: 100%; height: auto; }</style></head><body>${svgPages.map((svg) => `<div class="typst-print-page">${svg}</div>`).join("")}</body></html>`;
    doc.open();
    doc.write(html);
    doc.close();
    if (doc.readyState === "complete") trigger();
  } catch {
    cleanupThis();
    window.print();
  }
}
