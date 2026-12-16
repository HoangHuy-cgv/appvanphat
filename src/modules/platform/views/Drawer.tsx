import { useCallback, useId, useRef, type ReactNode } from "react";

import { labelFor } from "../../../labels/index.ts";

const DRAWER_FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Drawer({
  isOpen,
  title,
  status,
  subtitle,
  onPrint,
  onClose,
  children,
}: {
  isOpen: boolean;
  title: string;
  status?: ReactNode | undefined;
  subtitle?: ReactNode | undefined;
  onPrint?: (() => void) | undefined;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;
  const printRef = useRef(onPrint);
  printRef.current = onPrint;
  const opener = useRef<HTMLElement | null>(null);

  const restoreOpener = useCallback(() => {
    if (opener.current !== null && opener.current.isConnected)
      opener.current.focus();
  }, []);

  const handleClose = useCallback(() => {
    close.current();
    restoreOpener();
  }, [restoreOpener]);

  const openPanel = useCallback(
    (node: HTMLDivElement | null) => {
      if (node === null) return;
      opener.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      node.focus();
      const onKey = (event: KeyboardEvent) => {
        if (event.key === "Escape" && !event.defaultPrevented) {
          handleClose();
          return;
        }
        if (
          (event.ctrlKey || event.metaKey) &&
          event.key.toLowerCase() === "p" &&
          !event.defaultPrevented &&
          printRef.current !== undefined
        ) {
          event.preventDefault();
          printRef.current();
          return;
        }
        if (event.key !== "Tab" || event.defaultPrevented) return;
        const items = Array.from(
          node.querySelectorAll<HTMLElement>(DRAWER_FOCUSABLE_SELECTOR),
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
      document.addEventListener("keydown", onKey);
      return () => {
        document.removeEventListener("keydown", onKey);
        if (node.contains(document.activeElement)) restoreOpener();
      };
    },
    [handleClose, restoreOpener],
  );

  if (!isOpen) return null;

  return (
    <div className="drawer-backdrop" onClick={handleClose}>
      <div
        className="drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={openPanel}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="drawer-header">
          <div className="drawer-header__stack">
            <div className="drawer-header__titles">
              <h3 className="drawer-header__title" id={titleId}>
                {title}
              </h3>
              {status}
            </div>
            {subtitle}
          </div>
          <div className="drawer-header__actions">
            {onPrint ? (
              <button
                type="button"
                className="drawer-header__print sales-print"
                data-testid="drawer-print-preview"
                onClick={onPrint}
                aria-label={labelFor("action", "print_preview")}
                title="Xuất / In PDF (Ctrl+P)"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="6 9 6 2 18 2 18 9" />
                  <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                  <rect x="6" y="14" width="12" height="8" />
                </svg>
              </button>
            ) : null}
            <button
              type="button"
              className="drawer-header__close"
              onClick={handleClose}
              aria-label={labelFor("action", "close")}
              title={`${labelFor("action", "close")} (Esc)`}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M4 4l8 8M12 4L4 12"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

export function DrawerFooter({
  onCancel,
  submitLabel,
  submitTestId,
}: {
  onCancel?: (() => void) | undefined;
  submitLabel: string;
  submitTestId: string;
}) {
  return (
    <div className="drawer-footer">
      {onCancel ? (
        <button
          type="button"
          className="button button--ghost"
          onClick={onCancel}
        >
          {labelFor("action", "cancel")}
        </button>
      ) : null}
      <button
        className="button button--primary"
        type="submit"
        aria-label={submitLabel}
        title={submitLabel}
        data-testid={submitTestId}
      >
        {submitLabel}
      </button>
    </div>
  );
}
