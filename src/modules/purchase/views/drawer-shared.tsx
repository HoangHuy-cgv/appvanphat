import { labelFor } from "../../../labels/index.ts";
import { formatMoney } from "./format.ts";

export function purchaseDesignFileUrl(key: string): string {
  return key.startsWith("design-file-")
    ? `/api/sales/designs/${key}`
    : `/${key.replace(/^\//, "")}`;
}

export function isPurchaseDesignPdf(key: string | null): key is string {
  return key !== null && key.toLowerCase().endsWith(".pdf");
}

export function PurchaseDesignThumb({
  designFileKey,
}: {
  designFileKey: string | null;
}) {
  if (designFileKey === null || designFileKey.trim() === "") {
    return (
      <div
        className="order-thumb purchase-thumb--static"
        data-testid="po-thumb"
      >
        <span className="order-thumb__name">
          {labelFor("field", "design_file_empty")}
        </span>
      </div>
    );
  }
  if (isPurchaseDesignPdf(designFileKey)) {
    return (
      <div
        className="order-thumb purchase-thumb--static"
        data-testid="po-thumb"
        title={designFileKey}
      >
        <svg
          viewBox="0 0 40 50"
          width="32"
          height="40"
          className="order-thumb__pouch"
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
          <path
            d="M12 18 H28 M12 26 H28 M12 34 H22"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
        <span className="order-thumb__name">{designFileKey}</span>
      </div>
    );
  }
  return (
    <div
      className="order-thumb purchase-thumb--static"
      data-testid="po-thumb"
      title={designFileKey}
    >
      <img
        src={purchaseDesignFileUrl(designFileKey)}
        alt=""
        className="order-thumb__img"
        loading="lazy"
      />
      <span className="order-thumb__name">{designFileKey}</span>
    </div>
  );
}

export function PurchaseLedgerRows({
  subtotal,
  vat,
  total,
  paid,
  isCancelled = false,
  testPrefix,
}: {
  subtotal: number;
  vat: number;
  total: number;
  paid?: number | undefined;
  isCancelled?: boolean | undefined;
  testPrefix: string;
}) {
  const payable = isCancelled ? 0 : total - (paid ?? 0);
  return (
    <>
      <span className="order-pay__label">Tạm tính</span>
      <span className="num" data-testid={`${testPrefix}-subtotal`}>
        {formatMoney(subtotal)}
      </span>

      <span className="order-pay__label">
        {labelFor("money", "vat_amount")}
      </span>
      <span className="num" data-testid={`${testPrefix}-vat`}>
        {formatMoney(vat)}
      </span>

      <div className="order-pay__rule" />

      <span className="order-pay__label order-pay__total">
        {labelFor("money", "amount_to_collect")}
      </span>
      <span
        className="num order-pay__total"
        data-testid={`${testPrefix}-amount`}
      >
        {formatMoney(total)}
      </span>

      {paid === undefined ? null : (
        <>
          <span className="order-pay__label">
            {labelFor("money", "paid_amount")}
          </span>
          <span className="num">{formatMoney(paid)}</span>

          <div className="order-pay__rule" />

          <span className="order-pay__label order-pay__label--payable">
            {labelFor("money", "payable")}
          </span>
          <span
            className="num order-pay__label--payable"
            data-testid={`${testPrefix}-payable`}
          >
            {formatMoney(payable)}
          </span>
        </>
      )}
    </>
  );
}
