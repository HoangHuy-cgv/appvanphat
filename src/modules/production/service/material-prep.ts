import { and, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { isOneOf, type Env } from "../../platform/public.ts";
import { salesOrderLine } from "../../sales/public.ts";
import { purchaseOrder } from "../../supply/public.ts";
import {
  PREP_STATUSES,
  PREP_TRACKS,
  type MaterialPrep,
  type PrepEntry,
} from "../model/material-prep.ts";
import { ProductionError } from "../model/production.ts";
import { pouchMaterialPrep } from "../schema.ts";
import { optionalText } from "./session.ts";
import type { WorkOrderRow } from "./store.ts";

export function prepLineId(order: WorkOrderRow): string | null {
  return order.productGroup === "laminated_pouch" &&
    (order.printType === "offset" || order.printType === "rotogravure") &&
    order.route === "in_house"
    ? order.salesOrderLineId
    : null;
}

export async function readMaterialPrep(
  env: Env,
  order: WorkOrderRow,
): Promise<MaterialPrep | null> {
  const lineId = prepLineId(order);
  if (lineId === null) return null;

  const pending: PrepEntry = {
    status: "pending",
    note: null,
    widthMm: null,
    purchaseOrderCode: null,
  };
  const prep: MaterialPrep = {
    printedFilm: pending,
    plainFilmSlitting: pending,
    bottomFilm: pending,
  };
  const rows = await drizzle(env.DB)
    .select({
      track: pouchMaterialPrep.track,
      status: pouchMaterialPrep.status,
      note: pouchMaterialPrep.note,
      widthMm: pouchMaterialPrep.widthMm,
      purchaseOrderCode: purchaseOrder.code,
    })
    .from(pouchMaterialPrep)
    .leftJoin(
      purchaseOrder,
      eq(pouchMaterialPrep.purchaseOrderId, purchaseOrder.id),
    )
    .where(eq(pouchMaterialPrep.salesOrderLineId, lineId))
    .all();
  for (const { track, ...entry } of rows) prep[track] = entry;
  return prep;
}

export async function saveMaterialPrep(
  env: Env,
  order: WorkOrderRow,
  track: string,
  body: Record<string, unknown>,
) {
  const salesOrderLineId = prepLineId(order);
  if (salesOrderLineId === null || order.state === "cancel") {
    throw new ProductionError(
      "invalid_work_order_state",
      "work order cannot update material prep",
    );
  }
  if (!isOneOf(PREP_TRACKS, track)) {
    throw new ProductionError("invalid_step", "unknown material prep track");
  }
  const status = body.status;
  if (!isOneOf(PREP_STATUSES[track], status)) {
    throw new ProductionError("invalid_step", "invalid material prep status");
  }
  const widthMm = track === "printedFilm" ? (body.widthMm ?? null) : null;
  if (
    widthMm !== null &&
    (typeof widthMm !== "number" ||
      !Number.isSafeInteger(widthMm) ||
      widthMm <= 0)
  ) {
    throw new ProductionError(
      "invalid_material",
      "print width must be a positive integer",
    );
  }

  const db = drizzle(env.DB);
  const code =
    track === "printedFilm" ? optionalText(body.purchaseOrderCode) : null;
  const po =
    code === null
      ? null
      : await db
          .select({ id: purchaseOrder.id })
          .from(purchaseOrder)
          .where(eq(purchaseOrder.code, code))
          .get();
  if (code !== null && !po) {
    throw new ProductionError(
      "invalid_material",
      "purchase order code does not exist",
    );
  }
  const entry = {
    status,
    note: optionalText(body.note),
    widthMm,
    purchaseOrderId: po?.id ?? null,
  };
  await db
    .insert(pouchMaterialPrep)
    .values({ salesOrderLineId, track, ...entry })
    .onConflictDoUpdate({
      target: [pouchMaterialPrep.salesOrderLineId, pouchMaterialPrep.track],
      set: entry,
    });
}

export async function syncPrintedFilmPrep(
  env: Env,
  input: {
    purchaseOrderId: string;
    salesOrderLineIds: readonly string[];
    status: "ordered" | "ready";
  },
): Promise<void> {
  const uniqueIds = [
    ...new Set(input.salesOrderLineIds.filter((id) => id !== "")),
  ];
  if (uniqueIds.length === 0) return;
  const db = drizzle(env.DB);
  const eligible = await db
    .select({ id: salesOrderLine.id })
    .from(salesOrderLine)
    .where(
      and(
        inArray(salesOrderLine.id, uniqueIds),
        eq(salesOrderLine.productGroup, "laminated_pouch"),
        eq(salesOrderLine.route, "in_house"),
        inArray(salesOrderLine.printType, ["offset", "rotogravure"]),
      ),
    )
    .all();
  if (eligible.length === 0) return;
  for (const line of eligible) {
    await db
      .insert(pouchMaterialPrep)
      .values({
        salesOrderLineId: line.id,
        track: "printedFilm",
        status: input.status,
        purchaseOrderId: input.purchaseOrderId,
      })
      .onConflictDoUpdate({
        target: [pouchMaterialPrep.salesOrderLineId, pouchMaterialPrep.track],
        set:
          input.status === "ready"
            ? {
                status: "ready",
                purchaseOrderId: input.purchaseOrderId,
              }
            : {
                status: sql`case when ${pouchMaterialPrep.status} = 'ready' then 'ready' else 'ordered' end`,
                purchaseOrderId: sql`case when ${pouchMaterialPrep.status} = 'ready' then ${pouchMaterialPrep.purchaseOrderId} else ${input.purchaseOrderId} end`,
              },
      });
  }
}
