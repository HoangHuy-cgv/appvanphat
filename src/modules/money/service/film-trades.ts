import {
  externalName,
  listMaterials,
  listPartners,
  readPartner,
  type CatalogMaterial,
  type CatalogPartner,
} from "../../catalog/public.ts";
import {
  assertBlowingMonthOpen,
  claimCancelFilmPurchaseRecord,
  createFilmPurchaseRecord,
  filmSaleTotals,
  FILM_SALE_VAT_RATE,
  hoChiMinhMonth,
  listFilmPurchaseRecords,
  MoneyError,
  parseFilmPurchaseSeller,
  parseFilmSaleState,
  readFilmPurchaseBySale,
  readFilmPurchaseRecord,
  readFilmSaleRecord,
  restorePostedFilmPurchaseRecord,
  updateFilmPurchaseRecord,
  type FilmPurchaseFromSale,
  type FilmPurchaseRow,
  type FilmSaleRow,
  type FilmTradeView,
} from "../../cash/public.ts";
import {
  isInputError,
  MICROS,
  readBody,
  recordChange,
  textOrNull,
  type Actor,
  type Env,
} from "../../platform/public.ts";
import {
  appendStockMovements,
  parseMicros,
  parsePrice,
  SupplyError,
  type StockMovement,
} from "../../supply/public.ts";
import {
  forbidden,
  json,
  permissionLevel,
  readJsonRecord,
  sessionFor,
  unauthorized,
} from "./session.ts";
import { moneyFail } from "./vouchers.ts";

function quantityOf(micros: number): number {
  return Number(micros) / MICROS;
}

function purchaseView(
  row: FilmPurchaseRow,
  materialName: string,
  materialFullName: string | null,
  partnerName: string | null,
  partnerFullName: string | null,
): FilmTradeView {
  return {
    id: row.id,
    kind: "purchase",
    code: row.code,
    seller: parseFilmPurchaseSeller(row.seller),
    partnerId: row.partnerId,
    partnerName,
    partnerFullName,
    filmSaleId: row.filmSaleId,
    materialId: row.materialId,
    materialName,
    materialFullName,
    quantity: quantityOf(row.quantityMicros),
    unitPrice: Number(row.unitPrice),
    subtotal: Number(row.subtotal),
    vatRate: FILM_SALE_VAT_RATE,
    vat: Number(row.vatAmount),
    total: Number(row.total),
    state: parseFilmSaleState(row.state),
    note: row.note,
    createdAt: row.createdAt.toISOString(),
    month: hoChiMinhMonth(row.createdAt),
  };
}

export function filmPurchaseViewsFrom(
  rows: readonly FilmPurchaseRow[],
  materials: readonly CatalogMaterial[],
  partners: readonly CatalogPartner[],
): FilmTradeView[] {
  const materialById = new Map(
    materials.map((material) => [material.id, material]),
  );
  const partnerById = new Map(partners.map((partner) => [partner.id, partner]));
  return rows.map((row) => {
    const material = materialById.get(row.materialId);
    const partner =
      row.partnerId === null ? undefined : partnerById.get(row.partnerId);
    return purchaseView(
      row,
      material?.name ?? row.materialId,
      material ? externalName(material.fullName, material.name) : null,
      row.partnerId === null ? null : (partner?.name ?? row.partnerId),
      row.partnerId === null ? null : (partner?.fullName ?? null),
    );
  });
}

export async function filmPurchaseViews(env: Env): Promise<FilmTradeView[]> {
  const [rows, materials, partners] = await Promise.all([
    listFilmPurchaseRecords(env),
    listMaterials(env),
    listPartners(env),
  ]);
  return filmPurchaseViewsFrom(rows, materials, partners);
}

async function assertFilmMaterial(
  env: Env,
  materialId: string | null,
): Promise<string> {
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
      "film trade names an active film material counted in kilograms",
    );
  }
  return materialId;
}

async function assertCustomerPartner(
  env: Env,
  partnerId: string | null,
): Promise<string> {
  if (partnerId === null)
    throw new MoneyError("invalid_partner", "a film trade partner is required");
  const partner = await readPartner(env, partnerId);
  if (!partner?.active || !partner.isCustomer) {
    throw new MoneyError(
      "invalid_partner",
      `${partnerId} names no active customer partner`,
    );
  }
  return partnerId;
}

function parseAmounts(raw: Record<string, unknown>): {
  quantityMicros: number;
  unitPrice: number;
} {
  try {
    const quantityMicros = parseMicros(raw.quantity, "kg");
    const unitPrice = parsePrice(raw.unitPrice);
    if (filmSaleTotals(quantityMicros, unitPrice).subtotal <= 0) {
      throw new MoneyError(
        "invalid_film_sale",
        "film trade subtotal must be above zero",
      );
    }
    return { quantityMicros, unitPrice };
  } catch (error) {
    if (error instanceof SupplyError) {
      throw new MoneyError(
        "invalid_film_sale",
        "Giao dịch màng cần số kilogam và đơn giá nguyên dương trong giới hạn an toàn",
      );
    }
    throw error;
  }
}

function projectionInput(sale: FilmSaleRow): FilmPurchaseFromSale {
  return {
    seller: "blowing_machine",
    partnerId: null,
    filmSaleId: sale.id,
    materialId: sale.materialId,
    quantityMicros: sale.quantityMicros,
    unitPrice: sale.unitPrice,
    note: sale.note,
  };
}

function projectionMovements(
  purchaseId: string,
  materialId: string,
  quantityMicros: number,
  move: StockMovement["move"],
): StockMovement {
  return {
    move,
    materialId,
    productId: null,
    warehouse: "van_phat",
    unit: "kg",
    quantityMicros: move === "receipt" ? quantityMicros : -quantityMicros,
    referenceType: "film_purchase",
    referenceId: purchaseId,
    referenceLineId: null,
  };
}

export async function syncFilmPurchaseForSale(
  env: Env,
  sale: FilmSaleRow,
  actor: Actor,
  employeeId: string,
  now: Date,
): Promise<void> {
  const existing = await readFilmPurchaseBySale(env, sale.id);
  const wanted =
    sale.buyer === "van_phat" &&
    sale.partnerId === null &&
    sale.state === "posted";

  if (!wanted) {
    if (existing === null || existing.state !== "posted") return;
    const claimed = await claimCancelFilmPurchaseRecord(env, existing.id, now);
    if (!claimed) return;
    try {
      await appendStockMovements(
        env,
        employeeId,
        [
          projectionMovements(
            existing.id,
            existing.materialId,
            existing.quantityMicros,
            "film_purchase_cancel",
          ),
        ],
        sale.createdAt,
      );
    } catch (error) {
      await restorePostedFilmPurchaseRecord(env, existing.id, now).catch(
        () => undefined,
      );
      throw error;
    }
    return;
  }

  const input = projectionInput(sale);
  if (existing === null) {
    const created = await createFilmPurchaseRecord(
      env,
      input,
      employeeId,
      sale.createdAt,
    );
    await recordChange(
      env,
      actor,
      {
        entity: "film_purchase",
        entityId: created.id,
        field: "state",
        before: null,
        after: created.state,
      },
      sale.createdAt,
    );
    await appendStockMovements(
      env,
      employeeId,
      [
        projectionMovements(
          created.id,
          created.materialId,
          created.quantityMicros,
          "receipt",
        ),
      ],
      sale.createdAt,
    );
    return;
  }

  const updated = await updateFilmPurchaseRecord(
    env,
    existing.id,
    { ...input, note: sale.note },
    now,
  );
  const movements: StockMovement[] = [];
  if (existing.state === "posted") {
    movements.push(
      projectionMovements(
        existing.id,
        existing.materialId,
        existing.quantityMicros,
        "film_purchase_cancel",
      ),
    );
  }
  movements.push(
    projectionMovements(
      updated.id,
      updated.materialId,
      updated.quantityMicros,
      "receipt",
    ),
  );
  await appendStockMovements(env, employeeId, movements, sale.createdAt);
}

export async function createFilmPurchase(
  env: Env,
  request: Request,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_film_purchase") !== "allow")
    return forbidden();
  try {
    const raw = await readBody(request);
    const seller = raw.seller;
    if (seller === "blowing_machine") {
      const filmSaleId = textOrNull(raw.filmSaleId);
      if (filmSaleId === null)
        throw new MoneyError(
          "invalid_film_sale",
          "a machine purchase names its film sale",
        );
      const sale = await readFilmSaleRecord(env, filmSaleId);
      if (sale === null)
        throw new MoneyError("film_sale_not_found", filmSaleId);
      if (sale.buyer !== "van_phat" || sale.state !== "posted") {
        throw new MoneyError(
          "invalid_film_sale_state",
          `${sale.code} is not a posted Vạn Phát sale`,
        );
      }
      await assertBlowingMonthOpen(env, "blowing_machine", sale.createdAt);
      const existing = await readFilmPurchaseBySale(env, sale.id);
      if (existing !== null) {
        const view = (await filmPurchaseViews(env)).find(
          (row) => row.id === existing.id,
        );
        if (!view) throw new MoneyError("film_sale_not_found", existing.id);
        return json({ purchase: view }, 200);
      }
      await syncFilmPurchaseForSale(
        env,
        sale,
        session.actor,
        session.employeeId,
        now,
      );
      const stored = await readFilmPurchaseBySale(env, sale.id);
      if (!stored) throw new MoneyError("film_sale_not_found", sale.id);
      const view = (await filmPurchaseViews(env)).find(
        (row) => row.id === stored.id,
      );
      if (!view) throw new MoneyError("film_sale_not_found", stored.id);
      return json({ purchase: view }, 201);
    }
    if (seller !== "tue_nhi") {
      throw new MoneyError(
        "invalid_film_sale",
        `${String(seller)} is not a film purchase seller`,
      );
    }
    const partnerId = await assertCustomerPartner(
      env,
      textOrNull(raw.partnerId),
    );
    const materialId = await assertFilmMaterial(
      env,
      textOrNull(raw.materialId),
    );
    const { quantityMicros, unitPrice } = parseAmounts(raw);
    await assertBlowingMonthOpen(env, "blowing_machine", now);
    const stored = await createFilmPurchaseRecord(
      env,
      {
        seller: "tue_nhi",
        partnerId,
        filmSaleId: null,
        materialId,
        quantityMicros,
        unitPrice,
        note: textOrNull(raw.note),
      },
      session.employeeId,
      now,
    );
    await recordChange(env, session.actor, {
      entity: "film_purchase",
      entityId: stored.id,
      field: "state",
      before: null,
      after: stored.state,
    });
    await appendStockMovements(
      env,
      session.employeeId,
      [
        projectionMovements(
          stored.id,
          stored.materialId,
          stored.quantityMicros,
          "receipt",
        ),
      ],
      now,
    );
    const view = (await filmPurchaseViews(env)).find(
      (row) => row.id === stored.id,
    );
    if (!view) throw new MoneyError("film_sale_not_found", stored.id);
    return json({ purchase: view }, 201);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}

export async function listFilmPurchases(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_film_purchase") !== "allow")
    return forbidden();
  return json({ purchases: await filmPurchaseViews(env) }, 200);
}

export async function cancelFilmPurchase(
  env: Env,
  request: Request,
  purchaseId: string,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_film_purchase") !== "allow")
    return forbidden();
  try {
    const current = await readFilmPurchaseRecord(env, purchaseId);
    if (current === null)
      throw new MoneyError("film_sale_not_found", purchaseId);
    if (current.state !== "posted") {
      throw new MoneyError(
        "invalid_film_sale_state",
        `${current.code} is not cancellable`,
      );
    }
    await assertBlowingMonthOpen(env, "blowing_machine", current.createdAt);
    const raw = await readJsonRecord(request);
    const reason =
      raw !== null && typeof raw === "object" ? textOrNull(raw.reason) : null;
    if (reason === null)
      throw new MoneyError(
        "missing_reason",
        "cancelling a film purchase requires a reason",
      );
    const claimed = await claimCancelFilmPurchaseRecord(env, current.id, now);
    if (!claimed) {
      throw new MoneyError(
        "invalid_film_sale_state",
        `${current.code} is not cancellable`,
      );
    }
    try {
      await appendStockMovements(
        env,
        session.employeeId,
        [
          projectionMovements(
            current.id,
            current.materialId,
            current.quantityMicros,
            "film_purchase_cancel",
          ),
        ],
        current.createdAt,
      );
    } catch (error) {
      await restorePostedFilmPurchaseRecord(env, current.id, now).catch(
        () => undefined,
      );
      throw error;
    }
    const stored = await readFilmPurchaseRecord(env, current.id);
    if (stored === null) {
      throw new MoneyError("film_sale_not_found", current.id);
    }
    await recordChange(env, session.actor, {
      entity: "film_purchase",
      entityId: current.id,
      field: "state",
      before: current.state,
      after: stored.state,
      reason,
    });
    const view = (await filmPurchaseViews(env)).find(
      (row) => row.id === stored.id,
    );
    if (!view) throw new MoneyError("film_sale_not_found", stored.id);
    return json({ purchase: view }, 200);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}
