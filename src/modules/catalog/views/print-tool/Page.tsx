import { useState } from "react";

import type { PartnerRow } from "../../model/partner.ts";
import type { PrintToolRow } from "../../model/print-tool.ts";
import {
  Drawer,
  Pagination,
  matchesQuery,
  useTablePage,
} from "../../../platform/public.ts";
import {
  PrintToolForm,
  PrintToolViewDrawer,
  printToolCustomers,
} from "./Drawers.tsx";
import { PrintToolTable } from "./Table.tsx";

export function filterPrintTools(
  printTools: PrintToolRow[],
  query: string,
): PrintToolRow[] {
  return printTools.filter((tool) => matchesQuery(query, [tool.code]));
}

export function PrintToolPage({
  printTools,
  partners,
  query,
  canEdit,
}: {
  printTools: PrintToolRow[];
  partners: PartnerRow[];
  query: string;
  canEdit: boolean;
}) {
  const [drawer, setDrawer] = useState<{
    mode: "view" | "edit";
    tool: PrintToolRow;
  } | null>(null);
  const visible = filterPrintTools(printTools, query);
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
      <section className="catalog-section" data-testid="print-tool-section">
        <PrintToolTable
          printTools={visible.slice(start, start + pageSize)}
          total={visible.length}
          partners={partners}
          wrapRef={wrapRef}
          padY={padY}
          onSelect={(tool) => setDrawer({ mode: "view", tool })}
        />
        <Pagination
          safePage={safePage}
          pageCount={pageCount}
          pageItems={pageItems}
          onPageChange={setPage}
        />
      </section>

      <Drawer
        isOpen={drawer !== null}
        title={drawer === null ? "" : drawer.tool.code}
        onClose={() => setDrawer(null)}
      >
        {drawer?.mode === "edit" ? (
          <PrintToolForm
            scope="edit-print-tool"
            intent="update_print_tool"
            tool={drawer.tool}
            customers={printToolCustomers(partners, drawer.tool.partnerId)}
            onCancel={() => setDrawer({ mode: "view", tool: drawer.tool })}
          />
        ) : drawer?.mode === "view" ? (
          <PrintToolViewDrawer
            tool={drawer.tool}
            partners={partners}
            canEdit={canEdit}
            onEdit={() => setDrawer({ mode: "edit", tool: drawer.tool })}
          />
        ) : null}
      </Drawer>
    </>
  );
}
