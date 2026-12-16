import { useCallback, useId, useRef, type ReactNode } from "react";

import { labelFor } from "../../../labels/index.ts";

const MODAL_FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const openModals: Array<() => void> = [];

export function Modal({
  title,
  onClose,
  actions,
  children,
  wide,
  dismissOnBackdrop = true,
}: {
  title: string;
  onClose: () => void;
  actions?: ReactNode | undefined;
  children: ReactNode;
  wide?: boolean | undefined;
  dismissOnBackdrop?: boolean | undefined;
}) {
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;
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
      openModals.push(handleClose);
      const onKey = (event: KeyboardEvent) => {
        if (event.key === "Escape" && !event.defaultPrevented) {
          if (openModals[openModals.length - 1] !== handleClose) return;
          event.preventDefault();
          event.stopPropagation();
          handleClose();
          return;
        }
        if (event.key !== "Tab" || event.defaultPrevented) return;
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
        const at = openModals.indexOf(handleClose);
        if (at !== -1) openModals.splice(at, 1);
        if (node.contains(document.activeElement)) restoreOpener();
      };
    },
    [handleClose, restoreOpener],
  );

  return (
    <div
      className="modal-backdrop"
      onClick={dismissOnBackdrop ? handleClose : undefined}
    >
      <div
        className={wide ? "modal-panel modal-panel--wide" : "modal-panel"}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={openPanel}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2 className="modal-title" id={titleId}>
            {title}
          </h2>
          <button
            type="button"
            className="modal-close"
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
        <div className="modal-body">{children}</div>
        {actions === undefined ? null : (
          <div className="modal-footer">{actions}</div>
        )}
      </div>
    </div>
  );
}
