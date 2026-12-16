import { useState } from "react";

import type { PartnerRow } from "../../model/partner.ts";
import {
  Drawer,
  Pagination,
  pillClassName,
  useTablePage,
} from "../../../platform/public.ts";
import { STATUS_LABEL } from "../labels.ts";
import { PartnerViewDrawer } from "./Drawers.tsx";
import { PartnerForm } from "./Form.tsx";
import { filterPartners } from "./list.ts";
import { PartnerTable } from "./Table.tsx";

export function PartnerPage({
  partners,
  salespeople,
  query,
  canEdit,
  canEditCustomer = true,
  canEditSupplier = true,
  isSales = false,
  canDeactivate,
}: {
  partners: PartnerRow[];
  salespeople: { id: string; name: string }[];
  query: string;
  canEdit: boolean;
  canEditCustomer?: boolean;
  canEditSupplier?: boolean;
  isSales?: boolean;
  canDeactivate: boolean;
}) {
  const [drawer, setDrawer] = useState<{
    mode: "view" | "edit";
    id: string;
  } | null>(null);
  const current =
    drawer === null
      ? null
      : (partners.find((entry) => entry.id === drawer.id) ?? null);
  const visible = filterPartners(partners, query);
  const {
    wrapRef,
    padY,
    pageSize,
    safePage,
    pageCount,
    start,
    setPage,
    pageItems,
  } = useTablePage(visible.length, query);

  return (
    <>
      <section className="catalog-section" data-testid="partner-section">
        <PartnerTable
          partners={visible.slice(start, start + pageSize)}
          total={visible.length}
          salespeople={salespeople}
          wrapRef={wrapRef}
          padY={padY}
          onSelect={(partner) => setDrawer({ mode: "view", id: partner.id })}
        />
        <Pagination
          safePage={safePage}
          pageCount={pageCount}
          pageItems={pageItems}
          onPageChange={setPage}
          testId="partner-pagination"
        />
      </section>

      <Drawer
        isOpen={current !== null}
        title={current === null ? "" : current.name}
        status={
          current !== null && drawer?.mode === "view" ? (
            <span className={pillClassName(current.status)}>
              {STATUS_LABEL[current.status]}
            </span>
          ) : undefined
        }
        onClose={() => setDrawer(null)}
      >
        {current !== null && drawer?.mode === "edit" ? (
          <PartnerForm
            key={JSON.stringify(current)}
            scope="edit-partner"
            intent="update_partner"
            partner={current}
            salespeople={salespeople}
            canEditCustomer={canEditCustomer}
            canEditSupplier={canEditSupplier}
            isSales={isSales}
            onCancel={() => setDrawer({ mode: "view", id: current.id })}
          />
        ) : current !== null && drawer?.mode === "view" ? (
          <PartnerViewDrawer
            partner={current}
            salespeople={salespeople}
            canEdit={canEdit}
            canDeactivate={canDeactivate}
            redactSupplier={isSales}
            onEdit={() => setDrawer({ mode: "edit", id: current.id })}
          />
        ) : null}
      </Drawer>
    </>
  );
}
