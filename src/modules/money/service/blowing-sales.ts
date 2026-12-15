import {
  externalName,
  listMaterials,
  listPartners,
  readPartner,
} from "../../catalog/public.ts";
import {
  assertBlowingMonthOpen,
  cancelFilmSaleRecord,
  createFilmSaleRecord,
  filmSaleTotals,
  FILM_SALE_VAT_RATE,
  hoChiMinhMonth,
  listFilmSaleRecords,
  MoneyError,
  parseFilmBuyer,
  parseFilmSaleState,
  readFilmSaleRecord,
  restorePostedFilmSaleRecord,
  setFilmSaleInvoicedRecord,
  updateFilmSaleRecord,
  type FilmSaleCreate,
  type FilmSaleParty,
  type FilmSaleRow,
  type FilmSaleView,
} from "../../cash/public.ts";
import {
  isInputError,
  readBody,
  recordChange,
  recordFields,
  staleEditResponse,
  textOrNull,
  type Env,
} from "../../platform/public.ts";
import { parseMicros, parsePrice, SupplyError } from "../../supply/public.ts";
import type { BoardReads } from "./board-reads.ts";
import {
  forbidden,
  json,
  permissionLevel,
  readJsonRecord,
  sessionFor,
  unauthorized,
} from "./session.ts";
import { moneyFail } from "./vouchers.ts";
import { syncFilmPurchaseForSale } from "./film-trades.ts";

function saleView(
  row: FilmSaleRow,
  materialName: string,
  materialFullName: string | null,
  partnerName: string | null,
  partnerFullName: string | null,
): FilmSaleView {
  return {
    id: row.id,
    code: row.code,
    buyer: parseFilmBuyer(row.buyer),
    seller: parseFilmBuyer(row.buyer),
    partnerId: row.partnerId,
    customerId: row.partnerId,
    partnerName,
    partnerFullName,
    customerName: partnerName,
    materialId: row.materialId,
    materialName,
    materialFullName,
    quantity: Number(row.quantityMicros) / 1_000_000,
    unitPrice: Number(row.unitPrice),
    subtotal: Number(row.subtotal),
    vatRate: FILM_SALE_VAT_RATE,
    vat: Number(row.vatAmount),
    total: Number(row.total),
    state: parseFilmSaleState(row.state),
    invoiced: row.invoiced ?? false,
    invoiceNumber: row.invoiceNumber ?? null,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    month: hoChiMinhMonth(row.createdAt),
  };
}

export async function filmSaleViews(
  env: Env,
  reads?: BoardReads,
): Promise<FilmSaleView[]> {
  const rows = reads?.filmSaleRecords ?? (await listFilmSaleRecords(env));
  const materials = reads?.materials ?? (await listMaterials(env));
  const partners = reads?.partners ?? (await listPartners(env));
  const materialById = new Map(
    materials.map((material) => [material.id, material]),
  );
  const partnerById = new Map(partners.map((partner) => [partner.id, partner]));
  return rows.map((row) => {
    const material = materialById.get(row.materialId);
    const partner =
      row.partnerId === null ? undefined : partnerById.get(row.partnerId);
    return saleView(
      row,
      material?.name ?? row.materialId,
      material ? externalName(material.fullName, material.name) : null,
      row.partnerId === null ? null : (partner?.name ?? row.partnerId),
      row.partnerId === null ? null : (partner?.fullName ?? null),
    );
  });
}

async function parseSaleCreate(
  env: Env,
  raw: Record<string, unknown>,
): Promise<FilmSaleCreate> {
  const buyer = textOrNull(raw.seller) ?? raw.buyer;
  const customerId = textOrNull(raw.customerId) ?? textOrNull(raw.partnerId);
  let party: FilmSaleParty;
  if (buyer === "van_phat") {
    const partnerId = customerId;
    if (partnerId !== null) {
      const partner = await readPartner(env, partnerId);
      if (!partner?.active)
        throw new MoneyError(
          "invalid_partner",
          `${partnerId} names no active partner`,
        );
    }
    party = { buyer, partnerId };
  } else if (buyer === "tue_nhi") {
    const partnerId = customerId;
    if (partnerId === null)
      throw new MoneyError(
        "invalid_partner",
        "Tue Nhi film sale requires a partner",
      );
    const partner = await readPartner(env, partnerId);
    if (!partner?.active)
      throw new MoneyError(
        "invalid_partner",
        `${partnerId} names no active partner`,
      );
    party = { buyer, partnerId };
  } else {
    throw new MoneyError(
      "invalid_film_sale",
      `${String(raw.seller ?? raw.buyer)} is not a film sale buyer`,
    );
  }

  const materialId = textOrNull(raw.materialId);
  const materials = await listMaterials(env);
  const material = materials.find((item) => item.id === materialId);
  if (
    materialId === null ||
    material === undefined ||
    !material.active ||
    material.group !== "film" ||
    material.unit !== "kg"
  ) {
    throw new MoneyError(
      "invalid_film_sale",
      "film sale names an active film material counted in kilograms",
    );
  }
  let quantityMicros: number;
  let unitPrice: number;
  try {
    quantityMicros = parseMicros(raw.quantity, "kg");
    unitPrice = parsePrice(raw.unitPrice);
  } catch (error) {
    if (error instanceof SupplyError) {
      throw new MoneyError(
        "invalid_film_sale",
        "Phiếu bán màng cần số kilogam và đơn giá nguyên dương trong giới hạn an toàn",
      );
    }
    throw error;
  }
  if (filmSaleTotals(quantityMicros, unitPrice).subtotal <= 0) {
    throw new MoneyError(
      "invalid_film_sale",
      "film sale subtotal must be above zero",
    );
  }
  return {
    ...party,
    materialId,
    quantityMicros,
    unitPrice,
    note: textOrNull(raw.note),
  };
}

export async function createFilmSale(
  env: Env,
  request: Request,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_payment_voucher") !== "allow")
    return forbidden();
  try {
    const raw = await readBody(request);
    const input = await parseSaleCreate(env, raw);
    await assertBlowingMonthOpen(env, "blowing_machine", now);
    const stored = await createFilmSaleRecord(
      env,
      input,
      session.employeeId,
      now,
    );
    await syncFilmPurchaseForSale(
      env,
      stored,
      session.actor,
      session.employeeId,
      now,
    );
    await recordChange(env, session.actor, {
      entity: "blowing_film_sale",
      entityId: stored.id,
      field: "state",
      before: null,
      after: stored.state,
    });
    const created = (await filmSaleViews(env)).find(
      (view) => view.id === stored.id,
    );
    if (!created) throw new MoneyError("film_sale_not_found", stored.id);
    return json({ sale: created }, 201);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}

export async function listFilmSales(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_payment_voucher") !== "allow")
    return forbidden();
  return json({ sales: await filmSaleViews(env) }, 200);
}

export async function updateFilmSale(
  env: Env,
  request: Request,
  saleId: string,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_payment_voucher") !== "allow")
    return forbidden();
  try {
    const current = await readFilmSaleRecord(env, saleId);
    if (!current) throw new MoneyError("film_sale_not_found", saleId);
    if (current.state !== "posted")
      throw new MoneyError(
        "invalid_film_sale_state",
        `${current.code} is not editable`,
      );
    await assertBlowingMonthOpen(env, "blowing_machine", current.createdAt);
    const raw = await readBody(request);
    const staleSale = staleEditResponse(raw.updatedAt, current.updatedAt);
    if (staleSale) return staleSale;
    const reason = textOrNull(raw.reason);
    if (reason === null)
      throw new MoneyError(
        "missing_reason",
        "editing a posted film sale requires a reason",
      );
    const input = await parseSaleCreate(env, raw);
    const stored = await updateFilmSaleRecord(env, saleId, input, now);
    await syncFilmPurchaseForSale(
      env,
      stored,
      session.actor,
      session.employeeId,
      now,
    );
    await recordFields(
      env,
      session.actor,
      "blowing_film_sale",
      saleId,
      [
        { field: "buyer", before: current.buyer, after: stored.buyer },
        {
          field: "partner_id",
          before: current.partnerId,
          after: stored.partnerId,
        },
        {
          field: "material_id",
          before: current.materialId,
          after: stored.materialId,
        },
        {
          field: "quantity_micros",
          before: String(current.quantityMicros),
          after: String(stored.quantityMicros),
        },
        {
          field: "unit_price",
          before: String(current.unitPrice),
          after: String(stored.unitPrice),
        },
        { field: "note", before: current.note, after: stored.note },
      ],
      reason,
    );
    const updated = (await filmSaleViews(env)).find(
      (view) => view.id === stored.id,
    );
    if (!updated) throw new MoneyError("film_sale_not_found", stored.id);
    return json({ sale: updated }, 200);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}

export async function cancelFilmSale(
  env: Env,
  request: Request,
  saleId: string,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_payment_voucher") !== "allow")
    return forbidden();
  try {
    const current = await readFilmSaleRecord(env, saleId);
    if (!current) throw new MoneyError("film_sale_not_found", saleId);
    if (current.state !== "posted")
      throw new MoneyError(
        "invalid_film_sale_state",
        `${current.code} is not cancellable`,
      );
    await assertBlowingMonthOpen(env, "blowing_machine", current.createdAt);
    const raw = await readJsonRecord(request);
    const reason =
      raw !== null && typeof raw === "object" ? textOrNull(raw.reason) : null;
    if (reason === null)
      throw new MoneyError(
        "missing_reason",
        "cancelling a posted film sale requires a reason",
      );
    const stored = await cancelFilmSaleRecord(env, saleId, now);
    try {
      await assertBlowingMonthOpen(env, "blowing_machine", current.createdAt);
    } catch (error) {
      await restorePostedFilmSaleRecord(env, saleId, now).catch(
        () => undefined,
      );
      throw error;
    }
    await syncFilmPurchaseForSale(
      env,
      stored,
      session.actor,
      session.employeeId,
      now,
    );
    await recordChange(env, session.actor, {
      entity: "blowing_film_sale",
      entityId: saleId,
      field: "state",
      before: current.state,
      after: stored.state,
      reason,
    });
    const cancelled = (await filmSaleViews(env)).find(
      (view) => view.id === stored.id,
    );
    if (!cancelled) throw new MoneyError("film_sale_not_found", stored.id);
    return json({ sale: cancelled }, 200);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}

export async function toggleFilmSaleInvoiced(
  env: Env,
  request: Request,
  saleId: string,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_payment_voucher") !== "allow")
    return forbidden();
  try {
    const current = await readFilmSaleRecord(env, saleId);
    if (!current) throw new MoneyError("film_sale_not_found", saleId);
    if (current.state !== "posted") {
      throw new MoneyError(
        "invalid_film_sale_state",
        `${current.code} is not posted`,
      );
    }
    await assertBlowingMonthOpen(env, "blowing_machine", current.createdAt);
    const raw = await readJsonRecord(request);
    // Strict invoice rule (Phase 2C, Sếp 2026-12-13): invoiced=true strictly
    // requires a non-empty invoice_number. A non-empty number auto-marks
    // invoiced; clearing the number reverts to uninvoiced. Boolean-only
    // invoiced=true without a number is rejected.
    const hasNumberKey = raw !== null && Object.hasOwn(raw, "invoiceNumber");
    const explicitInvoiced =
      raw !== null && typeof raw.invoiced === "boolean" ? raw.invoiced : null;
    if (explicitInvoiced === null && !hasNumberKey) {
      throw new MoneyError(
        "invalid_film_sale_state",
        "invoice update names an invoice number",
      );
    }
    let invoiceNumber = current.invoiceNumber;
    if (explicitInvoiced === false) {
      invoiceNumber = null;
    } else if (hasNumberKey) {
      invoiceNumber = textOrNull(raw.invoiceNumber);
    }
    if (explicitInvoiced === true && invoiceNumber === null) {
      throw new MoneyError(
        "invalid_film_sale_state",
        "invoiced needs a non-empty invoice number",
      );
    }
    const invoiced = invoiceNumber !== null;
    if (
      invoiced !== current.invoiced ||
      invoiceNumber !== current.invoiceNumber
    ) {
      await setFilmSaleInvoicedRecord(
        env,
        saleId,
        invoiced,
        invoiceNumber,
        now,
      );
      try {
        await assertBlowingMonthOpen(env, "blowing_machine", current.createdAt);
      } catch (error) {
        await setFilmSaleInvoicedRecord(
          env,
          saleId,
          current.invoiced,
          current.invoiceNumber,
          now,
        ).catch(() => undefined);
        throw error;
      }
      const fields: { field: string; before: string; after: string }[] = [];
      if (invoiced !== current.invoiced) {
        fields.push({
          field: "invoiced",
          before: String(current.invoiced),
          after: String(invoiced),
        });
      }
      if (invoiceNumber !== current.invoiceNumber) {
        fields.push({
          field: "invoice_number",
          before: current.invoiceNumber ?? "",
          after: invoiceNumber ?? "",
        });
      }
      await recordFields(
        env,
        session.actor,
        "blowing_film_sale",
        saleId,
        fields,
      );
    }
    const updated = (await filmSaleViews(env)).find(
      (view) => view.id === saleId,
    );
    if (!updated) throw new MoneyError("film_sale_not_found", saleId);
    return json({ sale: updated }, 200);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}
