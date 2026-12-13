import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { allocateCode, runChanges, type Env } from "../../platform/public.ts";
import {
  FILM_SALE_VAT_RATE,
  filmSaleTotals,
  type FilmSaleCreate,
} from "../model/film-sale.ts";
import { MoneyError } from "../model/voucher.ts";
import { blowingFilmSale } from "../schema.ts";

export type FilmSaleRow = typeof blowingFilmSale.$inferSelect;

function dbFor(env: Env) {
  return drizzle(env.DB, { schema: { blowingFilmSale } });
}

export async function createFilmSaleRecord(
  env: Env,
  input: FilmSaleCreate,
  createdBy: string,
  now: Date,
): Promise<FilmSaleRow> {
  const id = crypto.randomUUID();
  const allocated = await allocateCode(env, {
    request: { kind: "document", prefix: "BM" },
    requestId: `blowing-film-sale:${id}`,
    at: now,
  });
  const totals = filmSaleTotals(input.quantityMicros, input.unitPrice);
  const db = dbFor(env);
  await db.insert(blowingFilmSale).values({
    id,
    code: allocated.code,
    buyer: input.buyer,
    partnerId: input.partnerId,
    materialId: input.materialId,
    quantityMicros: input.quantityMicros,
    quantityUnit: "kg",
    unit: "blowing_machine",
    unitPrice: input.unitPrice,
    ...totals,
    vatRate: FILM_SALE_VAT_RATE,
    state: "posted",
    note: input.note,
    createdBy,
    createdAt: now,
    updatedAt: now,
  });
  const stored = await readFilmSaleRecord(env, id);
  if (!stored) throw new MoneyError("film_sale_not_found", id);
  return stored;
}

export async function readFilmSaleRecord(
  env: Env,
  id: string,
): Promise<FilmSaleRow | null> {
  const row = await dbFor(env)
    .select()
    .from(blowingFilmSale)
    .where(eq(blowingFilmSale.id, id))
    .get();
  return row ?? null;
}

export async function listFilmSaleRecords(env: Env): Promise<FilmSaleRow[]> {
  return dbFor(env)
    .select()
    .from(blowingFilmSale)
    .orderBy(desc(blowingFilmSale.createdAt))
    .all();
}

export async function updateFilmSaleRecord(
  env: Env,
  id: string,
  input: FilmSaleCreate,
  now: Date,
): Promise<FilmSaleRow> {
  const totals = filmSaleTotals(input.quantityMicros, input.unitPrice);
  const db = dbFor(env);
  await db
    .update(blowingFilmSale)
    .set({
      buyer: input.buyer,
      partnerId: input.partnerId,
      materialId: input.materialId,
      quantityMicros: input.quantityMicros,
      unitPrice: input.unitPrice,
      ...totals,
      note: input.note,
      updatedAt: now,
    })
    .where(eq(blowingFilmSale.id, id));
  const stored = await readFilmSaleRecord(env, id);
  if (!stored) throw new MoneyError("film_sale_not_found", id);
  return stored;
}

export async function cancelFilmSaleRecord(
  env: Env,
  id: string,
  now: Date,
): Promise<FilmSaleRow> {
  const db = dbFor(env);
  await db
    .update(blowingFilmSale)
    .set({ state: "cancel", updatedAt: now })
    .where(eq(blowingFilmSale.id, id));
  const stored = await readFilmSaleRecord(env, id);
  if (!stored) throw new MoneyError("film_sale_not_found", id);
  return stored;
}

export async function restorePostedFilmSaleRecord(
  env: Env,
  id: string,
  now: Date,
): Promise<boolean> {
  const result = await env.DB.prepare(
    "update blowing_film_sale set state = 'posted', updated_at = ? where id = ? and state = 'cancel'",
  )
    .bind(Math.floor(now.getTime() / 1000), id)
    .run();
  return runChanges(result) > 0;
}

export async function setFilmSaleInvoicedRecord(
  env: Env,
  id: string,
  invoiced: boolean,
  invoiceNumber: string | null,
  now: Date,
): Promise<FilmSaleRow> {
  const db = dbFor(env);
  await db
    .update(blowingFilmSale)
    .set({ invoiced, invoiceNumber, updatedAt: now })
    .where(eq(blowingFilmSale.id, id));
  const stored = await readFilmSaleRecord(env, id);
  if (!stored) throw new MoneyError("film_sale_not_found", id);
  return stored;
}
