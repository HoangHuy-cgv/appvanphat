import type { Env } from "../../platform/public.ts";
import { isOneOf, isRecord, staleEditResponse } from "../../platform/public.ts";
import {
  allocateCode,
  listChanges,
  runBatchChanges,
} from "../../platform/public.ts";
import {
  listMaterials,
  readBomLines,
  readProducts,
  type CatalogMaterial,
  type CatalogProduct,
} from "../../catalog/public.ts";
import type { StockUnit } from "../../supply/public.ts";
import { toQuantity } from "../../supply/public.ts";
import {
  guardedStockLedgerStatement,
  isLedgerGuardAbort,
  releaseWorkOrderReservation,
} from "../../supply/public.ts";
import {
  allStagesDone,
  parseQuantityMicros,
  productUnit,
  requiredMicros,
  WORK_ORDER_ORIGINS,
  ProductionError,
  type WorkOrderOrigin,
} from "../model/production.ts";
import {
  currentStageOf,
  planFor,
  readSalesIndex,
  settlementBlocked,
  stageTargetMicros,
  suggestTargetFor,
  type SalesIndex,
} from "./board.ts";
import { closeOrderPlan, closeProducedMicros } from "./close.ts";
import {
  assertIssueCovered,
  guardedIssueStatement,
  loadContext,
  workOrderMovement,
  workOrderStateGuard,
  type ProductionContext,
} from "./context.ts";
import { readMaterialPrep, saveMaterialPrep } from "./material-prep.ts";
import { lineLedgerStatements } from "./ledger.ts";
import { json, optionalText, readBody, withSession } from "./session.ts";
import { readWorkOrderRow } from "./store.ts";
import { workOrderView } from "./views.ts";

type MaterialPlan = {
  materialId: string;
  unit: StockUnit;
  quantityMicros: number;
};

function unitOf(material: CatalogMaterial | undefined): StockUnit {
  return material?.unit ?? "kg";
}

export async function viewOf(
  env: Env,
  context: ProductionContext,
  sales: SalesIndex,
) {
  const order = context.order;
  const salesOrder =
    order.salesOrderId === null
      ? null
      : (sales.byOrderId.get(order.salesOrderId) ?? null);
  const rework =
    order.reworkOfId === null
      ? null
      : await readWorkOrderRow(env, order.reworkOfId);
  const history = await listChanges(env, "work_order", order.id);
  const current = currentStageOf(context.stages);
  const hasLaminate = context.stages.some(
    (stage) => stage.stage === "laminate",
  );
  const suggestion = hasLaminate
    ? suggestTargetFor(context.product, order.quantityMicros)
    : null;
  const stored = order.laminateTargetMicros;
  const resolved = stored ?? suggestion;
  return {
    ...workOrderView(context, {
      salesOrderCode: salesOrder?.code ?? null,
      customerName: salesOrder?.customer.name ?? null,
      reworkOfCode: rework?.code ?? null,
      awaitingSettlement: settlementBlocked(order, sales),
      history: history.map((entry) => ({
        field: entry.field,
        before: entry.before,
        after: entry.after,
        reason: entry.reason ?? null,
        at: new Date(Number(entry.at) * 1000).toISOString(),
      })),
      targetOf: (stage) =>
        stageTargetMicros(order, context.stages, stage.stage),
      currentStage: order.state === "draft" ? null : (current?.stage ?? null),
      hasLaminate,
      laminateTarget: hasLaminate
        ? resolved === null
          ? null
          : toQuantity(resolved)
        : null,
      laminateTargetSuggested:
        hasLaminate && stored === null && suggestion !== null,
    }),
    materialPrep: await readMaterialPrep(env, order),
  };
}

async function catalogMap(env: Env): Promise<Map<string, CatalogMaterial>> {
  return new Map(
    (await listMaterials(env)).map((material) => [material.id, material]),
  );
}

async function planLines(
  env: Env,
  productId: string,
  orderedMicros: number,
  catalog: Map<string, CatalogMaterial>,
): Promise<MaterialPlan[]> {
  const lines = (await readBomLines(env, [productId])).get(productId) ?? [];
  return lines.map((line) => ({
    materialId: line.materialId,
    unit: unitOf(catalog.get(line.materialId)),
    quantityMicros: requiredMicros(line.quantityMicros, orderedMicros),
  }));
}

type Creation = {
  origin: WorkOrderOrigin;
  product: CatalogProduct;
  route: string | null;
  salesOrderId: string | null;
  salesOrderLineId: string | null;
  quantityMicros: number;
};

async function creationOf(
  env: Env,
  body: Record<string, unknown>,
  sales: SalesIndex | null,
): Promise<Creation> {
  if (!isOneOf(WORK_ORDER_ORIGINS, body.origin)) {
    throw new ProductionError("invalid_origin", "origin is sales or stock");
  }
  if (body.origin === "sales") {
    const lineId = optionalText(body.salesOrderLineId);
    if (lineId === null)
      throw new ProductionError(
        "line_not_found",
        "a sales work order names its sales line",
      );
    const found = sales?.byLineId.get(lineId);
    if (found === undefined)
      throw new ProductionError(
        "line_not_found",
        `${lineId} names no sales line`,
      );
    if (found.order.state !== "sale") {
      throw new ProductionError(
        "order_not_found",
        `${found.order.code} is not a confirmed order`,
      );
    }
    const product = (await readProducts(env, [found.line.productId])).get(
      found.line.productId,
    );
    if (product === undefined) {
      throw new ProductionError(
        "product_not_found",
        `${found.line.productId} names no product`,
      );
    }
    const unit = productUnit(product.productGroup);
    return {
      origin: "sales",
      product,
      route: found.line.route,
      salesOrderId: found.order.id,
      salesOrderLineId: lineId,
      quantityMicros:
        body.quantity === undefined || body.quantity === null
          ? found.line.quantityMicros
          : parseQuantityMicros(body.quantity, unit),
    };
  }
  const productId = optionalText(body.productId);
  if (productId === null)
    throw new ProductionError(
      "product_not_found",
      "a stock work order names its product",
    );
  const product = (await readProducts(env, [productId])).get(productId);
  if (product === undefined)
    throw new ProductionError(
      "product_not_found",
      `${productId} names no product`,
    );
  if (product.productGroup !== "tui_ngcs") {
    throw new ProductionError(
      "product_not_saleable",
      "a stock work order runs a tui_ngcs product",
    );
  }
  return {
    origin: "stock",
    product,
    route: null,
    salesOrderId: null,
    salesOrderLineId: null,
    quantityMicros: parseQuantityMicros(
      body.quantity,
      productUnit(product.productGroup),
    ),
  };
}

export function getWorkOrder(
  env: Env,
  request: Request,
  id: string,
): Promise<Response> {
  return withSession(env, request, { screen: true }, async () => {
    const context = await loadContext(env, id);
    return json(
      { order: await viewOf(env, context, await readSalesIndex(env)) },
      200,
    );
  });
}

export function updateMaterialPrep(
  env: Env,
  request: Request,
  id: string,
  track: string,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "create_work_order" },
    async () => {
      const context = await loadContext(env, id);
      await saveMaterialPrep(
        env,
        context.order,
        track,
        await readBody(request),
      );
      return json(
        { order: await viewOf(env, context, await readSalesIndex(env)) },
        200,
      );
    },
  );
}

export function createWorkOrder(env: Env, request: Request): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "create_work_order" },
    async (session) => {
      const body = await readBody(request);
      const note = optionalText(body.note);
      const reworkOfId = optionalText(body.reworkOfId);
      if (reworkOfId !== null && note === null) {
        throw new ProductionError(
          "missing_reason",
          "a rework order carries its reason in the note",
        );
      }
      const sales = await readSalesIndex(env);
      const creation = await creationOf(env, body, sales);
      if (reworkOfId !== null) {
        const prior = await readWorkOrderRow(env, reworkOfId);
        if (prior === null) {
          throw new ProductionError(
            "work_order_not_found",
            `${reworkOfId} names no prior work order`,
          );
        }
        if (prior.state !== "done") {
          throw new ProductionError(
            "invalid_work_order_state",
            "a rework order follows a done work order",
          );
        }
        if (prior.salesOrderLineId !== creation.salesOrderLineId) {
          throw new ProductionError(
            "invalid_work_order_state",
            "a rework order runs on the prior sales line",
          );
        }
      }
      if (!creation.product.hasBom) {
        throw new ProductionError(
          "product_not_saleable",
          `${creation.product.name} carries no active BOM`,
        );
      }
      const catalog = await catalogMap(env);
      const stages = planFor(creation.product, creation.origin, creation.route);
      const hasLaminate = stages.includes("laminate");
      let laminateTargetMicros: number | null = null;
      if (hasLaminate) {
        const explicitRaw = body.laminateTargetMeters ?? body.laminateTarget;
        const explicit =
          explicitRaw === undefined || explicitRaw === null
            ? null
            : parseQuantityMicros(explicitRaw, "meter");
        const resolved =
          explicit ??
          suggestTargetFor(creation.product, creation.quantityMicros);
        if (
          resolved === null &&
          creation.product.productGroup === "laminated_roll"
        ) {
          throw new ProductionError(
            "invalid_quantity",
            "a laminate plan carries its target in metres",
          );
        }
        laminateTargetMicros = resolved;
      }
      const plans = await planLines(
        env,
        creation.product.id,
        creation.quantityMicros,
        catalog,
      );
      if (plans.length === 0) {
        throw new ProductionError(
          "product_not_saleable",
          `${creation.product.name} carries no material line`,
        );
      }
      const id = crypto.randomUUID();
      const now = new Date();
      const allocated = await allocateCode(env, {
        request: { kind: "document", prefix: "SX" },
        requestId: `work-order:${id}`,
        at: now,
      });
      const seconds = Math.floor(now.getTime() / 1000);
      const ledger = await lineLedgerStatements(
        env,
        { salesOrderLineId: creation.salesOrderLineId },
        { kind: "open" },
        seconds,
      );
      await env.DB.batch([
        env.DB.prepare(
          "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, " +
            "product_group, print_type, route, quantity_micros, laminate_target_micros, state, note, rework_of_id, " +
            "created_by, created_at, updated_at) " +
            "values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?)",
        ).bind(
          id,
          allocated.code,
          creation.origin,
          creation.salesOrderId,
          creation.salesOrderLineId,
          creation.product.id,
          creation.product.name,
          creation.product.productGroup,
          creation.product.printType,
          creation.route,
          creation.quantityMicros,
          laminateTargetMicros,
          note,
          reworkOfId,
          session.employeeId,
          seconds,
          seconds,
        ),
        ...plans.map((plan) =>
          env.DB.prepare(
            "insert into work_order_material (id, work_order_id, material_id, product_id, unit, warehouse, quantity_micros, created_at) " +
              "values (?, ?, ?, null, ?, 'van_phat', ?, ?)",
          ).bind(
            crypto.randomUUID(),
            id,
            plan.materialId,
            plan.unit,
            plan.quantityMicros,
            seconds,
          ),
        ),
        env.DB.prepare(
          "insert into work_order_flag (work_order_id, priority, paused_at, pause_reason, updated_at) " +
            "values (?, 0, null, null, ?)",
        ).bind(id, seconds),
        ...stages.map((stage, index) =>
          env.DB.prepare(
            "insert into work_order_stage (id, work_order_id, stage, sequence, output_micros, done_at, " +
              "scrap_kind, scrap_micros, reported_by, created_at, updated_at) " +
              "values (?, ?, ?, ?, 0, null, null, null, null, ?, ?)",
          ).bind(crypto.randomUUID(), id, stage, index + 1, seconds, seconds),
        ),
        ...ledger,
      ]);
      return json(
        { order: await viewOf(env, await loadContext(env, id), sales) },
        201,
      );
    },
  );
}

export function editWorkOrder(
  env: Env,
  request: Request,
  id: string,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "create_work_order" },
    async () => {
      const context = await loadContext(env, id);
      if (context.order.state !== "draft") {
        throw new ProductionError(
          "invalid_work_order_state",
          "only a draft work order edits its material quantities",
        );
      }
      const body = await readBody(request);
      const stale = staleEditResponse(body.updatedAt, context.order.updatedAt);
      if (stale) return stale;
      const catalog = context.catalogMaterials;
      const seconds = Math.floor(Date.now() / 1000);
      if (Array.isArray(body.lines)) {
        const parsed = body.lines.map((entry) => {
          const item = isRecord(entry) ? entry : {};
          const materialId = optionalText(item.materialId);
          if (materialId === null)
            throw new ProductionError(
              "invalid_material",
              "a material line names its material",
            );
          const material = catalog.get(materialId);
          if (material === undefined)
            throw new ProductionError(
              "invalid_material",
              `${materialId} names no material`,
            );
          return {
            materialId,
            unit: unitOf(material),
            quantityMicros: parseQuantityMicros(
              item.quantity,
              unitOf(material),
            ),
          };
        });
        await env.DB.prepare(
          "delete from work_order_material where work_order_id = ?",
        )
          .bind(id)
          .run();
        await env.DB.batch(
          parsed.map((line) =>
            env.DB.prepare(
              "insert into work_order_material (id, work_order_id, material_id, product_id, unit, warehouse, quantity_micros, created_at) " +
                "values (?, ?, ?, null, ?, 'van_phat', ?, ?)",
            ).bind(
              crypto.randomUUID(),
              id,
              line.materialId,
              line.unit,
              line.quantityMicros,
              seconds,
            ),
          ),
        );
      }
      if (body.note !== undefined) {
        await env.DB.prepare(
          "update work_order set note = ?, updated_at = ? where id = ?",
        )
          .bind(optionalText(body.note), seconds, id)
          .run();
      }
      if (body.laminateTarget !== undefined) {
        const hasLaminate = context.stages.some(
          (stage) => stage.stage === "laminate",
        );
        const target =
          hasLaminate && body.laminateTarget !== null
            ? parseQuantityMicros(body.laminateTarget, "meter")
            : null;
        await env.DB.prepare(
          "update work_order set laminate_target_micros = ?, updated_at = ? where id = ?",
        )
          .bind(target, seconds, id)
          .run();
      }
      return json(
        {
          order: await viewOf(
            env,
            await loadContext(env, id),
            await readSalesIndex(env),
          ),
        },
        200,
      );
    },
  );
}

export function approveWorkOrder(
  env: Env,
  request: Request,
  id: string,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "create_work_order" },
    async (session) => {
      const context = await loadContext(env, id);
      if (context.order.state !== "draft") {
        throw new ProductionError(
          "invalid_work_order_state",
          "only a draft work order is approved",
        );
      }
      await assertIssueCovered(
        env,
        context.materials.map((line) => ({
          materialId: line.materialId,
          productId: line.productId,
          warehouse: "van_phat" as const,
          unit: line.unit,
          quantityMicros: -line.quantityMicros,
        })),
        "insufficient_raw_material",
        context.order.salesOrderLineId,
      );
      const now = new Date();
      const seconds = Math.floor(now.getTime() / 1000);
      const guard = workOrderStateGuard(id, ["draft"]);
      const movements = context.materials.map((line) =>
        workOrderMovement({
          move: "issue",
          materialId: line.materialId,
          productId: line.productId,
          warehouse: "van_phat",
          unit: line.unit,
          quantityMicros: -line.quantityMicros,
          workOrderId: id,
          lineId: line.id,
        }),
      );
      let results: readonly unknown[] | undefined;
      try {
        results = await env.DB.batch([
          releaseWorkOrderReservation(env, id),
          ...movements.map((movement) =>
            guardedStockLedgerStatement(
              env,
              session.employeeId,
              movement,
              now,
              guard.sql,
              ...guard.params,
            ),
          ),
          ...context.materials.map((line) =>
            guardedIssueStatement(
              env,
              {
                workOrderId: id,
                kind: "issue",
                materialId: line.materialId,
                productId: line.productId,
                unit: line.unit,
                quantityMicros: line.quantityMicros,
                createdBy: session.employeeId,
                seconds,
              },
              guard,
            ),
          ),
          env.DB.prepare(
            "update work_order set state = 'ready', approved_at = ?, updated_at = ? where id = ? and state = 'draft'",
          ).bind(seconds, seconds, id),
        ]);
      } catch (error) {
        if (isLedgerGuardAbort(error)) {
          throw new ProductionError(
            "insufficient_raw_material",
            "the stock balance cannot cover the material issue",
          );
        }
        throw error;
      }
      if (
        runBatchChanges(
          results,
          1 + movements.length + context.materials.length,
        ) !== 1
      ) {
        throw new ProductionError(
          "invalid_work_order_state",
          "only a draft work order is approved",
        );
      }
      return json(
        {
          order: await viewOf(
            env,
            await loadContext(env, id),
            await readSalesIndex(env),
          ),
        },
        200,
      );
    },
  );
}

export function issueMaterial(
  env: Env,
  request: Request,
  id: string,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "create_work_order" },
    async (session) => {
      const context = await loadContext(env, id);
      if (
        context.order.state !== "ready" &&
        context.order.state !== "in_progress"
      ) {
        throw new ProductionError(
          "invalid_work_order_state",
          "a supplementary issue posts on a ready or running order",
        );
      }
      const body = await readBody(request);
      const materialId = optionalText(body.materialId);
      if (materialId === null)
        throw new ProductionError(
          "invalid_material",
          "a supplementary issue names its material",
        );
      const material = context.catalogMaterials.get(materialId);
      if (material === undefined || !material.active) {
        throw new ProductionError(
          "invalid_material",
          `${materialId} names no active material`,
        );
      }
      const unit = unitOf(material);
      const quantityMicros = parseQuantityMicros(body.quantity, unit);
      const productId = optionalText(body.productId);
      const now = new Date();
      await assertIssueCovered(
        env,
        [
          {
            materialId,
            productId,
            warehouse: "van_phat",
            unit,
            quantityMicros: -quantityMicros,
          },
        ],
        "negative_stock",
      );
      const movement = workOrderMovement({
        move: "issue",
        materialId,
        productId,
        warehouse: "van_phat",
        unit,
        quantityMicros: -quantityMicros,
        workOrderId: id,
        lineId: null,
      });
      const guard = workOrderStateGuard(id, ["ready", "in_progress"]);
      const seconds = Math.floor(now.getTime() / 1000);
      try {
        const issued = await env.DB.batch([
          guardedStockLedgerStatement(
            env,
            session.employeeId,
            movement,
            now,
            guard.sql,
            ...guard.params,
          ),
          guardedIssueStatement(
            env,
            {
              workOrderId: id,
              kind: "issue",
              materialId,
              productId,
              unit,
              quantityMicros,
              createdBy: session.employeeId,
              seconds,
            },
            guard,
          ),
        ]);
        if (runBatchChanges(issued, 1) !== 1) {
          throw new ProductionError(
            "invalid_work_order_state",
            "a supplementary issue posts on a ready or running order",
          );
        }
      } catch (error) {
        if (isLedgerGuardAbort(error)) {
          throw new ProductionError(
            "negative_stock",
            "the movement would drive the stock balance below zero",
          );
        }
        throw error;
      }
      return json(
        {
          order: await viewOf(
            env,
            await loadContext(env, id),
            await readSalesIndex(env),
          ),
        },
        201,
      );
    },
  );
}

export function closeWorkOrder(
  env: Env,
  request: Request,
  id: string,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "create_work_order" },
    async (session) => {
      const context = await loadContext(env, id);
      if (
        context.order.state !== "ready" &&
        context.order.state !== "in_progress"
      ) {
        throw new ProductionError(
          "invalid_work_order_state",
          "only a running work order closes",
        );
      }
      if (!allStagesDone(context.stages)) {
        throw new ProductionError(
          "invalid_work_order_state",
          "every stage closes before the work order closes",
        );
      }
      const now = new Date();
      const seconds = Math.floor(now.getTime() / 1000);
      const plan = await closeOrderPlan(env, context, {
        state: "done",
        producedMicros: closeProducedMicros(context),
        createdBy: session.employeeId,
        seconds,
        precondition: {
          sql: "id = ? and state in ('ready', 'in_progress')",
          params: [id],
        },
      });
      const results = await env.DB.batch([
        ...plan.movements.map((movement) =>
          guardedStockLedgerStatement(
            env,
            session.employeeId,
            movement,
            now,
            plan.guard.sql,
            ...plan.guard.params,
          ),
        ),
        ...plan.statements,
      ]);
      if (
        runBatchChanges(results, plan.movements.length + plan.claimIndex) !== 1
      ) {
        throw new ProductionError(
          "invalid_work_order_state",
          "only a running work order closes",
        );
      }
      return json(
        {
          order: await viewOf(
            env,
            await loadContext(env, id),
            await readSalesIndex(env),
          ),
        },
        200,
      );
    },
  );
}

export function cancelWorkOrder(
  env: Env,
  request: Request,
  id: string,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "cancel_draft_work_order" },
    async (session) => {
      const context = await loadContext(env, id);
      const readyWithoutOutput =
        context.order.state === "ready" &&
        context.stages.every(
          (stage) => stage.outputMicros === 0 && stage.doneAt === null,
        );
      if (context.order.state !== "draft" && !readyWithoutOutput) {
        throw new ProductionError(
          "work_order_has_output",
          "a work order cancels in draft, or in ready before any stage reports output",
        );
      }
      const now = new Date();
      const seconds = Math.floor(now.getTime() / 1000);
      const plan = await closeOrderPlan(env, context, {
        state: "cancel",
        producedMicros: 0,
        createdBy: session.employeeId,
        seconds,
        precondition: {
          sql:
            "id = ? and (state = 'draft' or (state = 'ready' and not exists " +
            "(select 1 from work_order_stage where work_order_id = ? and " +
            "(output_micros <> 0 or done_at is not null))))",
          params: [id, id],
        },
      });
      const cancelled = await env.DB.batch([
        ...plan.movements.map((movement) =>
          guardedStockLedgerStatement(
            env,
            session.employeeId,
            movement,
            now,
            plan.guard.sql,
            ...plan.guard.params,
          ),
        ),
        ...plan.statements,
      ]);
      if (
        runBatchChanges(cancelled, plan.movements.length + plan.claimIndex) !==
        1
      ) {
        throw new ProductionError(
          "work_order_has_output",
          "a work order cancels in draft, or in ready before any stage reports output",
        );
      }
      return json(
        {
          order: await viewOf(
            env,
            await loadContext(env, id),
            await readSalesIndex(env),
          ),
        },
        200,
      );
    },
  );
}
