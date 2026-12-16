import { listMaterials } from "../../catalog/public.ts";
import { assertBlowingMonthOpen, hoChiMinhMonth } from "../../cash/public.ts";
import { allocateCode, type Env } from "../../platform/public.ts";
import {
  parseMicros,
  stockLedgerStatement,
  SupplyError,
  toQuantity,
} from "../../supply/public.ts";
import { InventoryError } from "../model/inventory.ts";
import type { BlowingOutputView } from "../model/blowing-output.ts";
import { json, optionalText, readBody, withSession } from "./session.ts";

type OutputRow = {
  id: string;
  code: string;
  material_id: string;
  quantity_micros: number;
  note: string | null;
  created_by: string;
  created_at: number;
};

function outputView(
  row: OutputRow,
  materialName: string,
  materialFullName: string | null = null,
): BlowingOutputView {
  const createdAt = new Date(Number(row.created_at) * 1000);
  return {
    id: row.id,
    code: row.code,
    materialId: row.material_id,
    materialName,
    materialFullName,
    quantity: toQuantity(Number(row.quantity_micros)),
    note: row.note,
    createdBy: row.created_by,
    createdAt: createdAt.toISOString(),
    month: hoChiMinhMonth(createdAt),
  };
}

export async function recordBlowingOutput(
  env: Env,
  request: Request,
  now: Date = new Date(),
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "record_stock_adjustment" },
    async (session) => {
      const body = await readBody(request);
      const materialId = optionalText(body.materialId);
      const materials = await listMaterials(env);
      const material = materials.find((item) => item.id === materialId);
      if (
        materialId === null ||
        material === undefined ||
        !material.active ||
        material.group !== "film" ||
        material.unit !== "kg"
      ) {
        throw new InventoryError(
          "invalid_blowing_output",
          "blowing output names an active film material counted in kilograms",
        );
      }
      let quantityMicros: number;
      try {
        quantityMicros = parseMicros(body.quantity, "kg");
      } catch (error) {
        if (error instanceof SupplyError) {
          throw new InventoryError(
            "invalid_blowing_output",
            "blowing output quantity must be positive kilograms",
          );
        }
        throw error;
      }
      await assertBlowingMonthOpen(env, "blowing_machine", now);

      const id = crypto.randomUUID();
      const allocated = await allocateCode(env, {
        request: { kind: "document", prefix: "SL" },
        requestId: `blowing-output:${id}`,
        at: now,
      });
      const note = optionalText(body.note);
      const at = Math.floor(now.getTime() / 1000);
      const writeOutput = env.DB.prepare(
        "insert into blowing_output (id, code, material_id, quantity_micros, unit, warehouse, note, created_by, created_at) values (?, ?, ?, ?, 'kg', 'blowing_machine', ?, ?, ?)",
      ).bind(
        id,
        allocated.code,
        materialId,
        quantityMicros,
        note,
        session.employeeId,
        at,
      );
      const writeLedger = stockLedgerStatement(
        env,
        session.employeeId,
        {
          move: "production_in",
          materialId,
          productId: null,
          warehouse: "blowing_machine",
          unit: "kg",
          quantityMicros,
          referenceType: "blowing_output",
          referenceId: id,
          referenceLineId: null,
        },
        now,
      );
      await env.DB.batch([writeOutput, writeLedger]);
      return json(
        {
          output: outputView(
            {
              id,
              code: allocated.code,
              material_id: materialId,
              quantity_micros: quantityMicros,
              note,
              created_by: session.employeeId,
              created_at: at,
            },
            material.name,
            material.fullName,
          ),
        },
        201,
      );
    },
  );
}

export async function listBlowingOutputs(
  env: Env,
  request: Request,
): Promise<Response> {
  return withSession(env, request, { screen: true }, async () => {
    const result = await env.DB.prepare(
      "select id, code, material_id, quantity_micros, note, created_by, created_at from blowing_output order by created_at desc, id desc",
    ).all<OutputRow>();
    const materials = await listMaterials(env);
    const byId = new Map(materials.map((material) => [material.id, material]));
    const outputs = (result.results ?? []).map((row) => {
      const material = byId.get(row.material_id);
      return outputView(
        row,
        material?.name ?? row.material_id,
        material?.fullName ?? null,
      );
    });
    return json({ outputs }, 200);
  });
}
