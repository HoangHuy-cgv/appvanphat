import { labelFor } from "../../../labels/index.ts";
import { EMPLOYEE_LABEL, ROLE_LABEL } from "../../access/public.ts";
import { ExportCsvButton } from "../../platform/public.ts";
import type { CatalogScreenData } from "./catalog-screen-cache.ts";
import type { CatalogTab } from "./catalog-url.ts";
import { filterEmployees } from "./employee/Page.tsx";
import {
  ACCESSORY_STEP_LABEL,
  LABEL,
  MATERIAL_GROUP_LABEL,
  MATERIAL_UNIT_LABEL,
  PRINT_TOOL_LOCATION_LABEL,
  PRODUCT_GROUP_LABEL,
  TERM,
} from "./labels.ts";
import { filterMaterials } from "./material/Page.tsx";
import {
  filterPartners,
  PARTNER_LIST_LABEL,
  partnerListClass,
  partnerTermsLabel,
} from "./partner/list.ts";
import { filterPrintTools } from "./print-tool/Page.tsx";
import { filterProducts } from "./product/Page.tsx";

export function CatalogExport({
  data,
  tab,
  query,
}: {
  data: CatalogScreenData;
  tab: CatalogTab;
  query: string;
}) {
  const testId = `export-catalog-${tab}-csv`;
  switch (tab) {
    case "partner":
      return (
        <ExportCsvButton
          testId={testId}
          filename="doi-tac.csv"
          rows={filterPartners(data.partners, query)}
          columns={[
            { header: LABEL.partner, value: (row) => row.name },
            {
              header: labelFor("field", "partner_class"),
              value: (row) => {
                const kind = partnerListClass(row);
                return kind === "none" ? null : PARTNER_LIST_LABEL[kind];
              },
            },
            { header: "Điều khoản", value: partnerTermsLabel },
            {
              header: "Phụ trách",
              value: (row) =>
                data.salespeople.find(
                  (person) => person.id === row.customer?.salespersonId,
                )?.name ?? null,
            },
          ]}
        />
      );
    case "material":
      return (
        <ExportCsvButton
          testId={testId}
          filename="vat-tu.csv"
          rows={filterMaterials(data.materials, query)}
          columns={[
            {
              header: labelFor("field", "material_name"),
              value: (row) => row.name,
            },
            {
              header: labelFor("field", "material_group"),
              value: (row) => MATERIAL_GROUP_LABEL[row.group],
            },
            {
              header: labelFor("field", "material_spec"),
              value: (row) => row.spec,
            },
            {
              header: labelFor("field", "unit"),
              value: (row) => (row.unit ? MATERIAL_UNIT_LABEL[row.unit] : null),
            },
          ]}
        />
      );
    case "product":
      return (
        <ExportCsvButton
          testId={testId}
          filename="san-pham.csv"
          rows={filterProducts(data.products, query)}
          columns={[
            { header: LABEL.product, value: (row) => row.name },
            {
              header: TERM.product_group,
              value: (row) => PRODUCT_GROUP_LABEL[row.productGroup],
            },
            { header: labelFor("field", "lanes"), value: (row) => row.lanes },
            {
              header: "Bước phụ kiện",
              value: (row) =>
                row.accessorySteps
                  ?.map((step) => ACCESSORY_STEP_LABEL[step])
                  .join(", ") ?? null,
            },
          ]}
        />
      );
    case "print-tool":
      return (
        <ExportCsvButton
          testId={testId}
          filename="truc-in.csv"
          rows={filterPrintTools(data.printTools, query)}
          columns={[
            { header: TERM.print_tool_code, value: (row) => row.code },
            { header: LABEL.product, value: (row) => row.product },
            {
              header: LABEL.customer,
              value: (row) =>
                data.partners.find((partner) => partner.id === row.partnerId)
                  ?.name ?? null,
            },
            {
              header: TERM.print_tool_location,
              value: (row) => PRINT_TOOL_LOCATION_LABEL[row.location],
            },
          ]}
        />
      );
    case "employee":
      return (
        <ExportCsvButton
          testId={testId}
          filename="nhan-vien.csv"
          rows={filterEmployees(data.employees, query)}
          columns={[
            { header: EMPLOYEE_LABEL.employee, value: (row) => row.name },
            { header: EMPLOYEE_LABEL.phone_number, value: (row) => row.phone },
            {
              header: EMPLOYEE_LABEL.role,
              value: (row) => ROLE_LABEL[row.role],
            },
            {
              header: EMPLOYEE_LABEL.status,
              value: (row) =>
                row.isLocked
                  ? EMPLOYEE_LABEL.locked
                  : row.status === "active"
                    ? EMPLOYEE_LABEL.active
                    : EMPLOYEE_LABEL.inactive,
            },
          ]}
        />
      );
  }
}
