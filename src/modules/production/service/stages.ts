import type { Env } from "../../platform/public.ts";
import {
  forbiddenResponse,
  isOneOf,
  prepareChangeStatement,
  runBatchChanges,
} from "../../platform/public.ts";
import { listMaterials } from "../../catalog/public.ts";
import {
  guardedStockLedgerStatement,
  isLedgerGuardAbort,
  stockBalanceMicros,
} from "../../supply/public.ts";
import {
  allStagesDone,
  isStage,
  parseQuantityMicros,
  productUnit,
  SCRAP_KINDS,
  ProductionError,
  type ScrapKind,
  type Stage,
  type StockUnit,
} from "../model/production.ts";
import {
  loadContext,
  workOrderMovement,
  type ProductionContext,
} from "./context.ts";
import { prepGate } from "../model/material-prep.ts";
import { readMaterialPrep } from "./material-prep.ts";
import { lineLedgerStatements } from "./ledger.ts";
import { closeWorkOrder, viewOf } from "./orders.ts";
import {
  readSalesIndex,
  settlementBlocked,
  currentStageOf,
  stageTargetMicros,
  type SalesIndex,
} from "./board.ts";
import {
  allowed,
  json,
  optionalText,
  readBody,
  withSession,
} from "./session.ts";
import type { StageRow } from "./store.ts";

function stageOf(context: ProductionContext, name: string): StageRow {
  if (!isStage(name))
    throw new ProductionError("stage_not_found", `${name} names no stage`);
  const stage = context.stages.find((entry) => entry.stage === name);
  if (stage === undefined)
    throw new ProductionError(
      "stage_not_found",
      `${name} names no stage on this order`,
    );
  return stage;
}

function assertLive(context: ProductionContext, stage: StageRow): void {
  if (stage.doneAt !== null) {
    throw new ProductionError(
      "stage_done",
      "a closed stage is not reported again",
    );
  }
  if (
    context.order.state !== "ready" &&
    context.order.state !== "in_progress"
  ) {
    throw new ProductionError(
      "invalid_work_order_state",
      "a stage reports on a ready or running work order",
    );
  }
  if (context.flag.pausedAt !== null) {
    throw new ProductionError(
      "order_paused",
      "a paused work order reports no stage",
    );
  }
}

async function assertPrepReady(
  env: Env,
  context: ProductionContext,
  stage: Stage,
): Promise<void> {
  if (stage !== "laminate" && stage !== "cut") return;
  const block = prepGate(
    await readMaterialPrep(env, context.order),
    stage,
    context.stages.map((row) => ({
      stage: row.stage,
      done: row.doneAt !== null,
    })),
  );
  if (block) throw new ProductionError(block, block);
}

function accessoryCheck(
  context: ProductionContext,
  sales: SalesIndex,
  next: number,
): void {
  const cut = context.stages.find((entry) => entry.stage === "cut");
  if (cut !== undefined && cut.outputMicros === 0) {
    throw new ProductionError(
      "cut_not_entered",
      "cut is entered before accessories",
    );
  }
  if (settlementBlocked(context.order, sales)) {
    throw new ProductionError(
      "gate2_receivable_unpaid",
      "an accessory stage waits until the order carries no receivable",
    );
  }
  const target =
    stageTargetMicros(context.order, context.stages, "accessories") ?? 0;
  if (next > target) {
    throw new ProductionError(
      "accessory_above_cut",
      "the accessory total never passes the cut total",
    );
  }
}

function stageUnit(stage: Stage, productGroup: string): StockUnit {
  return stage === "laminate" ? "meter" : productUnit(productGroup);
}

function terminalOf(group: string): Stage | null {
  if (group === "laminated_roll") return "laminate";
  if (group === "laminated_pouch" || group === "tui_ngcs") return "cut";
  return null;
}

export function addStageOutput(
  env: Env,
  request: Request,
  id: string,
  stageName: string,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "report_work_step" },
    async (session) => {
      const context = await loadContext(env, id);
      const stage = stageOf(context, stageName);
      assertLive(context, stage);
      await assertPrepReady(env, context, stage.stage);
      const body = await readBody(request);
      const unit = stageUnit(stage.stage, context.order.productGroup);
      const quantityMicros = parseQuantityMicros(body.quantity, unit);
      const next = stage.outputMicros + quantityMicros;
      const sales = await readSalesIndex(env);
      if (stage.stage === "accessories") accessoryCheck(context, sales, next);
      const seconds = Math.floor(Date.now() / 1000);
      const terminal = terminalOf(context.order.productGroup);
      const stageGuard = {
        sql: "exists (select 1 from work_order_stage where id = ? and done_at is null)",
        params: [stage.id] as readonly unknown[],
      };
      const ledger =
        stage.stage === terminal
          ? await lineLedgerStatements(
              env,
              context.order,
              { kind: "output", deltaMicros: quantityMicros },
              seconds,
              stageGuard,
            )
          : [];
      const now = new Date();
      const results = await env.DB.batch([
        env.DB.prepare(
          "update work_order_stage set output_micros = output_micros + ?, updated_at = ? where id = ? and done_at is null",
        ).bind(quantityMicros, seconds, stage.id),
        env.DB.prepare(
          "update work_order set state = 'in_progress', updated_at = ? where id = ? and state = 'ready'",
        ).bind(seconds, id),
        ...ledger,
        ...(stage.stage === terminal
          ? [
              guardedStockLedgerStatement(
                env,
                session.employeeId,
                workOrderMovement({
                  move: "production_in",
                  materialId: null,
                  productId: context.order.productId,
                  warehouse: "van_phat",
                  unit,
                  quantityMicros,
                  workOrderId: id,
                  lineId: stage.id,
                }),
                now,
                stageGuard.sql,
                ...stageGuard.params,
              ),
            ]
          : []),
      ]);
      if (runBatchChanges(results, 0) !== 1) {
        throw new ProductionError(
          "stage_done",
          "a closed stage is not reported again",
        );
      }
      return json(
        { order: await viewOf(env, await loadContext(env, id), sales) },
        200,
      );
    },
  );
}

export function correctStageOutput(
  env: Env,
  request: Request,
  id: string,
  stageName: string,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "correct_step_report" },
    async (session) => {
      const context = await loadContext(env, id);
      const stage = stageOf(context, stageName);
      if (context.order.state === "cancel") {
        throw new ProductionError(
          "invalid_work_order_state",
          "a cancelled work order corrects no stage",
        );
      }
      if (context.flag.pausedAt !== null) {
        throw new ProductionError(
          "order_paused",
          "a paused work order corrects no stage",
        );
      }
      const body = await readBody(request);
      const unit = stageUnit(stage.stage, context.order.productGroup);
      const next = parseQuantityMicros(body.quantity, unit, true);
      if (next > stage.outputMicros) {
        throw new ProductionError(
          "invalid_quantity",
          "a correction never raises the reported output",
        );
      }
      if (stage.stage === "cut") {
        const accessories = context.stages.find(
          (entry) => entry.stage === "accessories",
        );
        if (accessories !== undefined && next < accessories.outputMicros) {
          throw new ProductionError(
            "cut_below_accessories",
            "the cut total never drops below the accessories already reported",
          );
        }
      }
      if (stage.stage === "accessories") {
        const target =
          stageTargetMicros(context.order, context.stages, "accessories") ?? 0;
        if (next > target) {
          throw new ProductionError(
            "accessory_above_cut",
            "the accessory total never passes the cut total",
          );
        }
      }
      const seconds = Math.floor(Date.now() / 1000);
      const terminal = terminalOf(context.order.productGroup);
      const delta = next - stage.outputMicros;
      const prior = stage.outputMicros;
      if (stage.stage === terminal && delta < 0) {
        const finishedStock = await stockBalanceMicros(
          env,
          "van_phat",
          null,
          context.order.productId,
        );
        if (finishedStock + delta < 0) {
          throw new ProductionError(
            "negative_stock",
            "the stock balance cannot cover the downward correction",
          );
        }
      }
      const ledger =
        stage.stage === terminal && delta !== 0
          ? await lineLedgerStatements(
              env,
              context.order,
              { kind: "output", deltaMicros: delta },
              seconds,
              {
                sql:
                  "exists (select 1 from work_order_stage where id = ? and output_micros = ?) " +
                  "and exists (select 1 from work_order where id = ? and state <> 'cancel')",
                params: [stage.id, prior, id],
              },
            )
          : [];
      const raceGuard = {
        sql:
          "exists (select 1 from work_order_stage where id = ? and output_micros = ?) " +
          "and exists (select 1 from work_order where id = ? and state <> 'cancel')",
        params: [stage.id, prior, id] as readonly unknown[],
      };
      const corrected = await (async () => {
        try {
          return await env.DB.batch([
            ...ledger,
            ...(stage.stage === terminal && delta !== 0
              ? [
                  guardedStockLedgerStatement(
                    env,
                    session.employeeId,
                    workOrderMovement({
                      move: "production_in",
                      materialId: null,
                      productId: context.order.productId,
                      warehouse: "van_phat",
                      unit,
                      quantityMicros: delta,
                      workOrderId: id,
                      lineId: stage.id,
                    }),
                    new Date(),
                    raceGuard.sql,
                    ...raceGuard.params,
                  ),
                ]
              : []),
            env.DB.prepare(
              "update work_order_stage set output_micros = ?, updated_at = ? where id = ? and output_micros = ? " +
                "and exists (select 1 from work_order where id = ? and state <> 'cancel')",
            ).bind(next, seconds, stage.id, prior, id),
          ]);
        } catch (error) {
          if (isLedgerGuardAbort(error)) {
            throw new ProductionError(
              "negative_stock",
              "the stock balance cannot cover the downward correction",
            );
          }
          throw error;
        }
      })();
      if (runBatchChanges(corrected, corrected.length - 1) !== 1) {
        const fresh = await loadContext(env, id);
        if (fresh.order.state === "cancel") {
          throw new ProductionError(
            "invalid_work_order_state",
            "a cancelled work order corrects no stage",
          );
        }
        return json({ error: "concurrent_edit" }, 409);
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

type ScrapInput = { kind: ScrapKind; quantityMicros: number };

function parseScrap(body: Record<string, unknown>): ScrapInput {
  const kind = optionalText(body.scrapKind);
  if (!isOneOf(SCRAP_KINDS, kind)) {
    throw new ProductionError(
      "missing_scrap_weigh",
      "a stage closes with one scrap weigh",
    );
  }
  return {
    kind,
    quantityMicros: parseQuantityMicros(body.scrapQuantity, "kg", true),
  };
}

async function scrapMaterialFor(env: Env, kind: ScrapKind): Promise<string> {
  const materials = await listMaterials(env);
  const found = materials.find(
    (material) =>
      material.active &&
      material.group === "scrap" &&
      material.kind === kind &&
      material.unit === "kg",
  );
  if (found === undefined) {
    throw new ProductionError(
      "scrap_item_missing",
      `no active scrap material is catalogued for ${kind}`,
    );
  }
  return found.id;
}

export function completeStage(
  env: Env,
  request: Request,
  id: string,
  stageName: string,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "complete_work_stage" },
    async (session) => {
      const context = await loadContext(env, id);
      const stage = stageOf(context, stageName);
      assertLive(context, stage);
      await assertPrepReady(env, context, stage.stage);
      if (stage.outputMicros === 0) {
        throw new ProductionError(
          "stage_has_no_output",
          "a stage with no output does not close",
        );
      }
      const body = await readBody(request);
      const scrap = parseScrap(body);
      const sales = await readSalesIndex(env);
      if (
        stage.stage === "accessories" &&
        settlementBlocked(context.order, sales)
      ) {
        throw new ProductionError(
          "gate2_receivable_unpaid",
          "an accessory stage waits until the order carries no receivable",
        );
      }
      const now = new Date();
      const seconds = Math.floor(now.getTime() / 1000);
      const statements: D1PreparedStatement[] = [];
      if (scrap.quantityMicros > 0) {
        const materialId = await scrapMaterialFor(env, scrap.kind);
        statements.push(
          guardedStockLedgerStatement(
            env,
            session.employeeId,
            workOrderMovement({
              move: "scrap_in",
              materialId,
              productId: null,
              warehouse: "van_phat",
              unit: "kg",
              quantityMicros: scrap.quantityMicros,
              workOrderId: id,
              lineId: stage.id,
            }),
            now,
            "exists (select 1 from work_order_stage where id = ? and done_at is null)",
            stage.id,
          ),
        );
      }
      statements.push(
        env.DB.prepare(
          "update work_order_stage set done_at = ?, scrap_kind = ?, scrap_micros = ?, reported_by = ?, " +
            "updated_at = ? where id = ? and done_at is null",
        ).bind(
          seconds,
          scrap.kind,
          scrap.quantityMicros,
          session.employeeId,
          seconds,
          stage.id,
        ),
        env.DB.prepare(
          "update work_order set state = 'in_progress', updated_at = ? where id = ? and state = 'ready'",
        ).bind(seconds, id),
      );
      const completed = await env.DB.batch(statements);
      if (runBatchChanges(completed, scrap.quantityMicros > 0 ? 1 : 0) !== 1) {
        throw new ProductionError(
          "stage_done",
          "a closed stage is not reported again",
        );
      }
      return json(
        { order: await viewOf(env, await loadContext(env, id), sales) },
        200,
      );
    },
  );
}

export function reportStage(
  env: Env,
  request: Request,
  id: string,
  stageName: string,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "report_work_step" },
    async (session) => {
      const body = await readBody(request);
      const complete = body.complete === true;
      if (complete && !allowed(session, "complete_work_stage")) {
        return forbiddenResponse();
      }
      const context = await loadContext(env, id);
      const stage = stageOf(context, stageName);
      assertLive(context, stage);
      await assertPrepReady(env, context, stage.stage);
      const unit = stageUnit(stage.stage, context.order.productGroup);
      const rawQuantity = body.quantity;
      const hasQuantity =
        rawQuantity !== undefined &&
        rawQuantity !== null &&
        String(rawQuantity).trim() !== "";
      const quantityMicros = complete
        ? hasQuantity
          ? parseQuantityMicros(rawQuantity, unit, true)
          : 0
        : parseQuantityMicros(rawQuantity, unit);
      const nextOutput = stage.outputMicros + quantityMicros;
      const sales = await readSalesIndex(env);
      if (quantityMicros > 0 && stage.stage === "accessories") {
        accessoryCheck(context, sales, nextOutput);
      }
      let scrap: ScrapInput | null = null;
      if (complete) {
        if (nextOutput === 0) {
          throw new ProductionError(
            "stage_has_no_output",
            "a stage with no output does not close",
          );
        }
        scrap = parseScrap(body);
        if (
          stage.stage === "accessories" &&
          settlementBlocked(context.order, sales)
        ) {
          throw new ProductionError(
            "gate2_receivable_unpaid",
            "an accessory stage waits until the order carries no receivable",
          );
        }
      }
      const scrapMaterialId =
        scrap !== null && scrap.quantityMicros > 0
          ? await scrapMaterialFor(env, scrap.kind)
          : null;
      const now = new Date();
      const seconds = Math.floor(now.getTime() / 1000);
      const terminal = terminalOf(context.order.productGroup);
      const statements: D1PreparedStatement[] = [];
      let outputIndex: number | null = null;
      let completeIndex: number | null = null;
      if (quantityMicros > 0) {
        const stageGuard = {
          sql: "exists (select 1 from work_order_stage where id = ? and done_at is null)",
          params: [stage.id] as readonly unknown[],
        };
        const ledger =
          stage.stage === terminal
            ? await lineLedgerStatements(
                env,
                context.order,
                { kind: "output", deltaMicros: quantityMicros },
                seconds,
                stageGuard,
              )
            : [];
        outputIndex = statements.length;
        statements.push(
          env.DB.prepare(
            "update work_order_stage set output_micros = output_micros + ?, updated_at = ? where id = ? and done_at is null",
          ).bind(quantityMicros, seconds, stage.id),
          env.DB.prepare(
            "update work_order set state = 'in_progress', updated_at = ? where id = ? and state = 'ready'",
          ).bind(seconds, id),
          ...ledger,
          ...(stage.stage === terminal
            ? [
                guardedStockLedgerStatement(
                  env,
                  session.employeeId,
                  workOrderMovement({
                    move: "production_in",
                    materialId: null,
                    productId: context.order.productId,
                    warehouse: "van_phat",
                    unit,
                    quantityMicros,
                    workOrderId: id,
                    lineId: stage.id,
                  }),
                  now,
                  stageGuard.sql,
                  ...stageGuard.params,
                ),
              ]
            : []),
        );
      }
      if (complete && scrap !== null) {
        if (scrapMaterialId !== null) {
          statements.push(
            guardedStockLedgerStatement(
              env,
              session.employeeId,
              workOrderMovement({
                move: "scrap_in",
                materialId: scrapMaterialId,
                productId: null,
                warehouse: "van_phat",
                unit: "kg",
                quantityMicros: scrap.quantityMicros,
                workOrderId: id,
                lineId: stage.id,
              }),
              now,
              "exists (select 1 from work_order_stage where id = ? and done_at is null)",
              stage.id,
            ),
          );
        }
        completeIndex = statements.length;
        statements.push(
          env.DB.prepare(
            "update work_order_stage set done_at = ?, scrap_kind = ?, scrap_micros = ?, reported_by = ?, " +
              "updated_at = ? where id = ? and done_at is null",
          ).bind(
            seconds,
            scrap.kind,
            scrap.quantityMicros,
            session.employeeId,
            seconds,
            stage.id,
          ),
          env.DB.prepare(
            "update work_order set state = 'in_progress', updated_at = ? where id = ? and state = 'ready'",
          ).bind(seconds, id),
        );
      }
      const requested = await env.DB.batch(statements);
      if (
        outputIndex !== null &&
        runBatchChanges(requested, outputIndex) !== 1
      ) {
        throw new ProductionError(
          "stage_done",
          "a closed stage is not reported again",
        );
      }
      if (
        completeIndex !== null &&
        runBatchChanges(requested, completeIndex) !== 1
      ) {
        throw new ProductionError(
          "stage_done",
          "a closed stage is not reported again",
        );
      }
      const fresh = await loadContext(env, id);
      if (
        complete &&
        allowed(session, "create_work_order") &&
        allStagesDone(fresh.stages) &&
        (fresh.order.state === "ready" || fresh.order.state === "in_progress")
      ) {
        return closeWorkOrder(
          env,
          new Request(request.url, {
            method: "POST",
            headers: request.headers,
          }),
          id,
        );
      }
      return json(
        {
          order: await viewOf(env, fresh, await readSalesIndex(env)),
        },
        200,
      );
    },
  );
}

export function claimWorkOrder(
  env: Env,
  request: Request,
  id: string,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "claim_work_stage" },
    async (session) => {
      const context = await loadContext(env, id);
      if (
        context.order.state !== "ready" &&
        context.order.state !== "in_progress"
      ) {
        throw new ProductionError(
          "invalid_work_order_state",
          "only a ready or running work order is claimed",
        );
      }
      const sales = await readSalesIndex(env);
      const current = currentStageOf(context.stages);
      if (current === null || current.doneAt !== null) {
        throw new ProductionError(
          "invalid_work_order_state",
          "a closed stage is not claimed again",
        );
      }
      await assertPrepReady(env, context, current.stage);
      if (
        current.stage === "accessories" &&
        settlementBlocked(context.order, sales)
      ) {
        throw new ProductionError(
          "gate2_receivable_unpaid",
          "an accessory stage waits until the order carries no receivable",
        );
      }
      const seconds = Math.floor(Date.now() / 1000);
      const statements: D1PreparedStatement[] = [
        env.DB.prepare(
          "update work_order_stage set claimed_at = ?, updated_at = ? where id = ?",
        ).bind(seconds, seconds, current.id),
      ];
      if (context.flag.pausedAt !== null) {
        statements.push(
          env.DB.prepare(
            "update work_order_flag set paused_at = null, pause_reason = null, updated_at = ? where work_order_id = ?",
          ).bind(seconds, id),
          prepareChangeStatement(
            env,
            session.actor.userId,
            {
              entity: "work_order",
              entityId: id,
              field: "pause",
              before: context.flag.pauseReason,
              after: null,
            },
            seconds,
          ),
        );
      }
      statements.push(
        prepareChangeStatement(
          env,
          session.actor.userId,
          {
            entity: "work_order",
            entityId: id,
            field: "claim",
            before: null,
            after: current.stage,
          },
          seconds,
        ),
      );
      await env.DB.batch(statements);
      return json(
        { order: await viewOf(env, await loadContext(env, id), sales) },
        200,
      );
    },
  );
}

export function setPriority(
  env: Env,
  request: Request,
  id: string,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "mark_card_priority" },
    async (session) => {
      const context = await loadContext(env, id);
      const body = await readBody(request);
      const priority = body.priority === true;
      const seconds = Math.floor(Date.now() / 1000);
      const before = context.flag.priority ? "1" : "0";
      const after = priority ? "1" : "0";
      const changes =
        before === after
          ? []
          : [
              prepareChangeStatement(
                env,
                session.actor.userId,
                {
                  entity: "work_order",
                  entityId: id,
                  field: "priority",
                  before,
                  after,
                },
                seconds,
              ),
            ];
      await env.DB.batch([
        env.DB.prepare(
          "update work_order_flag set priority = ?, updated_at = ? where work_order_id = ?",
        ).bind(priority ? 1 : 0, seconds, id),
        ...changes,
      ]);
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

export function pauseWorkOrder(
  env: Env,
  request: Request,
  id: string,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "pause_work_order" },
    async (session) => {
      const context = await loadContext(env, id);
      if (
        context.order.state !== "ready" &&
        context.order.state !== "in_progress"
      ) {
        throw new ProductionError(
          "invalid_work_order_state",
          "only a running work order pauses",
        );
      }
      const body = await readBody(request);
      const reason = optionalText(body.reason);
      if (reason === null) {
        throw new ProductionError(
          "missing_reason",
          "a pause carries its reason",
        );
      }
      const seconds = Math.floor(Date.now() / 1000);
      await env.DB.batch([
        env.DB.prepare(
          "update work_order_flag set paused_at = ?, pause_reason = ?, updated_at = ? where work_order_id = ?",
        ).bind(seconds, reason, seconds, id),
        env.DB.prepare(
          "update work_order_stage set claimed_at = null, updated_at = ? where work_order_id = ? and done_at is null",
        ).bind(seconds, id),
        prepareChangeStatement(
          env,
          session.actor.userId,
          {
            entity: "work_order",
            entityId: id,
            field: "pause",
            before: context.flag.pauseReason,
            after: reason,
          },
          seconds,
        ),
      ]);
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

export function resumeWorkOrder(
  env: Env,
  request: Request,
  id: string,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "pause_work_order" },
    async (session) => {
      const context = await loadContext(env, id);
      if (context.flag.pausedAt === null) {
        return json(
          { order: await viewOf(env, context, await readSalesIndex(env)) },
          200,
        );
      }
      const seconds = Math.floor(Date.now() / 1000);
      await env.DB.batch([
        env.DB.prepare(
          "update work_order_flag set paused_at = null, pause_reason = null, updated_at = ? where work_order_id = ?",
        ).bind(seconds, id),
        prepareChangeStatement(
          env,
          session.actor.userId,
          {
            entity: "work_order",
            entityId: id,
            field: "pause",
            before: context.flag.pauseReason,
            after: null,
          },
          seconds,
        ),
      ]);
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
