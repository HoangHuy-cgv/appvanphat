import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { allocateCode, runChanges, type Env } from "../../platform/public.ts";
import { FILM_SALE_VAT_RATE, filmSaleTotals } from "../model/film-sale.ts";
import type {
  FilmPurchaseCreate,
  FilmPurchaseFromSale,
} from "../model/film-trade.ts";
import { MoneyError } from "../model/voucher.ts";
import { filmPurchase } from "../schema.ts";

export type FilmPurchaseRow = typeof filmPurchase.$inferSelect;

function dbFor(env: Env) {
  return drizzle(env.DB, { schema: { filmPurchase } });
}

export async function createFilmPurchaseRecord(
  env: Env,
  input: FilmPurchaseCreate,
  createdBy: string,
  now: Date,
): Promise<FilmPurchaseRow> {
  const id = crypto.randomUUID();
  const allocated = await allocateCode(env, {
    request: { kind: "document", prefix: "BM" },
    requestId: `film-purchase:${id}`,
    at: now,
  });
  const totals = filmSaleTotals(input.quantityMicros, input.unitPrice);
  await dbFor(env)
    .insert(filmPurchase)
    .values({
      id,
      code: allocated.code,
      seller: input.seller,
      partnerId: input.partnerId,
      filmSaleId: input.filmSaleId,
      materialId: input.materialId,
      quantityMicros: input.quantityMicros,
      quantityUnit: "kg",
      unit: "blowing_machine",
      unitPrice: input.unitPrice,
      ...totals,
      vatRate: FILM_SALE_VAT_RATE,
      warehouse: "van_phat",
      state: "posted",
      note: input.note,
      createdBy,
      createdAt: now,
      updatedAt: now,
    });
  const stored = await readFilmPurchaseRecord(env, id);
  if (!stored) throw new MoneyError("film_sale_not_found", id);
  return stored;
}

export async function updateFilmPurchaseRecord(
  env: Env,
  id: string,
  input: FilmPurchaseFromSale,
  now: Date,
): Promise<FilmPurchaseRow> {
  const totals = filmSaleTotals(input.quantityMicros, input.unitPrice);
  await dbFor(env)
    .update(filmPurchase)
    .set({
      seller: input.seller,
      partnerId: input.partnerId,
      filmSaleId: input.filmSaleId,
      materialId: input.materialId,
      quantityMicros: input.quantityMicros,
      unitPrice: input.unitPrice,
      ...totals,
      note: input.note,
      state: "posted",
      updatedAt: now,
    })
    .where(eq(filmPurchase.id, id));
  const stored = await readFilmPurchaseRecord(env, id);
  if (!stored) throw new MoneyError("film_sale_not_found", id);
  return stored;
}

/**
 * Atomically claim a film purchase cancel: the row moves only while still
 * posted. Returns whether this caller won the claim.
 */
export async function claimCancelFilmPurchaseRecord(
  env: Env,
  id: string,
  now: Date,
): Promise<boolean> {
  const result = await env.DB.prepare(
    "update film_purchase set state = 'cancel', updated_at = ? where id = ? and state = 'posted'",
  )
    .bind(Math.floor(now.getTime() / 1000), id)
    .run();
  return runChanges(result) > 0;
}

export async function restorePostedFilmPurchaseRecord(
  env: Env,
  id: string,
  now: Date,
): Promise<boolean> {
  const result = await env.DB.prepare(
    "update film_purchase set state = 'posted', updated_at = ? where id = ? and state = 'cancel'",
  )
    .bind(Math.floor(now.getTime() / 1000), id)
    .run();
  return runChanges(result) > 0;
}

export async function readFilmPurchaseRecord(
  env: Env,
  id: string,
): Promise<FilmPurchaseRow | null> {
  const row = await dbFor(env)
    .select()
    .from(filmPurchase)
    .where(eq(filmPurchase.id, id))
    .get();
  return row ?? null;
}

export async function readFilmPurchaseBySale(
  env: Env,
  filmSaleId: string,
): Promise<FilmPurchaseRow | null> {
  const row = await dbFor(env)
    .select()
    .from(filmPurchase)
    .where(eq(filmPurchase.filmSaleId, filmSaleId))
    .get();
  return row ?? null;
}

export async function listFilmPurchaseRecords(
  env: Env,
): Promise<FilmPurchaseRow[]> {
  return dbFor(env)
    .select()
    .from(filmPurchase)
    .orderBy(desc(filmPurchase.createdAt))
    .all();
}
