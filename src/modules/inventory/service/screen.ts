import {
  matchQuotationOffcuts,
  readAvailableFilmStock,
} from "../../supply/public.ts";
import type { Env } from "../../platform/public.ts";
import {
  readOffcutFilter,
  resolveInventoryGroup,
  resolveInventoryPeriod,
  resolveInventoryView,
  type InventoryScope,
} from "../model/inventory.ts";
import { balanceDataOf, loadBalanceReads } from "./balances.ts";
import { loadItemCatalog } from "./items.ts";
import { loadScrapReads, scrapSaleViewsOf } from "./scrap-sales.ts";
import { allowed, json, withSession } from "./session.ts";
import { loadCardData } from "./stock-card.ts";

/**
 * Serves one /inventory (or /blowing-inventory) load in a single round trip.
 * Balance, card, and scrap sales share one session gate and one item-catalog
 * read; the standalone endpoints keep their exact contracts and accept the
 * shared reads when the screen already loaded them.
 */
export async function inventoryScreen(
  env: Env,
  request: Request,
  scope: InventoryScope,
): Promise<Response> {
  return withSession(env, request, { screen: true }, async (session) => {
    const canSellScrap = allowed(session, "record_scrap_sale");
    const url = new URL(request.url);
    const view = resolveInventoryView(url.searchParams);
    const group = resolveInventoryGroup(url.searchParams, scope, view);
    const period = resolveInventoryPeriod(url.searchParams);
    const search = (url.searchParams.get("search") ?? "")
      .trim()
      .toLocaleLowerCase("vi");
    const cardId = (url.searchParams.get("card") ?? "").trim();

    const filter =
      group === "plain_film" ? readOffcutFilter(url.searchParams) : null;
    const targetWidth = filter?.targetWidth ?? null;
    const now = new Date();
    const catalog = await loadItemCatalog(env);
    const [balanceReads, scrapReads, availableFilm] = await Promise.all([
      loadBalanceReads(env, period, now, catalog),
      canSellScrap ? loadScrapReads(env, catalog) : Promise.resolve(null),
      targetWidth === null ? [] : readAvailableFilmStock(env),
    ]);
    const cardResult =
      cardId === ""
        ? { card: null, cardError: null as string | null }
        : await loadCardData(
            env,
            catalog,
            cardId,
            url.searchParams.get("warehouse"),
            scope,
          );
    const balance = balanceDataOf(balanceReads, { group, search });
    if (filter && targetWidth !== null) {
      const byItem = new Map(
        balance.rows.map((row) => [`${row.id}|${row.unit}`, row]),
      );
      balance.rows = matchQuotationOffcuts(
        availableFilm,
        targetWidth,
        filter.materials,
      ).flatMap((item) => byItem.get(`${item.id}|${item.unit}`) ?? []);
    }
    return json(
      {
        balance,
        card: cardResult.card,
        cardError: cardResult.cardError,
        scrapSales: scrapReads === null ? [] : scrapSaleViewsOf(scrapReads),
      },
      200,
    );
  });
}
