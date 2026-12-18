import { useRef, useState } from "react";
import {
  useActionData,
  useLoaderData,
  useNavigation,
  useOutletContext,
  useSearchParams,
} from "react-router";

import { labelFor } from "../../../labels/index.ts";

import { readScreenMe, ScreenRefusal, type Me } from "../../access/public.ts";
import { ChangeLog, useIsMobile } from "../../platform/public.ts";
import { CatalogExport } from "./CatalogExport.tsx";
import { ActionStrip } from "./ActionStrip.tsx";
import { catalogAction } from "./catalog-action.ts";
import {
  readCatalogScreen,
  type CatalogScreenData,
} from "./catalog-screen-cache.ts";
import {
  nextCatalogParams,
  readCatalogQuery,
  readCatalogTab,
  type CatalogTab,
} from "./catalog-url.ts";
import { EmployeePage } from "./employee/Page.tsx";
import { EmployeeToolbar } from "./employee/Toolbar.tsx";
import { LABEL } from "./labels.ts";
import { MaterialPage } from "./material/Page.tsx";
import { MaterialToolbar } from "./material/Toolbar.tsx";
import { PartnerPage } from "./partner/Page.tsx";
import { PartnerToolbar } from "./partner/Toolbar.tsx";
import { PrintToolPage } from "./print-tool/Page.tsx";
import { PrintToolToolbar } from "./print-tool/Toolbar.tsx";
import { ProductPage } from "./product/Page.tsx";
import { ProductToolbar } from "./product/Toolbar.tsx";

export { catalogAction } from "./catalog-action.ts";

type CatalogData =
  ({ screen: "ok" } & CatalogScreenData) | { screen: "refused" };

export async function catalogLoader(): Promise<CatalogData> {
  const [me, screen] = await Promise.all([
    readScreenMe("catalog"),
    readCatalogScreen(),
  ]);
  if (me === null || !screen.ok) return { screen: "refused" };
  return { screen: "ok", ...screen.data };
}

const CATALOG_TABS = [
  { id: "partner", label: LABEL.partner, testId: "catalog-tab-partner" },
  { id: "material", label: LABEL.material, testId: "catalog-tab-material" },
  { id: "product", label: LABEL.product, testId: "catalog-tab-product" },
  {
    id: "print-tool",
    label: LABEL.printTool,
    testId: "catalog-tab-print-tool",
  },
  { id: "employee", label: LABEL.employee, testId: "catalog-tab-employee" },
] as const;

export default function CatalogPage() {
  const data = useLoaderData<typeof catalogLoader>();
  const actionData = useActionData<typeof catalogAction>();
  const me = useOutletContext<Me>();
  const navigation = useNavigation();
  const [params, setParams] = useSearchParams();
  const [tabReset, setTabReset] = useState(0);
  const [queryDraft, setQueryDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const isMobile = useIsMobile();

  function setDraft(next: string | null): void {
    draftRef.current = next;
    setQueryDraft(next);
  }

  function baseParams(): URLSearchParams {
    const target = navigation.state === "idle" ? null : navigation.location;
    return new URLSearchParams(target?.search ?? params.toString());
  }

  const tab = readCatalogTab(params);
  const query = queryDraft ?? readCatalogQuery(params);

  if (queryDraft !== null && queryDraft === readCatalogQuery(params)) {
    draftRef.current = null;
    setQueryDraft(null);
  }

  function commitDraft(): void {
    const draft = draftRef.current;
    if (draft === null) return;
    const base = baseParams();
    const next = nextCatalogParams(base, { query: draft });
    if (next.toString() === base.toString()) return;
    next.delete("page");
    setParams(next, { replace: true });
  }

  function commitOnEnter(event: { key: string }): void {
    if (event.key === "Enter") commitDraft();
  }

  function onQueryDraft(next: string): void {
    setDraft(next);
  }

  function writeCatalog(
    patch: { tab?: CatalogTab; query?: string },
    opts?: { replace?: boolean },
  ): void {
    const draft = draftRef.current;
    const base = baseParams();
    const fullPatch = draft === null ? patch : { ...patch, query: draft };
    const next = nextCatalogParams(base, fullPatch);
    if (next.toString() === base.toString()) return;
    next.delete("page");
    setParams(next, opts);
  }

  if (data.screen === "refused") {
    return <ScreenRefusal screen="catalog" />;
  }

  const role = me?.employee?.role;
  const isSales = role === "sales";
  const actions = me?.actions ?? [];
  const canUnlock = actions.includes("unlock_locked_account");
  const canEditCustomer = actions.includes(
    "create_or_edit_partner_customer_role",
  );
  const canEditSupplier = actions.includes(
    "create_or_edit_partner_supplier_role_or_material",
  );
  const canEditPartner = canEditCustomer || canEditSupplier;
  const canDeactivatePartner = actions.includes("deactivate_partner");
  const canEditMasters = actions.includes(
    "create_or_edit_partner_supplier_role_or_material",
  );
  const canEditProduct = actions.includes("create_or_edit_product_spec_or_bom");
  const canEditPrintTool =
    role === "director" || role === "workshop_manager" || role === "accountant";
  const canManageEmployee =
    actions.includes("unlock_locked_account") ||
    actions.includes("create_employee");

  const exportAction = isMobile ? null : (
    <CatalogExport data={data} tab={tab} query={query} />
  );

  return (
    <div className="page page--catalog">
      <div className="catalog-tabs-bar">
        <h1 className="page__title sr-only" data-testid="catalog-title">
          {labelFor("screen", "catalog")}
        </h1>
        <div className="tabs" role="tablist" data-testid="catalog-tabs">
          {CATALOG_TABS.filter((item) => {
            if (isSales) return item.id === "partner";
            return item.id !== "employee" || canManageEmployee;
          }).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className="tabs__tab"
              data-testid={item.testId}
              onClick={() => {
                writeCatalog({ tab: item.id });
                setTabReset((count) => count + 1);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div
          onBlur={commitDraft}
          onKeyDown={commitOnEnter}
          style={{ display: "contents" }}
        >
          {tab === "partner" ? (
            <PartnerToolbar
              key={tabReset}
              actionData={actionData}
              query={query}
              onQuery={onQueryDraft}
              exportAction={exportAction}
              canCreate={canEditPartner && !isMobile}
              canEditCustomer={canEditCustomer}
              canEditSupplier={canEditSupplier}
              isSales={isSales}
              salespeople={data.salespeople}
            />
          ) : tab === "material" ? (
            <MaterialToolbar
              key={tabReset}
              actionData={actionData}
              query={query}
              onQuery={onQueryDraft}
              exportAction={exportAction}
              canCreate={canEditMasters && !isMobile}
            />
          ) : tab === "product" ? (
            <ProductToolbar
              key={tabReset}
              actionData={actionData}
              query={query}
              onQuery={onQueryDraft}
              exportAction={exportAction}
              canCreate={canEditProduct && !isMobile}
              partners={data.partners}
            />
          ) : tab === "print-tool" ? (
            <PrintToolToolbar
              key={tabReset}
              actionData={actionData}
              query={query}
              onQuery={onQueryDraft}
              exportAction={exportAction}
              canCreate={canEditPrintTool && !isMobile}
              partners={data.partners}
            />
          ) : (
            <EmployeeToolbar
              key={tabReset}
              actionData={actionData}
              query={query}
              onQuery={onQueryDraft}
              exportAction={exportAction}
              canCreate={actions.includes("create_employee") && !isMobile}
            />
          )}
        </div>
      </div>

      {actionData ? <ActionStrip actionData={actionData} /> : null}

      <div className="catalog-panel catalog-panel--fit">
        {tab === "partner" ? (
          <PartnerPage
            key={tabReset}
            partners={data.partners}
            salespeople={data.salespeople}
            query={query}
            canEdit={canEditPartner && !isMobile}
            canEditCustomer={canEditCustomer}
            canEditSupplier={canEditSupplier}
            isSales={isSales}
            canDeactivate={canDeactivatePartner && !isMobile}
          />
        ) : tab === "material" ? (
          <MaterialPage
            key={tabReset}
            materials={data.materials}
            query={query}
            canEdit={canEditMasters && !isMobile}
          />
        ) : tab === "product" ? (
          <ProductPage
            key={tabReset}
            products={data.products}
            materials={data.materials}
            partners={data.partners}
            query={query}
            canEdit={canEditProduct && !isMobile}
          />
        ) : tab === "print-tool" ? (
          <PrintToolPage
            key={tabReset}
            printTools={data.printTools}
            partners={data.partners}
            query={query}
            canEdit={canEditPrintTool && !isMobile}
          />
        ) : (
          <EmployeePage
            key={tabReset}
            employees={data.employees}
            query={query}
            canEdit={actions.includes("change_employee_role") && !isMobile}
            canUnlock={canUnlock && !isMobile}
            canResetPassword={
              actions.includes("reset_employee_password") && !isMobile
            }
          />
        )}
        <ChangeLog history={actionData?.history} />
      </div>
    </div>
  );
}
