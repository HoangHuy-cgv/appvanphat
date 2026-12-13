import { useState } from "react";

import { labelFor } from "../../../labels/index.ts";
import {
  apiFetch,
  CatalogTable,
  Drawer,
  ExportCsvButton,
  formatDong,
  formatGroupedInput,
  formatNumber,
  formatTableMoney,
  InlineField,
  Pagination,
  parseGroupedInput,
  SmartDate,
  tryReadJson,
  useTablePage,
  type CsvColumn,
  pillClassName,
} from "../../platform/public.ts";
import { isOneOf, STOCK_WAREHOUSES } from "../../supply/public.ts";
import type { ScrapSaleView } from "./shapes.ts";
import { stockErrorLabel } from "./StockCardDrawer.tsx";

type ScrapMaterial = {
  id: string;
  code: string;
  name: string;
  group: string | null;
  unit: string | null;
  status: string;
};

const ACCOUNTS = ["sacom", "acb", "vietcom", "cash"] as const;

export function ScrapSaleExport({ sales }: { sales: ScrapSaleView[] }) {
  return (
    <ExportCsvButton
      testId="export-scrap-csv"
      filename="ban-phe-lieu.csv"
      rows={sales}
      columns={
        [
          {
            header: labelFor("field", "date"),
            value: (row) => row.createdAt.slice(0, 10),
          },
          {
            header: labelFor("field", "warehouse"),
            value: (row) => labelFor("accounting_unit", row.warehouse),
          },
          {
            header: labelFor("field", "stock_item"),
            value: (row) => row.materialName,
          },
          {
            header: labelFor("field", "quantity"),
            value: (row) => row.quantity,
          },
          { header: labelFor("field", "amount"), value: (row) => row.amount },
          {
            header: labelFor("field", "scrap_stock_code"),
            value: (row) => row.stockCode,
          },
          {
            header: labelFor("field", "scrap_voucher_code"),
            value: (row) => row.voucherCode,
          },
          {
            header: labelFor("field", "status"),
            value: (row) => labelFor("cash_voucher_state", row.state),
          },
        ] satisfies CsvColumn<ScrapSaleView>[]
      }
    />
  );
}

export function ScrapSalePanel({
  sales,
  canSell,
  defaultWarehouse = "van_phat",
  bare = false,
  openerRef,
  onChanged,
}: {
  sales: ScrapSaleView[];
  canSell: boolean;
  defaultWarehouse?: "van_phat" | "blowing_machine";
  bare?: boolean;
  openerRef?: { current: (() => void) | null };
  onChanged: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [viewId, setViewId] = useState<string | null>(null);
  const [materials, setMaterials] = useState<ScrapMaterial[]>([]);
  const [warehouse, setWarehouse] = useState<"van_phat" | "blowing_machine">(
    defaultWarehouse,
  );
  const [materialId, setMaterialId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [amount, setAmount] = useState("");
  const [account, setAccount] = useState<string>("cash");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const view = sales.find((entry) => entry.id === viewId) ?? null;
  const page = useTablePage(sales.length, `scrap:${defaultWarehouse}`);
  const visible = sales.slice(page.start, page.start + page.pageSize);

  if (openerRef !== undefined) openerRef.current = openCreate;

  async function openCreate(): Promise<void> {
    setError(null);
    setSaved(false);
    setConfirmingCancel(false);
    setReason("");
    const response = await apiFetch("/api/catalog/materials?active=true");
    const body = await tryReadJson<{ materials?: ScrapMaterial[] }>(response);
    const options = (body?.materials ?? []).filter(
      (material) =>
        material.group === "scrap" &&
        material.unit === "kg" &&
        material.status !== "inactive",
    );
    setMaterials(options);
    if (options.length > 0 && options[0] !== undefined)
      setMaterialId(options[0].id);
    setWarehouse(defaultWarehouse);
    setQuantity("");
    setAmount("");
    setAccount("cash");
    setNote("");
    setViewId(null);
    setOpen(true);
  }

  function close(): void {
    setOpen(false);
    setViewId(null);
    setConfirmingCancel(false);
    setError(null);
  }

  async function submit(): Promise<void> {
    setPending(true);
    setError(null);
    const response = await apiFetch("/api/inventory/scrap-sales", {
      method: "POST",
      json: {
        materialId: materialId === "" ? undefined : materialId,
        warehouse,
        quantity: quantity.trim() === "" ? undefined : quantity.trim(),
        amount: amount.trim() === "" ? undefined : amount.trim(),
        account,
        note: note.trim() === "" ? undefined : note.trim(),
      },
    });
    const body = await tryReadJson<{ error?: string }>(response);
    if (!response.ok) {
      setError(body?.error ?? "unknown_error");
      setPending(false);
      return;
    }
    setPending(false);
    setSaved(true);
    await onChanged();
  }

  async function confirmCancel(): Promise<void> {
    if (view === null) return;
    if (reason.trim() === "") {
      setError("missing_reason");
      return;
    }
    setPending(true);
    setError(null);
    const response = await apiFetch(
      `/api/inventory/scrap-sales/${view.id}/cancel`,
      {
        method: "POST",
        json: { reason: reason.trim() },
      },
    );
    const body = await tryReadJson<{ error?: string }>(response);
    if (!response.ok) {
      setError(body?.error ?? "unknown_error");
      setPending(false);
      return;
    }
    setPending(false);
    setConfirmingCancel(false);
    await onChanged();
  }

  return (
    <section
      className="catalog-section"
      aria-label={labelFor("field", "scrap_sale")}
    >
      {bare ? null : (
        <div className="catalog-toolbar">
          <h2 className="catalog-section__title">
            {labelFor("field", "scrap_sale")}
          </h2>
          {canSell ? (
            <button
              type="button"
              className="button button--primary"
              data-testid="inventory-scrap-open"
              onClick={() => void openCreate()}
            >
              {labelFor("field", "scrap_sale")}
            </button>
          ) : null}
          <ScrapSaleExport sales={sales} />
        </div>
      )}
      <CatalogTable
        testId="inventory-scrap-table"
        wrapRef={page.wrapRef}
        padY={page.padY}
        total={sales.length}
        colgroup={
          <colgroup>
            <col style={{ width: "10%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "20%" }} />
            <col style={{ width: "10%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "12%" }} />
          </colgroup>
        }
        headers={[
          <th scope="col" key="date">
            {labelFor("field", "date")}
          </th>,
          <th scope="col" key="warehouse">
            {labelFor("field", "warehouse")}
          </th>,
          <th scope="col" key="stock-item">
            {labelFor("field", "stock_item")}
          </th>,
          <th scope="col" key="quantity" className="num">
            {labelFor("field", "quantity")}
          </th>,
          <th scope="col" key="amount" className="num">
            {labelFor("field", "amount")}
          </th>,
          <th scope="col" key="scrap-stock-code">
            {labelFor("field", "scrap_stock_code")}
          </th>,
          <th scope="col" key="scrap-voucher-code">
            {labelFor("field", "scrap_voucher_code")}
          </th>,
          <th scope="col" key="status" className="center">
            {labelFor("field", "status")}
          </th>,
        ]}
      >
        {visible.map((row) => (
          <tr
            key={row.id}
            className="catalog-table__row"
            data-testid={`inventory-scrap-row-${row.id}`}
            onClick={() => {
              setViewId(row.id);
              setConfirmingCancel(false);
              setError(null);
              setOpen(true);
            }}
          >
            <td className="cell-muted">
              <SmartDate at={row.createdAt} />
            </td>
            <td>{labelFor("accounting_unit", row.warehouse)}</td>
            <td className="cell-primary" title={row.materialName}>
              {row.materialName}
            </td>
            <td className="num">{formatNumber(row.quantity)} kg</td>
            <td className="num">
              {formatTableMoney(row.amount) ?? (
                <span className="cell-faint">—</span>
              )}
            </td>
            <td>{row.stockCode}</td>
            <td>{row.voucherCode}</td>
            <td className="center">
              <span className={pillClassName(row.state)}>
                {labelFor("cash_voucher_state", row.state)}
              </span>
            </td>
          </tr>
        ))}
      </CatalogTable>
      <Pagination
        safePage={page.safePage}
        pageCount={page.pageCount}
        pageItems={page.pageItems}
        onPageChange={page.setPage}
        testId="inventory-scrap-pagination"
      />
      {open ? (
        <Drawer
          isOpen
          title={
            view === null ? labelFor("field", "scrap_sale") : view.materialName
          }
          onClose={close}
        >
          <div className="drawer-view">
            {error === null ? null : (
              <p className="strip strip--danger" role="alert">
                {stockErrorLabel(error)}
              </p>
            )}
            {saved ? (
              <p
                className="strip strip--success"
                role="status"
                data-testid="inventory-scrap-success"
              >
                {labelFor("refusal", "stock_count_saved")}
              </p>
            ) : null}
            {view === null ? (
              <div
                className="drawer-form__body"
                data-testid="inventory-scrap-form"
              >
                <div className="inline-form">
                  <label className="inline-row">
                    <span className="inline-row__label">
                      {labelFor("field", "warehouse")}
                    </span>
                    <InlineField>
                      <select
                        className="inline-field__select"
                        data-testid="inventory-scrap-warehouse"
                        value={warehouse}
                        onChange={(event) => {
                          const next = event.target.value;
                          setWarehouse(
                            isOneOf(STOCK_WAREHOUSES, next) ? next : "van_phat",
                          );
                        }}
                        disabled={pending}
                      >
                        <option value="van_phat">
                          {labelFor("accounting_unit", "van_phat")}
                        </option>
                        <option value="blowing_machine">
                          {labelFor("accounting_unit", "blowing_machine")}
                        </option>
                      </select>
                    </InlineField>
                  </label>
                  <label className="inline-row">
                    <span className="inline-row__label">
                      {labelFor("field", "stock_item")}
                    </span>
                    <InlineField>
                      <select
                        className="inline-field__select"
                        data-testid="inventory-scrap-material"
                        value={materialId}
                        onChange={(event) => setMaterialId(event.target.value)}
                        disabled={pending}
                      >
                        {materials.map((material) => (
                          <option key={material.id} value={material.id}>
                            {material.name}
                          </option>
                        ))}
                      </select>
                    </InlineField>
                  </label>
                  <label className="inline-row">
                    <span className="inline-row__label">
                      {labelFor("field", "quantity")}
                    </span>
                    <InlineField suffix="kg">
                      <input
                        className="inline-field__input num"
                        inputMode="decimal"
                        data-testid="inventory-scrap-quantity"
                        value={formatGroupedInput(quantity, true)}
                        onChange={(event) =>
                          setQuantity(
                            parseGroupedInput(event.target.value, true),
                          )
                        }
                        disabled={pending}
                      />
                    </InlineField>
                  </label>
                  <label className="inline-row">
                    <span className="inline-row__label">
                      {labelFor("field", "amount")}
                    </span>
                    <InlineField suffix="đ">
                      <input
                        className="inline-field__input num"
                        inputMode="numeric"
                        data-testid="inventory-scrap-amount"
                        value={formatGroupedInput(amount, false)}
                        onChange={(event) =>
                          setAmount(
                            parseGroupedInput(event.target.value, false),
                          )
                        }
                        disabled={pending}
                      />
                    </InlineField>
                  </label>
                  <label className="inline-row">
                    <span className="inline-row__label">
                      {labelFor("field", "account")}
                    </span>
                    <InlineField>
                      <select
                        className="inline-field__select"
                        data-testid="inventory-scrap-account"
                        value={account}
                        onChange={(event) => setAccount(event.target.value)}
                        disabled={pending}
                      >
                        {ACCOUNTS.map((item) => (
                          <option key={item} value={item}>
                            {labelFor("account", item)}
                          </option>
                        ))}
                      </select>
                    </InlineField>
                  </label>
                  <label className="inline-row">
                    <span className="inline-row__label">
                      {labelFor("field", "note")}
                    </span>
                    <InlineField>
                      <input
                        className="inline-field__input"
                        data-testid="inventory-scrap-note"
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        disabled={pending}
                      />
                    </InlineField>
                  </label>
                </div>
                <div className="drawer-footer">
                  <button
                    type="button"
                    className="button button--primary"
                    data-testid="inventory-scrap-submit"
                    onClick={() => void submit()}
                    disabled={pending}
                  >
                    {labelFor("action", "record_scrap_sale")}
                  </button>
                </div>
              </div>
            ) : (
              <div
                className="drawer-view__body"
                data-testid="inventory-scrap-view"
              >
                <dl className="money-spec-grid">
                  <div className="money-spec-item">
                    <dt>{labelFor("field", "scrap_stock_code")}</dt>
                    <dd>{view.stockCode}</dd>
                  </div>
                  <div className="money-spec-item">
                    <dt>{labelFor("field", "scrap_voucher_code")}</dt>
                    <dd>{view.voucherCode}</dd>
                  </div>
                  <div className="money-spec-item">
                    <dt>{labelFor("field", "quantity")}</dt>
                    <dd className="num-tabular">
                      {formatNumber(view.quantity)} kg
                    </dd>
                  </div>
                  <div className="money-spec-item">
                    <dt>{labelFor("field", "amount")}</dt>
                    <dd className="num-tabular">{formatDong(view.amount)}</dd>
                  </div>
                  <div className="money-spec-item">
                    <dt>{labelFor("field", "status")}</dt>
                    <dd>
                      {view.state === "posted"
                        ? labelFor("cash_voucher_state", "posted")
                        : labelFor("cash_voucher_state", "cancel")}
                    </dd>
                  </div>
                  {view.cancelReason === null ? null : (
                    <div className="money-spec-item">
                      <dt>{labelFor("field", "cancel_reason")}</dt>
                      <dd>{view.cancelReason}</dd>
                    </div>
                  )}
                </dl>
                {view.state === "posted" ? (
                  confirmingCancel ? (
                    <div className="drawer-form__body">
                      <label className="inline-row">
                        <span className="inline-row__label">
                          {labelFor("field", "cancel_reason")}
                        </span>
                        <InlineField>
                          <input
                            className="inline-field__input"
                            data-testid="inventory-scrap-cancel-reason"
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            disabled={pending}
                          />
                        </InlineField>
                      </label>
                      <div className="drawer-footer">
                        <button
                          type="button"
                          className="button button--ghost"
                          onClick={() => setConfirmingCancel(false)}
                          disabled={pending}
                        >
                          {labelFor("action", "cancel")}
                        </button>
                        <button
                          type="button"
                          className="button button--danger"
                          data-testid="inventory-scrap-cancel-submit"
                          onClick={() => void confirmCancel()}
                          disabled={pending}
                        >
                          {labelFor("action", "cancel_voucher")}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="drawer-footer">
                      <button
                        type="button"
                        className="button button--danger"
                        data-testid="inventory-scrap-cancel-open"
                        onClick={() => {
                          setReason("");
                          setError(null);
                          setConfirmingCancel(true);
                        }}
                      >
                        {labelFor("action", "cancel_voucher")}
                      </button>
                    </div>
                  )
                ) : null}
              </div>
            )}
          </div>
        </Drawer>
      ) : null}
    </section>
  );
}
