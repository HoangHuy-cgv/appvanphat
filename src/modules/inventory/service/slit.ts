import { findOrCreateSlitFilmMaterial } from "../../catalog/public.ts";
import { allocateCode, type Env } from "../../platform/public.ts";
import {
  availableStockMicros,
  parseMicros,
  guardedStockLedgerStatement,
  SupplyError,
  toQuantity,
} from "../../supply/public.ts";
import { InventoryError } from "../model/inventory.ts";
import { loadItemCatalog } from "./items.ts";
import { json, optionalText, readBody, withSession } from "./session.ts";

const SLIT_ROLES: readonly string[] = [
  "director",
  "workshop_manager",
  "warehouse",
  "accountant",
];

function parsePositiveInt(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new InventoryError(
      "invalid_quantity",
      `${label} must be a positive integer`,
    );
  }
  return value;
}

export async function slitFilmRoll(
  env: Env,
  request: Request,
  now: Date = new Date(),
): Promise<Response> {
  return withSession(env, request, { screen: false }, async (session) => {
    if (!SLIT_ROLES.includes(session.role)) {
      return json({ error: "no_permission" }, 403);
    }
    const body = await readBody(request);
    const sourceMaterialId = optionalText(body.sourceMaterialId);
    if (sourceMaterialId === null) {
      throw new InventoryError(
        "item_not_found",
        "slitFilmRoll requires sourceMaterialId",
      );
    }

    const lengthMicros = parseMicros(body.lengthMeters, "meter", false);
    const targetWidthMm = parsePositiveInt(body.targetWidthMm, "targetWidthMm");
    const cutCount = parsePositiveInt(body.cutCount, "cutCount");
    const offcutWidthMm =
      body.offcutWidthMm === undefined || body.offcutWidthMm === null
        ? null
        : parsePositiveInt(body.offcutWidthMm, "offcutWidthMm");
    const note = optionalText(body.note);

    const catalog = await loadItemCatalog(env);
    const source = catalog.materials.get(sourceMaterialId);
    if (!source) {
      throw new InventoryError(
        "item_not_found",
        `${sourceMaterialId} names no material`,
      );
    }
    if (!source.active) {
      throw new InventoryError(
        "item_inactive",
        `${sourceMaterialId} left the active list`,
      );
    }
    if (source.group !== "film") {
      throw new InventoryError(
        "invalid_group",
        `${sourceMaterialId} is not a film material`,
      );
    }
    if (source.unit !== null && source.unit !== "meter") {
      throw new InventoryError(
        "invalid_quantity",
        `${sourceMaterialId} must use meter unit for slitting`,
      );
    }
    const totalUsedWidthMm = targetWidthMm * cutCount + (offcutWidthMm ?? 0);
    if (source.widthMm !== null && totalUsedWidthMm > source.widthMm) {
      throw new InventoryError(
        "invalid_quantity",
        `slit total width ${totalUsedWidthMm}mm exceeds source width ${source.widthMm}mm`,
      );
    }

    const availableMicros = await availableStockMicros(
      env,
      "van_phat",
      sourceMaterialId,
      null,
    );
    if (availableMicros < lengthMicros) {
      throw new SupplyError(
        "negative_stock",
        "available stock in van_phat cannot cover slit lengthMeters",
      );
    }

    const targetMaterial = await findOrCreateSlitFilmMaterial(env, {
      sourceMaterialId,
      widthMm: targetWidthMm,
      isOffcut: false,
      now,
    });
    if (targetMaterial.id === sourceMaterialId) {
      throw new InventoryError(
        "no_change",
        "target film material matches source material",
      );
    }
    const offcutMaterial =
      offcutWidthMm === null
        ? null
        : await findOrCreateSlitFilmMaterial(env, {
            sourceMaterialId,
            widthMm: offcutWidthMm,
            isOffcut: true,
            now,
          });

    const id = crypto.randomUUID();
    const allocated = await allocateCode(env, {
      request: { kind: "document", prefix: "KK" },
      requestId: id,
      at: now,
    });
    const at = Math.floor(now.getTime() / 1000);
    const writeAdjustment = env.DB.prepare(
      "insert into stock_adjustment (id, code, material_id, product_id, warehouse, unit, book_quantity_micros, actual_quantity_micros, delta_micros, note, created_by, created_at) " +
        "select ?, ?, ?, null, 'van_phat', 'meter', available, available - ?, -?, ?, ?, ? " +
        "from (select " +
        "(select coalesce(sum(quantity_micros), 0) from stock_ledger_entry where warehouse = 'van_phat' and material_id = ? and product_id is null) - " +
        "(select coalesce(sum(quantity_micros), 0) from material_reservation where material_id = ?) as available) " +
        "where available >= ?",
    ).bind(
      id,
      allocated.code,
      sourceMaterialId,
      lengthMicros,
      lengthMicros,
      note,
      session.employeeId,
      at,
      sourceMaterialId,
      sourceMaterialId,
      lengthMicros,
    );

    // The adjustment and all ledger rows commit together. A skipped adjustment
    // leaves no row for the ledger inserts to match.
    const adjustmentExists =
      "exists (select 1 from stock_adjustment where id = ?)";
    const statements = [
      writeAdjustment,
      guardedStockLedgerStatement(
        env,
        session.employeeId,
        {
          move: "adjustment",
          materialId: sourceMaterialId,
          productId: null,
          warehouse: "van_phat",
          unit: "meter",
          quantityMicros: -lengthMicros,
          referenceType: "adjustment",
          referenceId: id,
          referenceLineId: null,
        },
        now,
        adjustmentExists,
        id,
      ),
      guardedStockLedgerStatement(
        env,
        session.employeeId,
        {
          move: "adjustment",
          materialId: targetMaterial.id,
          productId: null,
          warehouse: "van_phat",
          unit: "meter",
          quantityMicros: lengthMicros * cutCount,
          referenceType: "adjustment",
          referenceId: id,
          referenceLineId: null,
        },
        now,
        adjustmentExists,
        id,
      ),
    ];

    if (offcutMaterial !== null) {
      statements.push(
        guardedStockLedgerStatement(
          env,
          session.employeeId,
          {
            move: "adjustment",
            materialId: offcutMaterial.id,
            productId: null,
            warehouse: "van_phat",
            unit: "meter",
            quantityMicros: lengthMicros,
            referenceType: "adjustment",
            referenceId: id,
            referenceLineId: null,
          },
          now,
          adjustmentExists,
          id,
        ),
      );
    }

    const [adjustment] = await env.DB.batch(statements);
    if (!adjustment) throw new Error("Missing slit adjustment batch result");
    if (adjustment.meta.changes === 0) {
      throw new SupplyError(
        "negative_stock",
        "available stock in van_phat cannot cover slit lengthMeters",
      );
    }

    return json(
      {
        slit: {
          id,
          code: allocated.code,
          sourceMaterialId,
          targetMaterial,
          offcutMaterial,
          lengthMeters: toQuantity(lengthMicros),
          cutCount,
          targetQuantityMeters: toQuantity(lengthMicros * cutCount),
          offcutQuantityMeters:
            offcutMaterial === null ? 0 : toQuantity(lengthMicros),
        },
      },
      201,
    );
  });
}
