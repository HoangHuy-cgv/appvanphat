import { Form } from "react-router";

import type { PartnerRow } from "../../model/partner.ts";
import { labelFor } from "../../../../labels/index.ts";
import { SUPPLIER_KIND_LABEL, TERM } from "../labels.ts";
import {
  PARTNER_LIST_LABEL,
  partnerListClass,
  partnerTermsLabel,
} from "./list.ts";

export function PartnerViewDrawer({
  partner,
  salespeople,
  canEdit,
  canDeactivate,
  redactSupplier = false,
  onEdit,
}: {
  partner: PartnerRow;
  salespeople: { id: string; name: string }[];
  canEdit: boolean;
  canDeactivate: boolean;
  redactSupplier?: boolean;
  onEdit: () => void;
}) {
  const salesperson = salespeople.find(
    (p) => p.id === partner.customer?.salespersonId,
  );
  const listClass = partnerListClass(partner);

  return (
    <div className="drawer-view">
      <div className="drawer-view__body">
        <div className="catalog-spec-tiers">
          <dl className="catalog-spec-grid">
            {partner.contactName ? (
              <>
                <dt>{TERM.contact_name}</dt>
                <dd>{partner.contactName}</dd>
              </>
            ) : null}
            {partner.contactPhone ? (
              <>
                <dt>Điện thoại</dt>
                <dd className="num">{partner.contactPhone}</dd>
              </>
            ) : null}
            <dt>Điều khoản</dt>
            <dd>{partnerTermsLabel(partner)}</dd>
            {partner.customer ? (
              <>
                <dt>Phụ trách</dt>
                <dd>{salesperson ? salesperson.name : "—"}</dd>
              </>
            ) : null}
            {partner.shippingAddress ? (
              <>
                <dt>Địa chỉ giao</dt>
                <dd>{partner.shippingAddress}</dd>
              </>
            ) : null}
            {partner.customer && partner.brands.length > 0 ? (
              <>
                <dt>{labelFor("entity", "brand")}</dt>
                <dd>{partner.brands.join(", ")}</dd>
              </>
            ) : null}
          </dl>

          <hr className="catalog-spec-divider" />

          <dl className="catalog-spec-grid">
            {partner.taxCode ? (
              <>
                <dt>{labelFor("field", "tax_code")}</dt>
                <dd className="num">{partner.taxCode}</dd>
              </>
            ) : null}
            <dt>{labelFor("field", "partner_class")}</dt>
            <dd>
              {listClass === "none" ? "—" : PARTNER_LIST_LABEL[listClass]}
            </dd>
            {!redactSupplier && partner.supplier ? (
              <>
                <dt>{labelFor("field", "partner_kind")}</dt>
                <dd>{SUPPLIER_KIND_LABEL[partner.supplier.kind]}</dd>
              </>
            ) : null}
          </dl>
        </div>
      </div>

      {(canDeactivate && partner.status === "active") || canEdit ? (
        <div className="drawer-footer drawer-footer--between">
          <div>
            {canDeactivate && partner.status === "active" ? (
              <Form method="post" data-testid="deactivate-partner-form">
                <input type="hidden" name="intent" value="deactivate_partner" />
                <input type="hidden" name="id" value={partner.id} />
                <button
                  className="button button--danger"
                  type="submit"
                  aria-label={TERM.deactivate_partner}
                  title={TERM.deactivate_partner}
                  data-testid="deactivate-partner"
                >
                  {TERM.deactivate_partner}
                </button>
              </Form>
            ) : null}
          </div>
          {canEdit ? (
            <div className="drawer-footer__actions">
              <button
                type="button"
                className="button button--primary"
                onClick={onEdit}
              >
                Sửa
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
