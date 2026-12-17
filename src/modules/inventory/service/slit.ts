import {
  listMaterials,
  findOrCreateSlitFilmMaterial,
} from "../../catalog/public.ts";
import { allocateCode, type Env } from "../../platform/public.ts";
import {
  availableStockMicros,
  parseMicros,
  readStockPeriodTotals,
  guardedStockLedgerStatement,
  SupplyError,
  toQuantity,
} from "../../supply/public.ts";
import { InventoryError } from "../model/inventory.ts";
import { loadItemCatalog } from "./items.ts";
import { json, optionalText, readBody, withSession } from "./session.ts";

export function canSlitFilm(role: string): boolean {
  return ["director", "workshop_manager", "warehouse", "accountant"].includes(
    role,
  );
}

export type SlitSource = {
  id: string;
  name: string;
  widthMm: number;
  closingQuantity: number;
};

export async function slitSources(
  env: Env,
  request: Request,
): Promise<Response> {
  return withSession(env, request, { screen: false }, async (session) => {
    if (!canSlitFilm(session.role))
      return json({ error: "no_permission" }, 403);
    const [materials, totals] = await Promise.all([
      listMaterials(env),
      readStockPeriodTotals(env, 0, Math.floor(Date.now() / 1000) + 1),
    ]);
    const stock = new Map(
      totals
        .filter(
          (row) =>
            row.warehouse === "van_phat" &&
            row.productId === null &&
            row.unit === "meter",
        )
        .map((row) => [
          row.materialId,
          row.inMicros - row.outMicros + row.openingMicros,
        ]),
    );
    const sources = materials.flatMap((material): SlitSource[] => {
      const closing = stock.get(material.id) ?? 0;
      return material.active &&
        material.group === "film" &&
        material.widthMm !== null &&
        (material.unit === "meter" || material.unit === null) &&
        closing > 0
        ? [
            {
              id: material.id,
              name: material.name,
              widthMm: material.widthMm,
              closingQuantity: toQuantity(closing),
            },
          ]
        : [];
    });
    return json({ sources }, 200);
  });
}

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
  resolveWorkOrder?: (id: string) => Promise<string | null>,
): Promise<Response> {
  return withSession(env, request, { screen: false }, async (session) => {
    if (!canSlitFilm(session.role)) {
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
    const userNote = optionalText(body.note);
    const workOrderId = optionalText(body.workOrderId);
    const workOrderCode =
      workOrderId === null ? null : await resolveWorkOrder?.(workOrderId);
    if (workOrderId !== null && !workOrderCode) {
      return json({ error: "invalid_work_order_state" }, 400);
    }
    const trimScrapKg =
      body.trimScrapKg == null
        ? null
        : toQuantity(parseMicros(body.trimScrapKg, "kg"));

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
    if (
      !Number.isSafeInteger(totalUsedWidthMm) ||
      !Number.isSafeInteger(lengthMicros * cutCount) ||
      (source.widthMm !== null && totalUsedWidthMm > source.widthMm)
    ) {
      throw new InventoryError(
        "invalid_quantity",
        `slit total width ${totalUsedWidthMm}mm exceeds source width ${source.widthMm}mm`,
      );
    }

    const trimWidthMm =
      source.widthMm === null ? null : source.widthMm - totalUsedWidthMm;
    const trim = [
      trimWidthMm !== null && trimWidthMm > 0 ? `${trimWidthMm} mm` : null,
      trimScrapKg === null ? null : `${trimScrapKg} kg`,
    ]
      .filter(Boolean)
      .join(", ");
    const note =
      [
        workOrderCode ? `Lệnh sản xuất ${workOrderCode}` : null,
        trim ? `Phế biên: ${trim}` : null,
        userNote,
      ]
        .filter(Boolean)
        .join(" · ") || null;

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
          referenceLineId: workOrderId,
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
          referenceLineId: workOrderId,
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
            referenceLineId: workOrderId,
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
          workOrderId,
          workOrderCode: workOrderCode ?? null,
          trimWidthMm,
          trimScrapKg,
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
