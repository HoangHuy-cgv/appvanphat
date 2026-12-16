import { Fragment } from "react";

import { labelFor } from "../../../labels/index.ts";
import type { OrderType } from "../model/order.ts";
import { DesignUploadFrame } from "./MediaThumb.tsx";
import type { MoneyLine } from "./frame.ts";

type OrderPaySheetProps = {
  isNoPrint: boolean;
  designFileKey: string;
  orderType: OrderType | "";
  uploadingDesign: boolean;
  uploadDesignError: string | null;
  pending: boolean;
  previewLines: MoneyLine[];
  onDesignClear: () => void;
  onDesignUpload: (file: File | undefined) => void;
};

export function OrderPaySheet({
  isNoPrint,
  designFileKey,
  orderType,
  uploadingDesign,
  uploadDesignError,
  pending,
  previewLines,
  onDesignClear,
  onDesignUpload,
}: OrderPaySheetProps) {
  return (
    <div className="order-pay-sheet">
      {!isNoPrint ? (
        <div className="order-design-box">
          <DesignUploadFrame
            designFileKey={designFileKey === "" ? null : designFileKey}
            editable
            uploading={uploadingDesign}
            uploadError={uploadDesignError}
            disabled={pending}
            emptyHint={
              orderType === "reprint"
                ? "Tái bản: tự lấy tệp đơn trước"
                : labelFor("field", "design_file_empty")
            }
            onFile={onDesignUpload}
            onClear={onDesignClear}
          />
        </div>
      ) : (
        <div />
      )}

      <div className="order-pay">
        {previewLines.map((line) => (
          <Fragment key={line.label}>
            <span
              className={
                line.strong
                  ? "order-pay__label order-pay__total"
                  : "order-pay__label"
              }
            >
              {line.label}
            </span>
            <span className={line.strong ? "num order-pay__total" : "num"}>
              {line.value}
            </span>
            {line.underline ? <div className="order-pay__rule" /> : null}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
