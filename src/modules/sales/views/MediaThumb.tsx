import {
  useId,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { labelFor } from "../../../labels/index.ts";
import {
  apiFetch,
  LoadingHint,
  Modal,
  readJson,
  tryReadJson,
} from "../../platform/public.ts";

export function isStoredDesignFile(key: string | null): key is string {
  return key !== null && key.startsWith("design-file-");
}

export function designFileUrl(key: string): string {
  return key.startsWith("design-file-")
    ? `/api/sales/designs/${key}`
    : `/${key.replace(/^\//, "")}`;
}

export function isDesignPdf(key: string | null): boolean {
  return key !== null && key.toLowerCase().endsWith(".pdf");
}

export async function uploadDesignFile(file: File): Promise<string> {
  if (typeof navigator !== "undefined" && navigator.onLine === false)
    throw new Error("offline");
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    let response: Response;
    try {
      response = await apiFetch("/api/sales/uploads/design-file", {
        method: "POST",
        headers: { "content-type": file.type },
        body: await file.arrayBuffer(),
      });
    } catch {
      if (attempt === 3) throw new Error("offline");
      continue;
    }
    if (!response.ok) {
      const body = await tryReadJson<{ error?: string }>(response);
      throw new Error(body?.error ?? "photo_upload_failed");
    }
    return (await readJson<{ key: string }>(response)).key;
  }
  throw new Error("offline");
}

export function uploadErrorMessage(code: string): string {
  if (code === "offline") return labelFor("error", "offline");
  if (code === "design_file_too_large" || code === "invalid_design_file") {
    return labelFor("error", code);
  }
  return labelFor("error", "photo_upload_failed");
}

export function useDesignUpload(onKey: (key: string) => void) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFile = async (file: File | undefined): Promise<string | null> => {
    if (!file) return null;
    setUploading(true);
    setUploadError(null);
    try {
      const key = await uploadDesignFile(file);
      onKey(key);
      return key;
    } catch (error) {
      setUploadError(
        error instanceof Error
          ? uploadErrorMessage(error.message)
          : labelFor("error", "photo_upload_failed"),
      );
      return null;
    } finally {
      setUploading(false);
    }
  };

  return { uploading, uploadError, handleFile };
}

const DESIGN_ACCEPT = "image/png,image/jpeg,image/webp,application/pdf";

function DesignFileGlyph({ pdf }: { pdf: boolean }) {
  return (
    <svg
      viewBox="0 0 40 50"
      width="32"
      height="40"
      className="design-frame__glyph"
      aria-hidden="true"
    >
      <rect
        x="4"
        y="3"
        width="32"
        height="44"
        rx="4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {pdf ? (
        <path
          d="M12 18 H28 M12 26 H28 M12 34 H22"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      ) : (
        <>
          <circle
            cx="20"
            cy="24"
            r="7"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
          />
          <path
            d="M12 36 Q20 32 28 36"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
          />
        </>
      )}
    </svg>
  );
}

export function DesignUploadFrame({
  designFileKey,
  editable,
  uploading,
  uploadError,
  disabled = false,
  onFile,
  onClear,
  onZoom,
  emptyHint,
}: {
  designFileKey: string | null;
  editable: boolean;
  uploading: boolean;
  uploadError: string | null;
  disabled?: boolean;
  onFile: (file: File | undefined) => void;
  onClear?: () => void;
  onZoom?: (key: string) => void;
  emptyHint?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const locked = !editable || disabled || uploading;
  const hasDesign = designFileKey !== null && designFileKey !== "";
  const isPdf = isDesignPdf(designFileKey);
  const frameClickable =
    editable && !locked && (!hasDesign || onZoom === undefined);

  function openPicker(): void {
    if (locked) return;
    inputRef.current?.click();
  }

  function handleDrop(event: DragEvent<HTMLDivElement>): void {
    if (locked) return;
    event.preventDefault();
    setDragOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file) onFile(file);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (!frameClickable) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openPicker();
    }
  }

  const previewImage =
    hasDesign &&
    designFileKey !== null &&
    !isPdf &&
    failedKey !== designFileKey ? (
      <img
        src={designFileUrl(designFileKey)}
        alt="Ảnh thiết kế"
        data-testid="sales-design-preview"
        onError={() => setFailedKey(designFileKey)}
      />
    ) : (
      <DesignFileGlyph pdf={isPdf} />
    );

  return (
    <div className="design-upload">
      <div
        className={`design-frame${hasDesign ? "" : " design-frame--empty"}${frameClickable ? " is-clickable" : ""}${dragOver ? " is-dragover" : ""}`}
        data-testid="sales-design-frame"
        data-has-design={hasDesign ? "true" : "false"}
        role={frameClickable ? "button" : undefined}
        tabIndex={frameClickable ? 0 : undefined}
        aria-label={frameClickable && !hasDesign ? "+ Thêm hình" : undefined}
        onClick={frameClickable ? openPicker : undefined}
        onKeyDown={frameClickable ? handleKeyDown : undefined}
        onDragOver={(event) => {
          if (locked) return;
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
      >
        {editable ? (
          <input
            ref={inputRef}
            type="file"
            className="quote-media-file-input"
            accept={DESIGN_ACCEPT}
            aria-label="Tải file thiết kế"
            data-testid="sales-design-upload"
            disabled={uploading || disabled}
            onChange={(event) => {
              onFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        ) : null}
        {designFileKey ? (
          <>
            {onZoom ? (
              <button
                type="button"
                className="design-frame__preview"
                data-testid="sales-design-zoom"
                aria-label="Xem tệp thiết kế"
                onClick={(event) => {
                  event.stopPropagation();
                  onZoom(designFileKey);
                }}
              >
                {previewImage}
              </button>
            ) : (
              <span className="design-frame__preview">{previewImage}</span>
            )}
            {editable && onZoom !== undefined ? (
              <button
                type="button"
                className="design-frame__replace"
                data-testid="sales-design-replace"
                disabled={uploading || disabled}
                onClick={(event) => {
                  event.stopPropagation();
                  openPicker();
                }}
              >
                Đổi
              </button>
            ) : null}
            {editable && onClear !== undefined ? (
              <button
                type="button"
                className="design-frame__clear"
                data-testid="sales-design-clear"
                title="Xóa hình"
                aria-label="Xóa hình"
                disabled={uploading || disabled}
                onClick={(event) => {
                  event.stopPropagation();
                  onClear();
                }}
              >
                ×
              </button>
            ) : null}
          </>
        ) : (
          <span
            className="design-frame__empty"
            data-testid={
              editable ? "sales-design-dropzone" : "sales-design-empty"
            }
          >
            {editable ? (
              <>
                <span className="design-frame__add">+ Thêm hình</span>
                {emptyHint ? (
                  <span className="design-frame__hint">{emptyHint}</span>
                ) : null}
              </>
            ) : (
              <span className="design-frame__hint">
                {emptyHint ?? labelFor("field", "design_file_empty")}
              </span>
            )}
          </span>
        )}
        {uploading ? (
          <span
            className="design-frame__busy"
            data-testid="sales-design-uploading"
          >
            <LoadingHint />
          </span>
        ) : null}
      </div>
      {uploadError === null ? null : (
        <span
          className="strip strip--danger design-upload__error"
          role="alert"
          data-testid="sales-design-error"
        >
          {uploadError}
        </span>
      )}
    </div>
  );
}

export function MediaThumb({
  printType,
  designFileKey,
  editable,
  layout = "thumb",
  headerTitle,
  children,
  onDesignChange,
}: {
  printType: string;
  designFileKey: string | null;
  editable?: boolean;
  layout?: "thumb" | "wide";
  headerTitle?: string;
  children?: ReactNode;
  onDesignChange?: (key: string) => void;
}) {
  const [loadError, setLoadError] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const fileInputId = useId();
  const { uploading, uploadError, handleFile } = useDesignUpload((key) =>
    onDesignChange?.(key),
  );

  if (printType === "no_print" && layout !== "wide") {
    return (
      <div className="order-thumb quote-media-thumb">
        <span className="sales-hint">{labelFor("print_type", "no_print")}</span>
      </div>
    );
  }

  const imageSrc = designFileKey ? designFileUrl(designFileKey) : null;
  const isPdf = isDesignPdf(designFileKey);

  const pouchSvg = (
    <svg
      viewBox="0 0 80 110"
      width="56"
      height="76"
      className="quote-pouch-svg"
      aria-hidden="true"
    >
      <path
        d="M 16,16 L 64,16 L 70,98 L 10,98 Z"
        fill="#2d2822"
        stroke="#e07a3f"
        strokeWidth="2"
      />
      <path
        d="M 16,16 Q 40,12 64,16"
        stroke="#e07a3f"
        strokeWidth="1.5"
        fill="none"
      />
      <line
        x1="18"
        y1="24"
        x2="62"
        y2="24"
        stroke="#a3a3a3"
        strokeDasharray="2,2"
        strokeWidth="1"
      />
      <rect
        x="20"
        y="38"
        width="40"
        height="34"
        rx="3"
        fill="#38322a"
        stroke="#ffffff24"
      />
      <circle cx="40" cy="54" r="10" fill="#ec1c24" opacity="0.9" />
      <text
        x="40"
        y="58"
        fontSize="7"
        fontWeight="bold"
        textAnchor="middle"
        fill="#ffffff"
      >
        VP
      </text>
      <path
        d="M 10,98 Q 40,106 70,98"
        stroke="#e07a3f"
        strokeWidth="2"
        fill="#24201c"
      />
    </svg>
  );

  const preview = !designFileKey ? null : isPdf ? (
    <a
      className="sales-inline-link"
      href={imageSrc ?? undefined}
      target="_blank"
      rel="noreferrer"
    >
      Mở file
    </a>
  ) : !loadError && imageSrc ? (
    <img
      src={imageSrc}
      alt="Ảnh thiết kế"
      className="quote-media-preview-img"
      onError={() => setLoadError(true)}
    />
  ) : (
    pouchSvg
  );

  const fileInput = !editable ? null : (
    <input
      type="file"
      id={fileInputId}
      className="quote-media-file-input"
      accept={DESIGN_ACCEPT}
      aria-label="Tải file thiết kế"
      data-testid="design-file-upload"
      disabled={uploading}
      onChange={(event) => {
        setLoadError(false);
        void handleFile(event.target.files?.[0]);
        event.target.value = "";
      }}
    />
  );

  if (layout === "wide") {
    const showMedia = printType !== "no_print";
    const hasImage = showMedia && Boolean(designFileKey);
    const displayLabel =
      designFileKey && !designFileKey.startsWith("design-file-")
        ? designFileKey.split("/").pop() || "Hình mẫu"
        : "Hình mẫu";

    return (
      <div className="quote-notes-media">
        {showMedia ? fileInput : null}
        {editable && showMedia ? (
          <input
            type="text"
            aria-label="Tệp thiết kế xin giá"
            data-testid="quote-design-input"
            className="quote-media-input--has-image"
            value={designFileKey ?? ""}
            onChange={(event) => {
              setLoadError(false);
              onDesignChange?.(event.target.value);
            }}
          />
        ) : null}

        <div className="quote-notes-media__header">
          <span className="field__label">
            {headerTitle ?? "Ghi chú xin giá"}
          </span>
          {editable && showMedia && !hasImage ? (
            <label
              htmlFor={fileInputId}
              className="quote-notes-media__add"
              aria-disabled={uploading ? true : undefined}
            >
              {uploading ? <LoadingHint /> : "+ Thêm hình"}
            </label>
          ) : null}
        </div>

        {children}

        {uploadError === null ? null : (
          <span className="strip strip--danger" role="alert">
            {uploadError}
          </span>
        )}

        {hasImage && designFileKey ? (
          <div className="quote-media-card" data-testid="quote-media-card">
            <div className="quote-media-card__bar">
              <span className="quote-media-card__title">{displayLabel}</span>
              {editable ? (
                <div className="quote-media-card__actions">
                  <label
                    htmlFor={fileInputId}
                    className="quote-media-card__btn"
                    aria-disabled={uploading ? true : undefined}
                  >
                    {uploading ? <LoadingHint /> : "Đổi ảnh"}
                  </label>
                  <button
                    type="button"
                    className="quote-media-card__btn quote-media-card__btn--danger"
                    title="Xóa hình"
                    aria-label="Xóa hình"
                    onClick={() => onDesignChange?.("")}
                  >
                    Xóa
                  </button>
                </div>
              ) : null}
            </div>
            {isPdf ? (
              <div className="quote-media-card__pdf">
                <a
                  className="sales-inline-link"
                  href={imageSrc ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                >
                  Mở file
                </a>
              </div>
            ) : !loadError && imageSrc ? (
              <button
                type="button"
                className="quote-media-card__stage"
                aria-label="Xem tệp thiết kế"
                onClick={() => setLightboxOpen(true)}
              >
                <img
                  src={imageSrc}
                  alt="Ảnh thiết kế"
                  onError={() => setLoadError(true)}
                />
              </button>
            ) : (
              <div className="quote-media-card__stage quote-media-card__stage--fallback">
                {pouchSvg}
              </div>
            )}
          </div>
        ) : null}

        {lightboxOpen && imageSrc && !isPdf ? (
          <Modal
            title="Xem tệp thiết kế"
            wide
            onClose={() => setLightboxOpen(false)}
            actions={
              <button
                type="button"
                className="button button--secondary"
                onClick={() => setLightboxOpen(false)}
              >
                {labelFor("action", "close")}
              </button>
            }
          >
            <div className="quote-media-lightbox">
              <img src={imageSrc} alt="Ảnh thiết kế" />
            </div>
          </Modal>
        ) : null}
      </div>
    );
  }

  const uploadBox = !editable ? null : (
    <div className="quote-media-upload">
      {fileInput}
      <label
        htmlFor={fileInputId}
        className="quote-media-pick"
        aria-disabled={uploading ? true : undefined}
      >
        {labelFor("action", "choose_photo")}
      </label>
      {uploading ? <LoadingHint /> : null}
      {uploadError === null ? null : (
        <span className="strip strip--danger" role="alert">
          {uploadError}
        </span>
      )}
    </div>
  );

  if (editable) {
    return (
      <div className="order-thumb quote-media-thumb quote-media-thumb--editable">
        {designFileKey ? (
          <div className="quote-media-center quote-media-center--has-image">
            {preview}
            <input
              type="text"
              aria-label="Tệp thiết kế xin giá"
              data-testid="quote-design-input"
              className="quote-media-input quote-media-input--has-image"
              value={designFileKey}
              onChange={(event) => {
                setLoadError(false);
                onDesignChange?.(event.target.value);
              }}
            />
            {uploadBox}
          </div>
        ) : (
          <div className="quote-media-center">
            <span className="quote-media-icon" aria-hidden>
              📷
            </span>
            <input
              type="text"
              aria-label="Tệp thiết kế xin giá"
              data-testid="quote-design-input"
              className="quote-media-input"
              placeholder="+ Thêm hình"
              value=""
              onChange={(event) => {
                setLoadError(false);
                onDesignChange?.(event.target.value);
              }}
            />
            {uploadBox}
          </div>
        )}
        {designFileKey ? (
          <button
            type="button"
            className="quote-media-clear"
            title="Xóa hình"
            aria-label="Xóa hình"
            onClick={() => onDesignChange?.("")}
          >
            ×
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="order-thumb quote-media-thumb">
      {designFileKey ? (
        <div className="quote-media-center">
          {preview}
          <span className="sales-hint">{designFileKey.split("/").pop()}</span>
        </div>
      ) : (
        <span className="sales-hint">Hình chụp / mẫu</span>
      )}
    </div>
  );
}
