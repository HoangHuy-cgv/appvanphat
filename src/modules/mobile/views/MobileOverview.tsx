import { Link, redirect, useLoaderData } from "react-router";

import { readMe } from "../../access/public.ts";
import type { Role } from "../../access/public.ts";
import { labelFor } from "../../../labels/index.ts";
import { apiFetch, formatDong, readJson } from "../../platform/public.ts";
import type { MoneyBoard } from "../../cash/public.ts";
import type { OrderView, SalesScreenBody } from "../../sales/public.ts";
import type {
  ProductionBoardData,
  ProductionScreenBody,
} from "../../production/public.ts";
import {
  attentionItems,
  overviewSources,
  summarizeMoney,
  summarizeOrders,
  summarizeProduction,
} from "./overview-model.ts";

export type OverviewLoaderData =
  | { allowed: false }
  | {
      allowed: true;
      role: Role;
      money: MoneyBoard | null;
      orders: OrderView[] | null;
      production: ProductionBoardData | null;
    };

async function optionalJson<T>(
  path: string,
  enabled: boolean,
): Promise<T | null> {
  if (!enabled) return null;
  const response = await apiFetch(path);
  if (response.status === 401) throw redirect("/sign-in");
  if (response.status === 409) throw redirect("/change-password");
  if (!response.ok) return null;
  return readJson<T>(response);
}

export async function overviewLoader(): Promise<OverviewLoaderData> {
  const me = await readMe();
  const sources = overviewSources(me.screens);
  const [money, sales, production] = await Promise.all([
    optionalJson<MoneyBoard>("/api/money/board", sources.money),
    optionalJson<SalesScreenBody>("/api/sales/screen", sources.sales),
    optionalJson<ProductionScreenBody>(
      "/api/production/screen",
      sources.production,
    ),
  ]);
  return {
    allowed: true,
    role: me.employee.role,
    money,
    orders: sales?.orders ?? null,
    production: production?.board ?? null,
  };
}

export default function MobileOverview() {
  const data = useLoaderData<typeof overviewLoader>();
  if (!data.allowed) {
    return (
      <div className="page mobile-page" data-testid="mobile-overview-page">
        <h1 className="page__title">{labelFor("mobile", "overview")}</h1>
        <p className="strip strip--danger" role="alert">
          {labelFor("refusal", "no_permission")}
        </p>
      </div>
    );
  }

  const moneySummary = data.money === null ? null : summarizeMoney(data.money);
  const ordersSummary =
    data.orders === null ? null : summarizeOrders(data.orders);
  const productionSummary =
    data.production === null ? null : summarizeProduction(data.production);
  const attention = attentionItems({
    production: productionSummary,
    orders: ordersSummary,
  });
  const showPendingBanner = data.role === "director" && moneySummary !== null;

  return (
    <div
      className="page mobile-page mobile-overview-page"
      data-testid="mobile-overview-page"
    >
      <h1 className="page__title" data-testid="mobile-overview-title">
        {labelFor("mobile", "overview")}
      </h1>

      {showPendingBanner && moneySummary !== null ? (
        moneySummary.pendingPcCount > 0 ? (
          <Link
            to="/money/approve"
            className="mobile-overview-banner mobile-overview-banner--amber"
            data-testid="overview-pending-banner"
          >
            <span>
              {`${moneySummary.pendingPcCount} ${labelFor("mobile", "pending_expense")} · ${labelFor("mobile", "total")} ${formatDong(moneySummary.pendingPcTotal)}`}
            </span>
            <span aria-hidden="true">→</span>
          </Link>
        ) : (
          <p
            className="mobile-overview-banner mobile-overview-banner--emerald"
            data-testid="overview-pending-clear"
          >
            {labelFor("mobile", "no_pending_expense")}
          </p>
        )
      ) : null}

      {moneySummary !== null ? (
        <section
          className="mobile-overview-section"
          data-testid="overview-money"
        >
          <h2 className="mobile-overview-section__title">
            {labelFor("mobile", "money_debts")}
          </h2>
          <div className="mobile-overview-kpi-grid">
            <Link
              to="/money?tab=accounts"
              className="mobile-overview-kpi"
              data-testid="overview-kpi-accounts"
            >
              <span className="mobile-overview-kpi__label">
                {labelFor("field", "account")}
              </span>
              <span className="mobile-overview-kpi__value">
                {formatDong(moneySummary.accounts)}
              </span>
            </Link>
            <Link
              to="/money?tab=receivable"
              className="mobile-overview-kpi"
              data-testid="overview-kpi-receivable"
            >
              <span className="mobile-overview-kpi__label">
                {labelFor("money", "receivable")}
              </span>
              <span className="mobile-overview-kpi__value">
                {formatDong(moneySummary.receivable)}
              </span>
            </Link>
            <Link
              to="/money?tab=payable"
              className="mobile-overview-kpi"
              data-testid="overview-kpi-payable"
            >
              <span className="mobile-overview-kpi__label">
                {labelFor("money", "payable")}
              </span>
              <span className="mobile-overview-kpi__value">
                {formatDong(moneySummary.payable)}
              </span>
            </Link>
            <Link
              to="/money"
              className="mobile-overview-kpi"
              data-testid="overview-kpi-cashbook"
            >
              <span className="mobile-overview-kpi__label">
                {labelFor("money", "cashbook")}
              </span>
              <span className="mobile-overview-kpi__value">
                {formatDong(moneySummary.cashbookFlow)}
              </span>
            </Link>
          </div>
        </section>
      ) : null}

      {ordersSummary !== null || productionSummary !== null ? (
        <section
          className="mobile-overview-section"
          data-testid="overview-workshop"
        >
          <h2 className="mobile-overview-section__title">
            {labelFor("mobile", "workshop_today")}
          </h2>
          <div className="mobile-overview-workshop-grid">
            {ordersSummary !== null ? (
              <Link
                to="/sales"
                className="mobile-overview-card"
                data-testid="overview-orders-card"
              >
                <span className="mobile-overview-card__title">
                  {labelFor("screen", "sales")}
                </span>
                <span className="mobile-overview-card__row">
                  <span>{labelFor("sales_tab", "active")}</span>
                  <span className="num">{ordersSummary.active}</span>
                </span>
                <span className="mobile-overview-card__row">
                  <span>{labelFor("sales_tab", "pending")}</span>
                  <span className="num">{ordersSummary.pending}</span>
                </span>
                <span className="mobile-overview-card__row">
                  <span>{labelFor("sales_tab", "collect")}</span>
                  <span className="num">{ordersSummary.collect}</span>
                </span>
              </Link>
            ) : null}
            {productionSummary !== null ? (
              <Link
                to="/production"
                className="mobile-overview-card"
                data-testid="overview-production-card"
              >
                <span className="mobile-overview-card__title">
                  {labelFor("screen", "production")}
                </span>
                <span className="mobile-overview-card__row">
                  <span>{labelFor("mobile", "running")}</span>
                  <span className="num">{productionSummary.running}</span>
                </span>
                <span className="mobile-overview-card__row">
                  <span>{labelFor("production_badge", "priority")}</span>
                  <span className="num">{productionSummary.priority}</span>
                </span>
                <span className="mobile-overview-card__row">
                  <span>{labelFor("job_card_state", "paused")}</span>
                  <span className="num">{productionSummary.paused}</span>
                </span>
              </Link>
            ) : null}
          </div>
        </section>
      ) : null}

      <section
        className="mobile-overview-section"
        data-testid="overview-attention"
      >
        <h2 className="mobile-overview-section__title">
          {labelFor("mobile", "attention")}
        </h2>
        {attention.length === 0 ? (
          <p className="mobile-overview-empty">
            {labelFor("mobile", "no_attention")}
          </p>
        ) : (
          <ul className="mobile-overview-attention-list">
            {attention.map((item) => (
              <li key={`${item.kind}:${item.id}`}>
                <Link
                  to={item.href}
                  className="mobile-overview-attention"
                  data-testid={`overview-attention-${item.kind}`}
                >
                  <span className="mobile-overview-attention__head">
                    <span className="mobile-overview-attention__code">
                      {item.code}
                    </span>
                    <span
                      className={
                        item.kind === "paused"
                          ? "pill pill--warning"
                          : "pill pill--danger"
                      }
                    >
                      {item.kind === "paused"
                        ? labelFor("job_card_state", "paused")
                        : labelFor("sales_tab", "collect")}
                    </span>
                  </span>
                  <span className="mobile-overview-attention__title">
                    {item.title}
                  </span>
                  <span className="mobile-overview-attention__detail">
                    {item.kind === "paused"
                      ? (item.detail ?? "")
                      : formatDong(item.detail)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
