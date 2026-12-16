import { useCallback, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { labelFor } from "../../../../labels/index.ts";
import { loadPrintProfileOnce } from "./print-model.ts";
import {
  compilePdfSheet,
  downloadPdfBytes,
  printSvgPages,
  type PdfPageSetup,
  type PdfSheetSpec,
} from "./pdf-export.ts";

const MODAL_FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** State machine for the in-app Typst PDF preview modal. */
export type PdfPreviewState =
  | { kind: "closed" }
  | { kind: "loading"; title: string; filename: string }
  | {
      kind: "ready";
      title: string;
      filename: string;
      pageSetup: PdfPageSetup;
      pdfBytes: Uint8Array;
      svgPages: string[];
    }
  | { kind: "error"; title: string; filename: string; message: string };

/** Controller handle returned by usePdfPreview. */
export type UsePdfPreview = {
  state: PdfPreviewState;
  open: (spec: PdfSheetSpec) => Promise<void>;
  close: () => void;
  download: () => void;
  print: () => void;
};

/** Manage compilation, cancellation, download, and printing for PdfPreviewModal. */
export function usePdfPreview(): UsePdfPreview {
  const [state, setState] = useState<PdfPreviewState>({ kind: "closed" });
  const seqRef = useRef(0);
  const stateRef = useRef<PdfPreviewState>(state);
  stateRef.current = state;

  const open = useCallback(async (spec: PdfSheetSpec): Promise<void> => {
    void loadPrintProfileOnce();
    seqRef.current += 1;
    const seq = seqRef.current;
    setState({
      kind: "loading",
      title: spec.title,
      filename: spec.filename,
    });
    try {
      const compiled = await compilePdfSheet(spec);
      if (seqRef.current !== seq) return;
      setState({
        kind: "ready",
        title: spec.title,
        filename: spec.filename,
        pageSetup: spec.pageSetup,
        pdfBytes: compiled.pdfBytes,
        svgPages: compiled.svgPages,
      });
    } catch (error: unknown) {
      if (seqRef.current !== seq) return;
      const message =
        error instanceof Error
          ? error.message
          : labelFor("refusal", "unknown_error");
      setState({
        kind: "error",
        title: spec.title,
        filename: spec.filename,
        message,
      });
    }
  }, []);

  const close = useCallback((): void => {
    seqRef.current += 1;
    setState({ kind: "closed" });
  }, []);

  const download = useCallback((): void => {
    const current = stateRef.current;
    if (current.kind !== "ready") return;
    downloadPdfBytes(current.pdfBytes, current.filename);
  }, []);

  const print = useCallback((): void => {
    const current = stateRef.current;
    if (current.kind !== "ready") return;
    printSvgPages(current.svgPages, current.pageSetup);
  }, []);

  return { state, open, close, download, print };
}

/** Full-screen modal displaying vector SVG pages compiled by Typst with Download & Print controls. */
export function PdfPreviewModal({
  state,
  onClose,
  onDownload,
  onPrint,
}: {
  state: PdfPreviewState;
  onClose: () => void;
  onDownload: () => void;
  onPrint: () => void;
}) {
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const printRef = useRef(onPrint);
  printRef.current = onPrint;
  const readyRef = useRef(false);
  readyRef.current = state.kind === "ready";
  const openerRef = useRef<HTMLElement | null>(null);

  const restoreOpener = useCallback((): void => {
    if (openerRef.current !== null && openerRef.current.isConnected) {
      openerRef.current.focus();
    }
  }, []);

  const handleClose = useCallback((): void => {
    closeRef.current();
    restoreOpener();
  }, [restoreOpener]);

  const openPanel = useCallback(
    (node: HTMLDivElement | null) => {
      if (node === null) return;
      openerRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      node.focus();

      const onKey = (event: KeyboardEvent): void => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          handleClose();
          return;
        }
        if (
          (event.ctrlKey || event.metaKey) &&
          event.key.toLowerCase() === "p"
        ) {
          event.preventDefault();
          event.stopPropagation();
          if (readyRef.current) printRef.current();
          return;
        }
        if (event.key !== "Tab") return;
        const items = Array.from(
          node.querySelectorAll<HTMLElement>(MODAL_FOCUSABLE_SELECTOR),
        ).filter((item) => item.tabIndex !== -1);
        if (items.length === 0) {
          event.preventDefault();
          return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        if (first === undefined || last === undefined) {
          event.preventDefault();
          return;
        }
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      };

      document.addEventListener("keydown", onKey, true);
      return () => {
        document.removeEventListener("keydown", onKey, true);
        if (node.contains(document.activeElement)) restoreOpener();
      };
    },
    [handleClose, restoreOpener],
  );

  if (state.kind === "closed" || typeof document === "undefined") return null;

  const isReady = state.kind === "ready";
  const pageCountLabel = isReady
    ? `${String(state.svgPages.length)} trang`
    : "";

  return createPortal(
    <div className="pdf-preview-backdrop" onClick={handleClose}>
      <div
        className="pdf-preview-modal"
        data-testid="pdf-preview-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={openPanel}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="pdf-preview-toolbar">
          <div className="pdf-preview-toolbar__info">
            <h3 className="pdf-preview-toolbar__title" id={titleId}>
              {state.title}
            </h3>
            <span className="pdf-preview-toolbar__meta">
              {state.filename}
              {pageCountLabel ? ` · ${pageCountLabel}` : ""}
            </span>
          </div>
          <div className="pdf-preview-toolbar__actions">
            <button
              type="button"
              className="button button--primary"
              data-testid="pdf-preview-download"
              disabled={!isReady}
              onClick={onDownload}
            >
              {labelFor("action", "download_pdf")}
            </button>
            <button
              type="button"
              className="button button--secondary"
              data-testid="pdf-preview-print"
              disabled={!isReady}
              onClick={onPrint}
            >
              {labelFor("action", "print")}
            </button>
            <button
              type="button"
              className="button button--ghost"
              data-testid="pdf-preview-close"
              onClick={handleClose}
            >
              {labelFor("action", "close")}
            </button>
          </div>
        </div>
        <div className="pdf-preview-body">
          {state.kind === "loading" ? (
            <div className="pdf-preview-state">
              Đang tạo bản xem trước PDF...
            </div>
          ) : null}
          {state.kind === "error" ? (
            <div
              className="pdf-preview-state pdf-preview-state--error"
              role="alert"
            >
              {state.message}
            </div>
          ) : null}
          {state.kind === "ready" ? (
            <div className="pdf-preview-pages">
              {state.svgPages.map((svg, index) => (
                <div
                  key={index}
                  className={`pdf-preview-page pdf-preview-page--${state.pageSetup}`}
                  data-testid="pdf-preview-page"
                  dangerouslySetInnerHTML={{ __html: svg }}
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
