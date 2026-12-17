import { useId, useState } from "react";
import { Form } from "react-router";

import {
  PRINT_TYPES,
  allowsDecimalQuantity,
  type PrintType,
  type ProductGroup,
} from "../model/order.ts";
import { labelFor } from "../../../labels/index.ts";
import {
  InlineField,
  formatGroupedInput,
  parseGroupedInput,
} from "../../platform/public.ts";
import { MediaThumb } from "./MediaThumb.tsx";
import type { FrameAlert } from "./frame.ts";
import { GROUP_LABEL, GROUP_UNIT, PRINT_TYPE_LABEL } from "./labels.ts";
import {
  LAMINATED_STRUCTURE_LAYERS,
  QUOTATION_GROUPS,
  QUOTE_CLOSURE_CHIP_LABEL,
  QUOTE_POUCH_OPTIONS_BY_GROUP,
  QUOTE_POUCH_STYLE_LABEL,
  SINGLE_FILM_MATERIALS,
  allowedClosuresForStyle,
  buildQuotePayload,
  defaultQtyFor,
  defaultSpecForGroup,
  defaultUiClosureForStyle,
  defaultsForStyleClosure,
  emptyQuoteLine,
  isCustomQuoteGroup,
  needsBottomGusset,
  needsSideGusset,
  parseLayerChips,
  quoteQtyLabel,
  toggleLaminatedMaterial,
  uiClosureOf,
  type ExceptionChip,
  type QuoteDraft,
  type QuoteDraftLine,
  type QuoteSpecDraft,
} from "./quotation-frame.ts";
import {
  DimCell,
  QuoteChipButton,
  QuoteChipRow,
  exceptionChips,
  noteAdd,
  noteHas,
  noteRemove,
  type QuoteChip,
} from "./quotation-chips.tsx";
import type { OptionCustomer, OptionProduct } from "./types.ts";

export function QuotationFormDrawer({
  mode,
  draft,
  customers,
  products,
  alert,
  pending,
  onDraft,
  onCancel,
}: {
  mode: "create" | "edit";
  draft: QuoteDraft;
  customers: OptionCustomer[];
  products: OptionProduct[];
  alert: FrameAlert | null;
  pending: boolean;
  onDraft: (next: QuoteDraft) => void;
  onCancel: () => void;
}) {
  const brandListId = useId();
  const [pickExistingOpen, setPickExistingOpen] = useState(false);
  const [existingId, setExistingId] = useState("");
  const [existingQty, setExistingQty] = useState("1000");

  const isCustomGroup = isCustomQuoteGroup(draft.productGroup);
  const groupsLocked = draft.lines.length > 0;
  const spec = draft.spec;

  const selectedCustomer =
    customers.find((c) => c.id === draft.customerId) ?? null;
  const customerBrands = selectedCustomer?.brands ?? [];

  const unpricedMatches = products.filter((product) => {
    if (product.sellingPrice !== null) return false;
    if (product.productGroup !== draft.productGroup) return false;
    if (product.printType !== draft.printType) return false;
    if (
      isCustomGroup &&
      draft.customerId !== "" &&
      product.customerId !== null &&
      product.customerId !== draft.customerId
    ) {
      return false;
    }
    return true;
  });
  const pickedExisting =
    unpricedMatches.find((entry) => entry.id === existingId) ??
    unpricedMatches[0] ??
    null;

  function patchSpec(patch: Partial<QuoteSpecDraft>) {
    onDraft({ ...draft, spec: { ...draft.spec, ...patch } });
  }

  function switchGroup(group: ProductGroup) {
    if (groupsLocked) return;
    const nextPrint: PrintType =
      group === "single_film_pouch"
        ? "silk_screen"
        : draft.printType === "silk_screen"
          ? "rotogravure"
          : draft.printType;
    onDraft({
      ...draft,
      productGroup: group,
      printType: nextPrint,
      primaryQty: defaultQtyFor(group),
      spec: defaultSpecForGroup(group),
    });
  }

  function switchPouchStyle(style: string) {
    const current = uiClosureOf(spec);
    const allowed = allowedClosuresForStyle(style);
    const nextUi = allowed.includes(current)
      ? current
      : defaultUiClosureForStyle(style);
    patchSpec({
      pouchStyle: style,
      ...defaultsForStyleClosure(draft.productGroup, style, nextUi),
    });
  }

  function toggleException(chip: ExceptionChip) {
    const active = noteHas(draft.note, chip.note);
    const patch = active ? chip.off : chip.on;
    const nextSpec = { ...draft.spec };
    if (patch.closure !== undefined) nextSpec.closure = patch.closure;
    if (patch.spoutMm !== undefined) nextSpec.spoutMm = patch.spoutMm;
    if (patch.sealType !== undefined) nextSpec.sealType = patch.sealType;
    if (patch.handleType !== undefined) nextSpec.handleType = patch.handleType;
    if (patch.toggleFeature) {
      nextSpec.features = nextSpec.features.includes(patch.toggleFeature)
        ? nextSpec.features.filter((entry) => entry !== patch.toggleFeature)
        : [...nextSpec.features, patch.toggleFeature];
    }
    onDraft({
      ...draft,
      note: active
        ? noteRemove(draft.note, chip.note)
        : noteAdd(draft.note, chip.note),
      spec: nextSpec,
    });
  }

  function switchPrint(printType: PrintType) {
    if (groupsLocked) return;
    onDraft({
      ...draft,
      printType,
      designFileKey: printType === "no_print" ? "" : draft.designFileKey,
    });
  }

  function addSpecLine() {
    if (draft.primaryName.trim() === "") return;
    const line: QuoteDraftLine = {
      ...emptyQuoteLine(draft.productGroup),
      productName: draft.primaryName.trim(),
      quantity: draft.primaryQty.trim() || defaultQtyFor(draft.productGroup),
      ...draft.spec,
    };
    onDraft({
      ...draft,
      primaryName: "",
      spec: { ...draft.spec, strictSize: false },
      lines: [...draft.lines, line],
    });
  }

  function addExistingLine() {
    if (!pickedExisting) return;
    const entry: QuoteDraftLine = {
      ...emptyQuoteLine(draft.productGroup),
      productId: pickedExisting.id,
      productName: pickedExisting.name,
      quantity: existingQty.trim() || defaultQtyFor(draft.productGroup),
    };
    onDraft({ ...draft, lines: [...draft.lines, entry] });
    setExistingQty(defaultQtyFor(draft.productGroup));
    setPickExistingOpen(false);
  }

  const pouchOptions = QUOTE_POUCH_OPTIONS_BY_GROUP[draft.productGroup] ?? [];
  const needsBottom = needsBottomGusset(spec.pouchStyle);
  const needsSide = needsSideGusset(spec.pouchStyle);
  const layerChips = parseLayerChips(spec.materialSpec);
  const canSubmit =
    !pending &&
    draft.customerId !== "" &&
    (draft.lines.length > 0 || draft.primaryName.trim() !== "");
  const uiClosure = uiClosureOf(spec);
  const closureChips: QuoteChip[] =
    draft.productGroup === "laminated_pouch"
      ? allowedClosuresForStyle(spec.pouchStyle).map((key) => ({
          key,
          label: QUOTE_CLOSURE_CHIP_LABEL[key] ?? key,
          testId: `quote-closure-${key}`,
          active: uiClosure === key,
          onToggle: () =>
            patchSpec({
              ...defaultsForStyleClosure(
                draft.productGroup,
                spec.pouchStyle,
                key,
              ),
            }),
        }))
      : [];
  const chips: QuoteChip[] =
    draft.productGroup === "laminated_roll"
      ? []
      : exceptionChips(draft, toggleException);

  return (
    <Form method="post" className="order-create">
      <input
        type="hidden"
        name="intent"
        value={mode === "edit" ? "update-quote" : "create-quote"}
      />
      {draft.quotationId ? (
        <input type="hidden" name="id" value={draft.quotationId} />
      ) : null}
      {draft.updatedAt ? (
        <input type="hidden" name="updatedAt" value={draft.updatedAt} />
      ) : null}
      <input type="hidden" name="payload" value={buildQuotePayload(draft)} />

      <div className="drawer-form__body quote-v1-stack">
        {alert ? (
          <div
            role="alert"
            className="sales-alert"
            data-testid="quote-form-alert"
          >
            {alert.text}
          </div>
        ) : null}

        <div className="inline-form">
          <label className="inline-row">
            <span className="inline-row__label">Khách hàng</span>
            <InlineField>
              <select
                className="inline-field__select"
                aria-label="Khách hàng xin giá"
                data-testid="quote-customer-select"
                value={draft.customerId}
                onChange={(event) =>
                  onDraft({ ...draft, customerId: event.target.value })
                }
              >
                <option value="">Chọn khách hàng…</option>
                {customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name}
                  </option>
                ))}
              </select>
            </InlineField>
          </label>

          <label className="inline-row">
            <span className="inline-row__label">Thương hiệu</span>
            <InlineField>
              <input
                type="text"
                aria-label="Thương hiệu xin giá"
                data-testid="quote-brand-input"
                className="inline-field__input"
                list={customerBrands.length > 0 ? brandListId : undefined}
                placeholder={
                  isCustomGroup
                    ? "Thương hiệu (bắt buộc)..."
                    : `${labelFor("entity", "brand")}...`
                }
                value={draft.brand}
                onChange={(event) =>
                  onDraft({ ...draft, brand: event.target.value })
                }
              />
            </InlineField>
            {customerBrands.length > 0 ? (
              <datalist id={brandListId}>
                {customerBrands.map((brand) => (
                  <option key={brand} value={brand} />
                ))}
              </datalist>
            ) : null}
          </label>
        </div>

        <div
          className="quote-chips-3"
          role="group"
          aria-label="Nhóm hàng xin giá"
        >
          {QUOTATION_GROUPS.map((group) => (
            <QuoteChipButton
              key={group}
              testId={`quote-group-${group}`}
              active={draft.productGroup === group}
              disabled={groupsLocked && draft.productGroup !== group}
              onClick={() => switchGroup(group)}
            >
              {GROUP_LABEL[group]}
            </QuoteChipButton>
          ))}
        </div>

        {draft.productGroup !== "laminated_roll" ? (
          <>
            <div
              className={`quote-chips-${pouchOptions.length === 4 ? 4 : 3} quote-chips--wrap`}
              role="group"
              aria-label={labelFor("field", "pouch_style")}
            >
              {pouchOptions.map((style) => (
                <QuoteChipButton
                  key={style}
                  testId={`quote-style-${style}`}
                  active={spec.pouchStyle === style}
                  onClick={() => switchPouchStyle(style)}
                >
                  {QUOTE_POUCH_STYLE_LABEL[style] ?? style}
                </QuoteChipButton>
              ))}
            </div>

            <QuoteChipRow
              chips={closureChips}
              label={labelFor("field", "closure")}
            />
          </>
        ) : null}

        <div
          className="quote-chips-4"
          role="group"
          aria-label="Kiểu in xin giá"
        >
          {PRINT_TYPES.map((printType) => (
            <QuoteChipButton
              key={printType}
              testId={`quote-print-${printType}`}
              active={draft.printType === printType}
              disabled={groupsLocked && draft.printType !== printType}
              onClick={() => switchPrint(printType)}
            >
              {PRINT_TYPE_LABEL[printType]}
            </QuoteChipButton>
          ))}
        </div>

        {draft.printType === "rotogravure" ? (
          <div className="quote-roto-block" data-testid="quote-roto-tooling">
            <div className="quote-chips-2">
              <QuoteChipButton
                testId="quote-has-cyl-true"
                active={draft.hasCylinder}
                onClick={() => onDraft({ ...draft, hasCylinder: true })}
              >
                Đã có trục
              </QuoteChipButton>
              <QuoteChipButton
                testId="quote-has-cyl-false"
                active={!draft.hasCylinder}
                onClick={() => onDraft({ ...draft, hasCylinder: false })}
              >
                Chưa có trục
              </QuoteChipButton>
            </div>
            {!draft.hasCylinder ? (
              <label className="inline-row">
                <span className="inline-row__label">Số màu</span>
                <InlineField
                  className="quote-color-count-row"
                  suffix={labelFor("field", "colour_count_suffix")}
                >
                  <input
                    type="number"
                    min={1}
                    step={1}
                    aria-label="Số màu"
                    data-testid="quote-color-count"
                    className="inline-field__input num"
                    placeholder="Số màu"
                    value={draft.colorCount}
                    onChange={(event) =>
                      onDraft({ ...draft, colorCount: event.target.value })
                    }
                  />
                </InlineField>
              </label>
            ) : null}
          </div>
        ) : null}

        <div className="quote-dim-bar">
          <div className="quote-dim-bar__group">
            {draft.productGroup === "laminated_roll" ? (
              <span className="quote-dim-cluster">
                <DimCell
                  label="Cắt"
                  testId="quote-spec-cut-pitch"
                  value={spec.cutPitchMm}
                  onChange={(cutPitchMm) => patchSpec({ cutPitchMm })}
                />
                <DimCell
                  label="Khổ màng"
                  testId="quote-spec-web-width"
                  value={spec.webWidthMm}
                  onChange={(webWidthMm) => patchSpec({ webWidthMm })}
                />
                <DimCell
                  label="TP"
                  testId="quote-spec-finished-width"
                  value={spec.finishedWidthMm}
                  onChange={(finishedWidthMm) => patchSpec({ finishedWidthMm })}
                />
                <span className="sales-hint">
                  mm{" "}
                  {Number(spec.finishedWidthMm) > 0
                    ? `(${Math.floor(Number(spec.webWidthMm) / Number(spec.finishedWidthMm))} làn)`
                    : ""}
                </span>
              </span>
            ) : (
              <span className="quote-dim-cluster">
                <DimCell
                  label="Dài"
                  testId="quote-spec-length"
                  value={spec.lengthMm}
                  onChange={(lengthMm) => patchSpec({ lengthMm })}
                />
                <DimCell
                  label="Rộng"
                  testId="quote-spec-width"
                  value={spec.widthMm}
                  onChange={(widthMm) => patchSpec({ widthMm })}
                />
                {needsBottom ? (
                  <DimCell
                    label="Đáy"
                    testId="quote-spec-bottom-gusset"
                    value={spec.bottomGussetMm}
                    onChange={(bottomGussetMm) => patchSpec({ bottomGussetMm })}
                  />
                ) : null}
                {needsSide ? (
                  <DimCell
                    label="Hông"
                    testId="quote-spec-side-gusset"
                    value={spec.sideGussetMm}
                    onChange={(sideGussetMm) => patchSpec({ sideGussetMm })}
                  />
                ) : null}
                <span className="sales-hint">mm</span>
              </span>
            )}
          </div>
          <span className="quote-sep">│</span>
          <DimCell
            label="Dày"
            testId="quote-spec-thickness"
            value={spec.thicknessMic}
            onChange={(thicknessMic) => patchSpec({ thicknessMic })}
            unit="mic"
          />
        </div>

        <div className="quote-structure-block">
          {draft.productGroup !== "single_film_pouch" ? (
            <div
              className="quote-film-bar"
              role="group"
              aria-label="Cấu trúc màng"
            >
              {LAMINATED_STRUCTURE_LAYERS.map((layer, idx) => (
                <div key={layer.key} className="quote-film-bar__layer">
                  {idx > 0 ? <span className="quote-sep">│</span> : null}
                  {layer.options.map((opt) => {
                    const active = layerChips[layer.key] === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        data-testid={`quote-film-${opt}`}
                        className={`quote-film-chip${active ? " is-on" : ""}`}
                        style={active ? { color: layer.color } : undefined}
                        onClick={() =>
                          patchSpec({
                            materialSpec: toggleLaminatedMaterial(
                              spec.materialSpec,
                              layer.key,
                              opt,
                            ),
                          })
                        }
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          ) : (
            <div
              className="quote-film-bar"
              role="group"
              aria-label="Chất liệu màng đơn"
            >
              {SINGLE_FILM_MATERIALS.map((mat) => (
                <button
                  key={mat}
                  type="button"
                  data-testid={`quote-film-${mat}`}
                  className={`quote-film-chip${spec.materialSpec === mat ? " is-on" : ""}`}
                  style={
                    spec.materialSpec === mat
                      ? { color: "var(--primary)" }
                      : undefined
                  }
                  onClick={() =>
                    patchSpec({
                      materialSpec: spec.materialSpec === mat ? "" : mat,
                    })
                  }
                >
                  {mat}
                </button>
              ))}
            </div>
          )}
          <input
            type="hidden"
            data-testid="quote-spec-material"
            value={spec.materialSpec}
          />
        </div>

        <div className="quote-spec-detail-block">
          <div className="quote-new-line-row">
            <input
              type="text"
              aria-label="Mô tả hoặc tên sản phẩm"
              data-testid="quote-new-name"
              className="quote-title-input quote-new-name-input"
              placeholder={
                draft.lines.length > 0
                  ? "Tên mẫu in tiếp theo…"
                  : "Mô tả sản phẩm…"
              }
              value={draft.primaryName}
              onChange={(event) =>
                onDraft({ ...draft, primaryName: event.target.value })
              }
            />

            <InlineField
              className="quote-new-qty-box"
              suffix={GROUP_UNIT[draft.productGroup]}
            >
              <input
                type="text"
                inputMode={
                  allowsDecimalQuantity(draft.productGroup)
                    ? "decimal"
                    : "numeric"
                }
                aria-label="Số lượng dự kiến"
                data-testid="quote-new-qty"
                className="inline-field__input num"
                placeholder={defaultQtyFor(draft.productGroup)}
                value={formatGroupedInput(
                  draft.primaryQty,
                  allowsDecimalQuantity(draft.productGroup),
                )}
                onChange={(event) =>
                  onDraft({
                    ...draft,
                    primaryQty: parseGroupedInput(
                      event.target.value,
                      allowsDecimalQuantity(draft.productGroup),
                    ),
                  })
                }
              />
            </InlineField>

            <button
              type="button"
              data-testid="quote-add-new-btn"
              className="button button--ghost quote-add-line-btn"
              disabled={draft.primaryName.trim() === ""}
              onClick={addSpecLine}
            >
              + Thêm dòng
            </button>
          </div>
        </div>

        <label>
          <input
            type="checkbox"
            checked={spec.strictSize}
            onChange={(event) =>
              patchSpec({ strictSize: event.target.checked })
            }
          />
          {" Khách chỉ định cứng kích thước"}
        </label>

        {unpricedMatches.length > 0 ? (
          <div className="quote-existing-toggle">
            <button
              type="button"
              className="sales-inline-link"
              data-testid="quote-source-existing"
              onClick={() => setPickExistingOpen((open) => !open)}
            >
              {pickExistingOpen
                ? "Đóng danh sách chưa giá"
                : `Chọn SP danh mục chưa giá (${unpricedMatches.length})`}
            </button>
            {pickExistingOpen ? (
              <div className="order-add">
                <InlineField>
                  <select
                    className="inline-field__select"
                    aria-label="Chọn sản phẩm chưa có giá"
                    data-testid="quote-existing-select"
                    value={pickedExisting?.id ?? ""}
                    onChange={(event) => setExistingId(event.target.value)}
                  >
                    {unpricedMatches.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </InlineField>
                <InlineField>
                  <input
                    type="text"
                    inputMode={
                      allowsDecimalQuantity(draft.productGroup)
                        ? "decimal"
                        : "numeric"
                    }
                    aria-label="Số lượng dòng có sẵn"
                    data-testid="quote-existing-qty"
                    className="inline-field__input num"
                    value={formatGroupedInput(
                      existingQty,
                      allowsDecimalQuantity(draft.productGroup),
                    )}
                    onChange={(event) =>
                      setExistingQty(
                        parseGroupedInput(
                          event.target.value,
                          allowsDecimalQuantity(draft.productGroup),
                        ),
                      )
                    }
                  />
                </InlineField>
                <button
                  type="button"
                  data-testid="quote-add-existing-btn"
                  className="button"
                  disabled={!pickedExisting}
                  onClick={addExistingLine}
                >
                  Thêm
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {draft.lines.length > 0 ? (
          <div className="table-scroll">
            <table className="order-lines" data-testid="quote-added-lines">
              <thead>
                <tr>
                  <th scope="col">{labelFor("entity", "product")}</th>
                  <th scope="col" className="num">
                    {labelFor("field", "quantity")}
                  </th>
                  <th scope="col" className="num">
                    {labelFor("field", "unit_price")}
                  </th>
                  <th scope="col" className="num" style={{ width: 32 }}></th>
                </tr>
              </thead>
              <tbody>
                {draft.lines.map((line, index) => {
                  return (
                    <tr key={line.key} data-testid={`quote-line-item-${index}`}>
                      <td className="order-line__name">
                        <strong>{line.productName}</strong>
                        <label>
                          <input
                            type="checkbox"
                            checked={line.strictSize}
                            onChange={(event) => {
                              const strictSize = event.target.checked;
                              onDraft({
                                ...draft,
                                lines: draft.lines.map((entry) =>
                                  entry.key === line.key
                                    ? { ...entry, strictSize }
                                    : entry,
                                ),
                              });
                            }}
                          />
                          {" Khách chỉ định cứng kích thước"}
                        </label>
                      </td>
                      <td className="num">
                        {Number(line.quantity) > 0
                          ? quoteQtyLabel(
                              Number(line.quantity) || 0,
                              draft.productGroup,
                            )
                          : "Chưa có SL"}
                      </td>
                      <td className="num">
                        <span className="sales-hint">
                          {labelFor("quotation_state", "line_awaits_price")}
                        </span>
                      </td>
                      <td className="num">
                        <button
                          type="button"
                          className="order-line-remove"
                          aria-label="Xóa dòng xin giá"
                          onClick={() =>
                            onDraft({
                              ...draft,
                              lines: draft.lines.filter(
                                (_, at) => at !== index,
                              ),
                            })
                          }
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}

        {chips.length > 0 ? (
          <QuoteChipRow
            chips={chips}
            label={labelFor("field", "exception_chips")}
          />
        ) : null}

        <div className="quote-media-split">
          <div className="quote-media-left">
            <MediaThumb
              printType={draft.printType}
              designFileKey={draft.designFileKey}
              editable
              onDesignChange={(key) =>
                onDraft({ ...draft, designFileKey: key })
              }
            />
          </div>

          <label className="field">
            <span className="field__label">Ghi chú xin giá</span>
            <textarea
              aria-label="Ghi chú xin giá"
              data-testid="quote-note-input"
              className="quote-note-box"
              rows={5}
              placeholder="Ghi chú thêm (số màu in, số lượng khách cần, yêu cầu giao hàng...)"
              value={draft.note}
              onChange={(event) =>
                onDraft({ ...draft, note: event.target.value })
              }
            />
          </label>
        </div>
      </div>

      <div className="drawer-footer">
        <button
          type="button"
          className="button button--ghost"
          onClick={onCancel}
          disabled={pending}
        >
          {labelFor("action", "cancel")}
        </button>
        <button
          type="submit"
          data-testid="quote-form-submit"
          className="button button--primary"
          disabled={!canSubmit}
        >
          {mode === "edit"
            ? labelFor("action", "save")
            : labelFor("action", "submit_quotation")}
        </button>
      </div>
    </Form>
  );
}
