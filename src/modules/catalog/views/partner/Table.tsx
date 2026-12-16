import type { RefObject } from "react";

import { rolesOf, type PartnerRow } from "../../model/partner.ts";
import { labelFor } from "../../../../labels/index.ts";
import { CatalogTable } from "../../../platform/public.ts";
import { LABEL } from "../labels.ts";
import {
  PARTNER_LIST_LABEL,
  partnerListClass,
  partnerTermsLabel,
} from "./list.ts";

export function PartnerTable({
  partners,
  total,
  salespeople,
  wrapRef,
  padY,
  onSelect,
}: {
  partners: PartnerRow[];
  total: number;
  salespeople: { id: string; name: string }[];
  wrapRef: RefObject<HTMLDivElement | null>;
  padY: number;
  onSelect: (partner: PartnerRow) => void;
}) {
  return (
    <CatalogTable
      testId="partner-list"
      wrapRef={wrapRef}
      padY={padY}
      total={total}
      label="Danh sách đối tác"
      headers={[
        <th scope="col" key="partner">
          {LABEL.partner}
        </th>,
        <th scope="col" key="partner-class">
          {labelFor("field", "partner_class")}
        </th>,
        <th scope="col" key="terms">
          Điều khoản
        </th>,
        <th scope="col" key="salesperson">
          Phụ trách
        </th>,
      ]}
      colgroup={
        <colgroup>
          <col style={{ width: "40%" }} />
          <col style={{ width: "20%" }} />
          <col style={{ width: "18%" }} />
          <col style={{ width: "22%" }} />
        </colgroup>
      }
    >
      {partners.map((partner) => {
        const roles = rolesOf(partner);
        const salesperson = salespeople.find(
          (person) => person.id === partner.customer?.salespersonId,
        );
        const listClass = partnerListClass(partner);
        const termsLabel = partnerTermsLabel(partner);
        return (
          <tr
            key={partner.id}
            className="catalog-table__row"
            data-testid="partner-row"
            data-partner-code={partner.code}
            data-partner-id={partner.id}
            data-partner-roles={roles.join(",")}
            data-partner-status={partner.status}
            onClick={() => onSelect(partner)}
          >
            <td title={partner.name}>
              <span className="cell-primary">{partner.name}</span>
            </td>
            <td>
              {listClass === "none" ? (
                <span className="cell-faint">—</span>
              ) : (
                PARTNER_LIST_LABEL[listClass]
              )}
            </td>
            <td title={termsLabel === "—" ? undefined : termsLabel}>
              {termsLabel === "—" ? (
                <span className="cell-faint">—</span>
              ) : (
                termsLabel
              )}
            </td>
            <td title={salesperson?.name}>
              {salesperson ? (
                salesperson.name
              ) : (
                <span className="cell-faint">—</span>
              )}
            </td>
          </tr>
        );
      })}
    </CatalogTable>
  );
}
