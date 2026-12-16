import { useState } from "react";

import { labelFor } from "../../../../labels/index.ts";
import {
  formatGroupedInput,
  parseGroupedInput,
} from "../../../platform/public.ts";
import { Drawer, InlineField } from "../../../platform/public.ts";
import type { FilmBuyer } from "../../../cash/public.ts";
import type { MaterialOption, PartyOption } from "../types.ts";
import type { MoneyCommand } from "../commands.ts";
import { formatDong } from "../labels.ts";
import {
  AmountBox,
  ChoiceButtons,
  ComposeShell,
  NoteInput,
  Picker,
} from "../compose/choices.tsx";
import { FilmPurchaseBody, ErrorStrip } from "./FilmTradeForms.tsx";

type FormProps = {
  submitting: boolean;
  error: string | null;
  onClose: () => void;
};

export function OutputBody({
  materials,
  submitting,
  error,
  onClose,
}: FormProps & { materials: readonly MaterialOption[] }) {
  const [materialId, setMaterialId] = useState(materials[0]?.id ?? "");
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const command: MoneyCommand | null =
    materialId === "" || quantity.trim() === ""
      ? null
      : {
          kind: "record-blowing-output",
          materialId,
          quantity: quantity.trim(),
          note: note.trim() || null,
        };
  return (
    <ComposeShell
      command={command}
      disabled={submitting}
      label={labelFor("action", "record_blowing_output")}
      onClose={onClose}
    >
      <ErrorStrip error={error} />
      <Picker
        label={labelFor("entity", "material")}
        testId="blowing-output-material"
        value={materialId}
        options={materials.map((material) => ({
          id: material.id,
          label: `${material.code} · ${material.name}`,
        }))}
        onChange={setMaterialId}
      />
      <InlineField>
        <input
          className="inline-field__input num"
          inputMode="decimal"
          aria-label={labelFor("field", "blowing_output")}
          data-testid="blowing-output-quantity"
          placeholder="0"
          value={formatGroupedInput(quantity, true)}
          onChange={(event) =>
            setQuantity(parseGroupedInput(event.target.value, true))
          }
        />
      </InlineField>
      <NoteInput value={note} onChange={setNote} testId="blowing-output-note" />
    </ComposeShell>
  );
}

export function FilmSaleBody({
  materials,
  parties,
  submitting,
  error,
  onClose,
}: FormProps & {
  materials: readonly MaterialOption[];
  parties: readonly PartyOption[];
}) {
  const [seller, setSeller] = useState<FilmBuyer>("van_phat");
  const [customerId, setCustomerId] = useState("");
  const [materialId, setMaterialId] = useState(materials[0]?.id ?? "");
  const [quantity, setQuantity] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [note, setNote] = useState("");
  const price = Number(unitPrice);
  const command: MoneyCommand | null =
    materialId === "" ||
    quantity.trim() === "" ||
    !Number.isInteger(price) ||
    price <= 0 ||
    (seller === "tue_nhi" && customerId === "")
      ? null
      : {
          kind: "create-film-sale",
          buyer: seller,
          seller,
          partnerId: customerId === "" ? null : customerId,
          customerId: customerId === "" ? null : customerId,
          materialId,
          quantity: quantity.trim(),
          unitPrice: price,
          note: note.trim() || null,
        };
  return (
    <ComposeShell
      command={command}
      disabled={submitting}
      label={labelFor("action", "create_film_sale")}
      onClose={onClose}
    >
      <ErrorStrip error={error} />
      <ChoiceButtons
        label={labelFor("field", "film_seller")}
        testId="blowing-sale-buyer"
        value={seller}
        options={[
          { id: "van_phat", label: labelFor("film_sale_buyer", "van_phat") },
          { id: "tue_nhi", label: labelFor("film_sale_buyer", "tue_nhi") },
        ]}
        onChange={(next) => {
          setSeller(next);
        }}
      />
      <Picker
        label={labelFor("entity", "partner")}
        testId="blowing-sale-partner"
        value={customerId}
        options={[
          ...(seller === "van_phat"
            ? [{ id: "", label: "Vạn Phát (nội bộ)" }]
            : []),
          ...parties.map((party) => ({
            id: party.id,
            label: `${party.code} · ${party.name}`,
          })),
        ]}
        onChange={setCustomerId}
      />
      <Picker
        label={labelFor("entity", "material")}
        testId="blowing-sale-material"
        value={materialId}
        options={materials.map((material) => ({
          id: material.id,
          label: `${material.code} · ${material.name}`,
        }))}
        onChange={setMaterialId}
      />
      <InlineField>
        <input
          className="inline-field__input num"
          inputMode="decimal"
          aria-label={labelFor("field", "quantity")}
          data-testid="blowing-sale-quantity"
          placeholder="0"
          value={formatGroupedInput(quantity, true)}
          onChange={(event) =>
            setQuantity(parseGroupedInput(event.target.value, true))
          }
        />
      </InlineField>
      <AmountBox
        label={labelFor("field", "unit_price")}
        value={unitPrice}
        onChange={setUnitPrice}
        testId="blowing-sale-price"
      />
      <NoteInput value={note} onChange={setNote} testId="blowing-sale-note" />
    </ComposeShell>
  );
}

export type BlowingDocumentKind = "sale" | "purchase" | "output";

export function BlowingDocumentDrawer({
  kind,
  materials,
  parties,
  submitting,
  error,
  onKindChange,
  onClose,
}: FormProps & {
  kind: BlowingDocumentKind;
  materials: readonly MaterialOption[];
  parties: readonly PartyOption[];
  onKindChange: (next: BlowingDocumentKind) => void;
}) {
  return (
    <Drawer isOpen title="Tạo chứng từ" onClose={onClose}>
      <div className="seg-group" role="tablist" aria-label="Loại chứng từ">
        <button
          type="button"
          role="tab"
          className="seg-btn"
          aria-selected={kind === "sale"}
          data-testid="blowing-doc-kind-sale"
          onClick={() => onKindChange("sale")}
        >
          {labelFor("action", "create_film_sale")}
        </button>
        <button
          type="button"
          role="tab"
          className="seg-btn"
          aria-selected={kind === "purchase"}
          data-testid="blowing-doc-kind-purchase"
          onClick={() => onKindChange("purchase")}
        >
          {labelFor("action", "record_film_purchase")}
        </button>
        <button
          type="button"
          role="tab"
          className="seg-btn"
          aria-selected={kind === "output"}
          data-testid="blowing-doc-kind-output"
          onClick={() => onKindChange("output")}
        >
          {labelFor("action", "record_blowing_output")}
        </button>
      </div>
      {kind === "sale" ? (
        <FilmSaleBody
          materials={materials}
          parties={parties}
          submitting={submitting}
          error={error}
          onClose={onClose}
        />
      ) : kind === "purchase" ? (
        <FilmPurchaseBody
          materials={materials}
          parties={parties}
          submitting={submitting}
          error={error}
          onClose={onClose}
        />
      ) : (
        <OutputBody
          materials={materials}
          submitting={submitting}
          error={error}
          onClose={onClose}
        />
      )}
    </Drawer>
  );
}

export function CloseMonthForm({
  month,
  revenue,
  cost,
  submitting,
  error,
  onClose,
}: FormProps & { month: string; revenue: number; cost: number }) {
  const command: MoneyCommand = { kind: "close-blowing-month", month };
  return (
    <Drawer
      isOpen
      title={labelFor("action", "close_blowing_month")}
      onClose={onClose}
    >
      <ComposeShell
        command={command}
        disabled={submitting}
        label={labelFor("action", "close_blowing_month")}
        onClose={onClose}
      >
        <ErrorStrip error={error} />
        <dl className="money-spec-grid">
          <div className="money-spec-item">
            <dt>Doanh thu</dt>
            <dd className="num-tabular">{formatDong(revenue)}</dd>
          </div>
          <div className="money-spec-item">
            <dt>Chi phí</dt>
            <dd className="num-tabular">{formatDong(cost)}</dd>
          </div>
          <div className="money-spec-item">
            <dt>{labelFor("accounting_unit", "unit_result")}</dt>
            <dd className="num-tabular">{formatDong(revenue - cost)}</dd>
          </div>
        </dl>
        <p className="strip">
          Kết sổ sẽ khóa chứng từ Máy thổi trong tháng {month}.
        </p>
      </ComposeShell>
    </Drawer>
  );
}
