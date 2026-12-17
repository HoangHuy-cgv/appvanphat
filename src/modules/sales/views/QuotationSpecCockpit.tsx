import { Form } from "react-router";

import {
  InlineField,
  SmartDate,
  formatGroupedInput,
  formatNumber,
  formatQuantityNumber,
  parseGroupedInput,
} from "../../platform/public.ts";
import { lineGoodsFromMicros, withVat } from "../model/order.ts";
import { labelFor } from "../../../labels/index.ts";
import {
  type AvailableFilmStock,
  rankFilmStockForWidth,
} from "../../supply/public.ts";
import {
  quotationFilmWidthMm,
  stockSteeringLines,
  type QuotationLineView,
  type QuotationView,
} from "../model/quotation.ts";
import { MediaThumb } from "./MediaThumb.tsx";
import { formatAmount } from "./frame.ts";
import { GROUP_LABEL, PRINT_TYPE_LABEL } from "./labels.ts";
import {
  formatQuoteMaterial,
  formatQuotePouchSummary,
  formatQuoteSizeSummary,
  isCustomQuoteGroup,
  quoteQtyLabel,
} from "./quotation-frame.ts";

import {
  formatQuotationFilmMatch,
  summarizeQuotationFilmThickness,
} from "./quotation-film-stock.ts";

export type PriceInputRow = { unitPrice: string; moq: string };

function formatThousands(val: string | number): string {
  if (val === "" || val === undefined || val === null) return "";
  return formatGroupedInput(String(val), false);
}

export function parseThousands(val: string | number): number {
  if (val === "" || val === undefined || val === null) return 0;
  const wire = parseGroupedInput(String(val), false);
  if (wire === "") return 0;
  const num = Number(wire);
  return Number.isNaN(num) ? 0 : num;
}

function quotedLineAmount(line: QuotationLineView): number {
  if (line.unitPrice === null) return 0;
  return lineGoodsFromMicros(
    line.moqMicros ?? line.quantityMicros,
    line.unitPrice,
  );
}

export function QuotationSpecCockpit({
  quote,
  hideLines = false,
  filmStock,
}: {
  quote: QuotationView;
  hideLines?: boolean;
  filmStock: AvailableFilmStock[];
}) {
  const filmMatches = stockSteeringLines(quote)
    .map((line) => {
      const width = quotationFilmWidthMm(quote.productGroup, line.spec);
      const films = rankFilmStockForWidth(filmStock, width, "quotation").filter(
        (
          film,
        ): film is typeof film &
          Parameters<typeof formatQuotationFilmMatch>[0] =>
          film.priority !== "other" && film.widthMm !== null,
      );
      return { line, width, films };
    })
    .filter(({ films }) => films.length > 0);
  const leadLine = quote.lines[0];
  const leadSpec = leadLine?.spec ?? {};
  const isRoll = quote.productGroup === "laminated_roll";
  const hasPrice =
    quote.lines.length > 0 &&
    quote.lines.every((line) => line.unitPrice !== null);
  const printDetail =
    quote.printType === "rotogravure"
      ? `${PRINT_TYPE_LABEL[quote.printType]} (${
          quote.hasCylinder
            ? "Đã có trục"
            : `Chưa có trục${quote.colorCount ? ` · ${quote.colorCount} màu` : ""}`
        })`
      : PRINT_TYPE_LABEL[quote.printType];
  const customerValue =
    quote.customer.name + (quote.brand ? ` (${quote.brand})` : "");
  const creatorValue = (
    <>
      {quote.salesperson ?? "—"} (<SmartDate at={quote.createdAt} />)
      {quote.expiresAt ? (
        <>
          {" · Hạn "}
          <SmartDate at={quote.expiresAt} />
        </>
      ) : null}
    </>
  );

  return (
    <div className="quote-cockpit" data-testid="quote-spec-cockpit">
      {quote.lines.some((line) => line.spec.strictSize === true) ? (
        <p>
          Khách chỉ định cứng kích thước{" "}
          {quote.lines
            .filter((line) => line.spec.strictSize === true)
            .map((line) => line.productName)
            .join(", ")}
        </p>
      ) : null}
      {filmMatches.length > 0 ? (
        <details
          className="quote-film-stock"
          open
          data-testid="quote-film-stock"
        >
          <summary>Tồn màng</summary>
          {filmMatches.map(({ line, width, films }) => {
            const { sharedThickness, showRowThickness } =
              summarizeQuotationFilmThickness(films);
            return (
              <div key={line.id} data-testid="quote-film-line">
                <strong className="quote-film-stock__heading">
                  {quote.lines.length > 1 ? (
                    <span
                      className="quote-film-stock__name"
                      title={line.productName}
                    >
                      {line.productName}
                    </span>
                  ) : null}
                  <span>
                    {quote.lines.length > 1 ? "· " : ""}~
                    {formatQuantityNumber(width)}mm
                    {sharedThickness ? ` · ${sharedThickness}` : ""}
                  </span>
                </strong>
                <ul
                  role="list"
                  className={
                    showRowThickness
                      ? "quote-film-stock__list--thickness"
                      : undefined
                  }
                >
                  {films.map((film) => {
                    const {
                      badge,
                      width: rollWidth,
                      thickness,
                      quantity,
                    } = formatQuotationFilmMatch(film, width);
                    return (
                      <li
                        key={film.id + film.unit}
                        className="quote-film-stock__row"
                      >
                        <span className="quote-film-stock__badge">{badge}</span>{" "}
                        <span
                          className="quote-film-stock__name"
                          title={film.name}
                        >
                          {film.name}
                        </span>{" "}
                        <span className="num">{rollWidth}</span>{" "}
                        {showRowThickness ? (
                          <>
                            <span className="num quote-film-stock__thickness">
                              {thickness ?? "—"}
                            </span>{" "}
                          </>
                        ) : null}
                        <span className="num">{quantity}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </details>
      ) : null}
      <div className="quote-cockpit__row">
        <span className="quote-cockpit__label">
          {labelFor("entity", "customer")}:
        </span>
        <span className="quote-cockpit__value">{customerValue}</span>
      </div>
      <div className="quote-cockpit__row">
        <span className="quote-cockpit__label">Nhóm hàng:</span>
        <span className="quote-cockpit__value">
          {GROUP_LABEL[quote.productGroup]}
        </span>
      </div>
      <div className="quote-cockpit__row">
        <span className="quote-cockpit__label">Cấu trúc màng:</span>
        <span
          className="quote-cockpit__value"
          data-testid="quote-cockpit-material"
        >
          {formatQuoteMaterial(leadSpec)}
        </span>
      </div>
      {!isRoll ? (
        <div className="quote-cockpit__row">
          <span className="quote-cockpit__label">Quy cách túi:</span>
          <span
            className="quote-cockpit__value"
            data-testid="quote-cockpit-pouch"
          >
            {formatQuotePouchSummary(leadSpec, quote.productGroup)}
          </span>
        </div>
      ) : null}
      <div className="quote-cockpit__row">
        <span className="quote-cockpit__label">Kích thước:</span>
        <span
          className="quote-cockpit__value num"
          data-testid="quote-cockpit-size"
        >
          {formatQuoteSizeSummary(leadSpec, quote.productGroup)}
        </span>
      </div>
      <div className="quote-cockpit__row">
        <span className="quote-cockpit__label">In ấn:</span>
        <span className="quote-cockpit__value">{printDetail}</span>
      </div>
      <div className="quote-cockpit__row">
        <span className="quote-cockpit__label">Tạo bởi:</span>
        <span className="quote-cockpit__value">{creatorValue}</span>
      </div>

      {!hideLines && quote.lines.length > 0 ? (
        <div className="table-scroll">
          <table
            className="order-lines quote-variant-table"
            data-testid="quote-view-lines"
          >
            <thead>
              {hasPrice ? (
                <tr>
                  <th scope="col">{labelFor("entity", "product")}</th>
                  <th scope="col" className="num">
                    MOQ
                  </th>
                  <th scope="col" className="num">
                    {labelFor("field", "unit_price")}
                  </th>
                  <th scope="col" className="num">
                    {labelFor("money", "line_amount")}
                  </th>
                </tr>
              ) : (
                <tr>
                  <th scope="col">{labelFor("entity", "product")}</th>
                  <th scope="col" className="num">
                    SL dự kiến
                  </th>
                  <th scope="col" className="num">
                    MOQ
                  </th>
                  <th scope="col" className="num">
                    {labelFor("field", "unit_price")}
                  </th>
                </tr>
              )}
            </thead>
            <tbody>
              {hasPrice ? (
                <>
                  {quote.lines.map((line) => {
                    return (
                      <tr key={line.id}>
                        <td>
                          <div className="order-line__name">
                            {line.productName}
                          </div>
                        </td>
                        <td className="num">
                          {quoteQtyLabel(
                            line.moq ?? line.quantity,
                            quote.productGroup,
                          )}
                        </td>
                        <td className="num">
                          {line.unitPrice !== null
                            ? formatAmount(line.unitPrice)
                            : "—"}
                        </td>
                        <td className="num">
                          {formatAmount(quotedLineAmount(line))}
                        </td>
                      </tr>
                    );
                  })}
                  {quote.toolAmount > 0 ? (
                    <tr
                      className="order-line--tool"
                      data-testid="quote-view-tool-row"
                    >
                      <td className="order-line__name">
                        {quote.printType === "offset"
                          ? labelFor("work_tool", "plate")
                          : labelFor("entity", "print_tool")}
                      </td>
                      <td className="num">
                        {quote.printType === "rotogravure" &&
                        quote.cylinderQuantity > 0
                          ? `${formatNumber(quote.cylinderQuantity)} trục`
                          : "—"}
                      </td>
                      <td className="num">
                        {quote.printType === "rotogravure" &&
                        quote.cylinderUnitPrice > 0
                          ? formatAmount(quote.cylinderUnitPrice)
                          : "—"}
                      </td>
                      <td className="num">{formatAmount(quote.toolAmount)}</td>
                    </tr>
                  ) : null}
                </>
              ) : (
                quote.lines.map((line) => {
                  return (
                    <tr key={line.id}>
                      <td>
                        <div className="order-line__name">
                          <strong>{line.productName}</strong>
                        </div>
                      </td>
                      <td className="num">
                        {quoteQtyLabel(line.quantity, quote.productGroup)}
                      </td>
                      <td className="num">
                        {line.moq !== null
                          ? quoteQtyLabel(line.moq, quote.productGroup)
                          : "—"}
                      </td>
                      <td className="num">
                        {line.unitPrice !== null
                          ? formatAmount(line.unitPrice)
                          : "—"}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

export function QuotationPriceBreakdown({ quote }: { quote: QuotationView }) {
  const hasPrice =
    quote.lines.length > 0 &&
    quote.lines.every((line) => line.unitPrice !== null);
  const goodsTotal = quote.lines.reduce(
    (sum, line) => sum + quotedLineAmount(line),
    0,
  );
  const preVat = goodsTotal + quote.toolAmount;
  const grandTotal = withVat(preVat);
  const vat = grandTotal - preVat;

  return (
    <div className="order-summary">
      <MediaThumb
        printType={quote.printType}
        designFileKey={quote.designFileKey}
      />

      {hasPrice ? (
        <div className="order-pay">
          <span className="order-pay__label">Tạm tính</span>
          <span className="num">{formatAmount(preVat)}</span>
          <span className="order-pay__label">VAT 8%</span>
          <span className="num">{formatAmount(vat)}</span>
          <div className="order-pay__rule" />
          <span className="order-pay__label order-pay__total">
            {labelFor("money", "grand_total")}
          </span>
          <span className="num order-pay__total">
            {formatAmount(grandTotal)}
          </span>
        </div>
      ) : (
        <div className="quote-split-placeholder">
          {quote.rejectionReason
            ? `Từ chối: ${quote.rejectionReason}`
            : quote.effectiveState === "pending_price"
              ? "Chờ Giám đốc / Quản lý xưởng duyệt giá"
              : "Chưa có giá"}
        </div>
      )}
    </div>
  );
}

export function QuotationPricingPanel({
  quote,
  priceInputs,
  cylQtyInput,
  cylPriceInput,
  plateFeeInput,
  rejectOpen,
  rejectReason,
  formId,
  payload,
  onPriceChange,
  onCylQtyChange,
  onCylPriceChange,
  onPlateFeeChange,
  onRejectReasonChange,
}: {
  quote: QuotationView;
  priceInputs: Record<string, PriceInputRow>;
  cylQtyInput: string;
  cylPriceInput: string;
  plateFeeInput: string;
  rejectOpen: boolean;
  rejectReason: string;
  formId: string;
  payload: string;
  onPriceChange: (lineId: string, patch: Partial<PriceInputRow>) => void;
  onCylQtyChange: (value: string) => void;
  onCylPriceChange: (value: string) => void;
  onPlateFeeChange: (value: string) => void;
  onRejectReasonChange: (value: string) => void;
}) {
  const isCustom = isCustomQuoteGroup(quote.productGroup);
  const needsCylinder =
    quote.printType === "rotogravure" && quote.hasCylinder === false;
  const firstLine = quote.lines[0];
  const defaultUnitPrice = firstLine
    ? (priceInputs[firstLine.id]?.unitPrice ?? "")
    : "";
  const pricingNote = (
    <div className="quote-pricing-note">
      <p>Giá nhập chưa bao gồm VAT 8%.</p>
      {needsCylinder ? (
        <p>Số lượng trục mặc định theo số màu in, có thể điều chỉnh.</p>
      ) : null}
    </div>
  );

  return (
    <Form
      id={formId}
      method="post"
      className="quote-pricing-form"
      data-testid="quote-workshop-price-form"
    >
      <input type="hidden" name="intent" value="price-quote" />
      <input type="hidden" name="id" value={quote.id} />
      <input type="hidden" name="payload" value={payload} />

      <div className="table-scroll">
        <table
          className="order-lines quote-pricing-table"
          data-testid="quote-view-lines"
        >
          <thead>
            <tr>
              <th scope="col">{labelFor("entity", "product")}</th>
              <th scope="col" className="num">
                SL dự kiến
              </th>
              <th scope="col" className="num">
                MOQ
              </th>
              <th scope="col" className="num">
                {labelFor("field", "unit_price")}
              </th>
            </tr>
          </thead>
          <tbody>
            {quote.lines.map((line, index) => {
              const currentPrice = priceInputs[line.id]?.unitPrice;
              const displayPrice =
                currentPrice !== undefined
                  ? currentPrice
                  : index > 0 && isCustom
                    ? defaultUnitPrice
                    : "";
              const currentMoq = priceInputs[line.id]?.moq;
              const displayMoq =
                currentMoq !== undefined
                  ? currentMoq
                  : String(line.quantity || 1000);

              return (
                <tr key={line.id}>
                  <td>
                    <div className="order-line__name">{line.productName}</div>
                  </td>
                  <td className="num">
                    {line.quantity > 0
                      ? quoteQtyLabel(line.quantity, quote.productGroup)
                      : "—"}
                  </td>
                  <td className="num">
                    <InlineField as="label" size="sm">
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`MOQ ${line.productName}`}
                        data-testid={`quote-moq-input-${index}`}
                        className="inline-field__input num"
                        value={formatThousands(displayMoq)}
                        onChange={(event) =>
                          onPriceChange(line.id, {
                            moq: formatThousands(event.target.value),
                          })
                        }
                      />
                    </InlineField>
                  </td>
                  <td className="num">
                    <InlineField as="label" size="sm" suffix="đ">
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`Đơn giá ${line.productName}`}
                        data-testid={`quote-price-input-${index}`}
                        className="inline-field__input num"
                        placeholder="Nhập giá..."
                        value={formatThousands(displayPrice)}
                        onChange={(event) => {
                          const val = formatThousands(event.target.value);
                          onPriceChange(line.id, { unitPrice: val });
                          if (index === 0 && isCustom) {
                            for (let i = 1; i < quote.lines.length; i++) {
                              const other = quote.lines[i];
                              if (
                                other &&
                                (priceInputs[other.id]?.unitPrice ===
                                  undefined ||
                                  priceInputs[other.id]?.unitPrice === "")
                              ) {
                                onPriceChange(other.id, { unitPrice: val });
                              }
                            }
                          }
                        }}
                      />
                    </InlineField>
                  </td>
                </tr>
              );
            })}

            {needsCylinder ? (
              <tr className="order-line--tool">
                <td className="order-line__name">
                  {labelFor("entity", "print_tool")}
                </td>
                <td className="num">
                  {quote.colorCount ? `${quote.colorCount} màu` : "—"}
                </td>
                <td className="num">
                  <InlineField as="label" size="sm" suffix="trục">
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label="Số lượng trục"
                      data-testid="quote-price-cyl-qty"
                      className="inline-field__input num"
                      placeholder="1"
                      value={formatThousands(
                        cylQtyInput || String(quote.colorCount ?? 1),
                      )}
                      onChange={(event) =>
                        onCylQtyChange(
                          String(parseThousands(event.target.value)),
                        )
                      }
                    />
                  </InlineField>
                </td>
                <td className="num">
                  <InlineField as="label" size="sm" suffix="đ">
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={labelFor("field", "print_tool_price")}
                      data-testid="quote-price-cyl-unit"
                      className="inline-field__input num"
                      placeholder="Giá trục..."
                      value={formatThousands(cylPriceInput)}
                      onChange={(event) =>
                        onCylPriceChange(formatThousands(event.target.value))
                      }
                    />
                  </InlineField>
                </td>
              </tr>
            ) : null}

            {quote.printType === "offset" ? (
              <tr className="order-line--tool">
                <td className="order-line__name">
                  {labelFor("work_tool", "plate")}
                </td>
                <td className="num">—</td>
                <td className="num">—</td>
                <td className="num">
                  <InlineField as="label" size="sm" suffix="đ">
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={labelFor("field", "plate_fee")}
                      data-testid="quote-price-plate-fee"
                      className="inline-field__input num"
                      placeholder="Phí khuôn..."
                      value={formatThousands(plateFeeInput)}
                      onChange={(event) =>
                        onPlateFeeChange(formatThousands(event.target.value))
                      }
                    />
                  </InlineField>
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {quote.designFileKey ? (
        <div className="order-summary">
          <MediaThumb
            printType={quote.printType}
            designFileKey={quote.designFileKey}
          />
          {pricingNote}
        </div>
      ) : (
        pricingNote
      )}

      {rejectOpen ? (
        <label className="inline-row">
          <span className="inline-row__label">
            {labelFor("field", "rejection_reason")}
          </span>
          <InlineField invalid>
            <input
              type="text"
              aria-label={labelFor("field", "rejection_reason")}
              data-testid="quote-reject-reason"
              className="inline-field__input"
              placeholder="Nhập lý do từ chối..."
              value={rejectReason}
              onChange={(event) => onRejectReasonChange(event.target.value)}
            />
          </InlineField>
        </label>
      ) : null}
    </Form>
  );
}
