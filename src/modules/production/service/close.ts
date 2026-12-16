import type { Env } from "../../platform/public.ts";
import type { StockUnit } from "../../supply/public.ts";
import { proratedRequirement, unusedMicros } from "../model/production.ts";
import { producedMicrosOf } from "./board.ts";
import {
  guardedIssueStatement,
  workOrderMovement,
  type ProductionContext,
} from "./context.ts";
import { lineLedgerStatements } from "./ledger.ts";

type ReturnLine = {
  materialId: string;
  productId: string | null;
  unit: StockUnit;
  quantityMicros: number;
  lineId: string | null;
};

function unitOf(context: ProductionContext, materialId: string): StockUnit {
  return context.catalogMaterials.get(materialId)?.unit ?? "kg";
}

function returnLines(
  context: ProductionContext,
  produced: number,
): ReturnLine[] {
  const planByMaterial = new Map(
    context.materials.map((line) => [line.materialId, line]),
  );
  const issued = new Map<string, number>();
  for (const issue of context.issues) {
    issued.set(
      issue.materialId,
      (issued.get(issue.materialId) ?? 0) + issue.quantityMicros,
    );
  }
  const lines: ReturnLine[] = [];
  for (const [materialId, net] of issued) {
    const line = planByMaterial.get(materialId);
    const required =
      line === undefined
        ? 0
        : proratedRequirement(
            line.quantityMicros,
            produced,
            context.order.quantityMicros,
          );
    const unused = unusedMicros(net, required);
    if (unused <= 0) continue;
    lines.push({
      materialId,
      productId: line?.productId ?? null,
      unit: unitOf(context, materialId),
      quantityMicros: unused,
      lineId: line?.id ?? null,
    });
  }
  return lines;
}

export async function closeOrderPlan(
  env: Env,
  context: ProductionContext,
  input: {
    state: "done" | "cancel";
    producedMicros: number;
    createdBy: string;
    seconds: number;
    precondition: { sql: string; params: readonly unknown[] };
  },
): Promise<{
  movements: ReturnType<typeof workOrderMovement>[];
  statements: D1PreparedStatement[];
  claimIndex: number;
  guard: { sql: string; params: readonly unknown[] };
}> {
  const returns = returnLines(context, input.producedMicros);
  const guard = {
    sql: `exists (select 1 from work_order where ${input.precondition.sql})`,
    params: input.precondition.params,
  };
  const ledger = lineLedgerStatements(
    env,
    context.order,
    { kind: "close" },
    input.seconds,
    guard,
  );
  const movements = returns.map((line) =>
    workOrderMovement({
      move: "issue_return",
      materialId: line.materialId,
      productId: line.productId,
      warehouse: "van_phat",
      unit: line.unit,
      quantityMicros: line.quantityMicros,
      workOrderId: context.order.id,
      lineId: line.lineId,
    }),
  );
  const statements: D1PreparedStatement[] = [
    ...returns.map((line) =>
      guardedIssueStatement(
        env,
        {
          workOrderId: context.order.id,
          kind: "issue_return",
          materialId: line.materialId,
          productId: line.productId,
          unit: line.unit,
          quantityMicros: -line.quantityMicros,
          createdBy: input.createdBy,
          seconds: input.seconds,
        },
        guard,
      ),
    ),
    ...ledger,
  ];
  if (input.state === "done") {
    statements.push(
      env.DB.prepare(
        `update work_order set state = 'done', done_at = ?, updated_at = ? where ${input.precondition.sql}`,
      ).bind(input.seconds, input.seconds, ...input.precondition.params),
    );
  } else {
    statements.push(
      env.DB.prepare(
        `update work_order set state = 'cancel', updated_at = ? where ${input.precondition.sql}`,
      ).bind(input.seconds, ...input.precondition.params),
    );
  }
  return {
    movements,
    statements,
    claimIndex: returns.length + ledger.length,
    guard,
  };
}

export function closeProducedMicros(context: ProductionContext): number {
  return producedMicrosOf(context.order, context.stages);
}
