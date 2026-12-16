import { Form } from "react-router";

import type { PartnerRow } from "../../model/partner.ts";
import {
  PRINT_TOOL_LOCATIONS,
  PRINT_TOOL_PRODUCT_LIMIT,
  type PrintToolRow,
} from "../../model/print-tool.ts";
import { DrawerFooter, InlineField } from "../../../platform/public.ts";
import { LABEL, PRINT_TOOL_LOCATION_LABEL, TERM } from "../labels.ts";

export function printToolCustomers(
  partners: PartnerRow[],
  currentId: string | null,
): PartnerRow[] {
  return partners.filter(
    (partner) => partner.customer !== null || partner.id === currentId,
  );
}

export function PrintToolViewDrawer({
  tool,
  partners,
  canEdit,
  onEdit,
}: {
  tool: PrintToolRow;
  partners: PartnerRow[];
  canEdit: boolean;
  onEdit: () => void;
}) {
  const customer = partners.find((partner) => partner.id === tool.partnerId);

  return (
    <div className="drawer-view">
      <div className="drawer-view__body">
        <dl className="catalog-spec-grid">
          <dt>{TERM.print_tool_location}</dt>
          <dd>{PRINT_TOOL_LOCATION_LABEL[tool.location]}</dd>
          <dt>{TERM.product_name}</dt>
          <dd>{tool.product}</dd>
          <dt>{LABEL.customer}</dt>
          <dd>{customer ? customer.name : "—"}</dd>
          <dt>{TERM.print_tool_code}</dt>
          <dd>
            <code className="code">{tool.code}</code>
          </dd>
        </dl>
      </div>

      {canEdit ? (
        <div className="drawer-footer">
          <button
            type="button"
            className="button button--primary"
            onClick={onEdit}
            data-testid="edit-print-tool"
          >
            Sửa
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function PrintToolForm({
  scope,
  intent,
  tool,
  customers,
  onCancel,
}: {
  scope: string;
  intent: "create_print_tool" | "update_print_tool";
  tool: PrintToolRow | null;
  customers: PartnerRow[];
  onCancel?: () => void;
}) {
  const creating = tool === null;
  const customerRequired = tool === null || tool.partnerId !== null;

  return (
    <Form method="post" className="partner-drawer-form" data-testid={scope}>
      <input type="hidden" name="intent" value={intent} />
      {tool === null ? null : <input type="hidden" name="id" value={tool.id} />}
      {tool === null ? null : (
        <input type="hidden" name="updatedAt" value={tool.updatedAt} />
      )}
      <div className="drawer-form__body">
        <div className="inline-form">
          <label className="inline-row" htmlFor={`${scope}-code`}>
            <span className="inline-row__label">{TERM.print_tool_code}</span>
            <InlineField>
              <input
                className="inline-field__input"
                type="text"
                id={`${scope}-code`}
                name="code"
                required
                pattern="[A-Za-z0-9_\-]{1,32}"
                maxLength={32}
                defaultValue={tool?.code ?? ""}
                placeholder={`${TERM.print_tool_code} (vd: G401-0806)...`}
                aria-label={TERM.print_tool_code}
                data-testid={`${scope}-code`}
              />
            </InlineField>
          </label>

          <label className="inline-row" htmlFor={`${scope}-product`}>
            <span className="inline-row__label">{TERM.product_name}</span>
            <InlineField>
              <input
                className="inline-field__input"
                type="text"
                id={`${scope}-product`}
                name="product"
                required
                maxLength={PRINT_TOOL_PRODUCT_LIMIT}
                defaultValue={tool?.product ?? ""}
                placeholder={`${TERM.product_name}...`}
                aria-label={TERM.product_name}
                data-testid={`${scope}-product`}
              />
            </InlineField>
          </label>

          <label className="inline-row" htmlFor={`${scope}-customer`}>
            <span className="inline-row__label">{LABEL.customer}</span>
            <InlineField>
              <select
                className="inline-field__select"
                id={`${scope}-customer`}
                name="partnerId"
                defaultValue={tool?.partnerId ?? ""}
                required={customerRequired}
                aria-label={LABEL.customer}
                data-testid={`${scope}-customer`}
              >
                <option value="">{LABEL.customer}…</option>
                {customers.map((partner) => (
                  <option key={partner.id} value={partner.id}>
                    {partner.name}
                  </option>
                ))}
              </select>
            </InlineField>
          </label>

          <label className="inline-row" htmlFor={`${scope}-location`}>
            <span className="inline-row__label">
              {TERM.print_tool_location}
            </span>
            <InlineField>
              <select
                className="inline-field__select"
                id={`${scope}-location`}
                name="location"
                defaultValue={tool?.location ?? ""}
                required
                aria-label={TERM.print_tool_location}
                data-testid={`${scope}-location`}
              >
                <option value="">{TERM.print_tool_location}…</option>
                {PRINT_TOOL_LOCATIONS.map((code) => (
                  <option key={code} value={code}>
                    {PRINT_TOOL_LOCATION_LABEL[code]}
                  </option>
                ))}
              </select>
            </InlineField>
          </label>
        </div>
      </div>

      <DrawerFooter
        onCancel={onCancel}
        submitLabel={creating ? TERM.create_print_tool : TERM.save}
        submitTestId={creating ? "create-print-tool-submit" : "save-print-tool"}
      />
    </Form>
  );
}
