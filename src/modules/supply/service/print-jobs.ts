import { and, eq, inArray, ne } from "drizzle-orm";

import {
  allocateCode,
  recordChange,
  recordFields,
  type Actor,
  type Env,
} from "../../platform/public.ts";
import {
  parsePrintJobState,
  parsePrintUnit,
  printJobAmount,
  printJobStateAfterReturns,
  SupplyError,
  type PrintJobState,
  type PrintUnit,
} from "../model/supply.ts";
import { printJob, printJobLine } from "../schema.ts";
import { dbFor } from "./db.ts";
import { appendStockMovements, type StockMovement } from "./stock.ts";

export type PrintLineInput = {
  salesOrderId: string;
  salesOrderLineId: string;
  productId: string;
  name: string;
  unit: PrintUnit;
  sentMicros: number;
  unitPrice: number | null;
};

export type PrintLineRecord = PrintLineInput & {
  id: string;
  position: number;
  returnedMicros: number;
  damagedMicros: number;
};

export type PrintJobRecord = {
  id: string;
  code: string;
  supplierId: string;
  state: PrintJobState;
  invoiced: boolean;
  invoiceNumber: string | null;
  note: string | null;
  sentAt: Date | null;
  createdBy: string;
  createdAt: Date;
  amount: number;
  lines: PrintLineRecord[];
};

type JobRow = typeof printJob.$inferSelect;
type LineRow = typeof printJobLine.$inferSelect;

function toRecord(job: JobRow, lineRows: readonly LineRow[]): PrintJobRecord {
  const lines = lineRows
    .filter((line) => line.printJobId === job.id)
    .sort((left, right) => left.position - right.position)
    .map((line) => ({
      id: line.id,
      position: line.position,
      salesOrderId: line.salesOrderId,
      salesOrderLineId: line.salesOrderLineId,
      productId: line.productId,
      name: line.name,
      unit: parsePrintUnit(line.unit),
      sentMicros: line.sentMicros,
      returnedMicros: line.returnedMicros,
      damagedMicros: line.damagedMicros,
      unitPrice: line.unitPrice,
    }));
  const state = parsePrintJobState(job.state);
  return {
    id: job.id,
    code: job.code,
    supplierId: job.supplierId,
    state,
    invoiced: job.invoiced,
    invoiceNumber: job.invoiceNumber ?? null,
    note: job.note,
    sentAt: job.sentAt,
    createdBy: job.createdBy,
    createdAt: job.createdAt,
    amount: printJobAmount(state, lines),
    lines,
  };
}

async function recordsFor(
  env: Env,
  jobs: readonly JobRow[],
): Promise<PrintJobRecord[]> {
  if (jobs.length === 0) return [];
  const lineRows = await dbFor(env)
    .select()
    .from(printJobLine)
    .where(
      inArray(
        printJobLine.printJobId,
        jobs.map((job) => job.id),
      ),
    )
    .all();
  return jobs.map((job) => toRecord(job, lineRows));
}

export async function listPrintJobRecords(env: Env): Promise<PrintJobRecord[]> {
  const jobs = await dbFor(env).select().from(printJob).all();
  const records = await recordsFor(env, jobs);
  return records.sort(
    (left, right) => right.createdAt.getTime() - left.createdAt.getTime(),
  );
}

export async function readPrintJobRecord(
  env: Env,
  id: string,
): Promise<PrintJobRecord | null> {
  const found = await dbFor(env)
    .select()
    .from(printJob)
    .where(eq(printJob.id, id))
    .get();
  if (!found) return null;
  const [record] = await recordsFor(env, [found]);
  return record ?? null;
}

export async function livePrintLinesForSalesOrders(
  env: Env,
  salesOrderIds: readonly string[],
): Promise<
  {
    salesOrderId: string;
    salesOrderLineId: string;
    id: string;
    code: string;
    sentMicros: number;
    createdAt: Date;
  }[]
> {
  if (salesOrderIds.length === 0) return [];
  return dbFor(env)
    .select({
      salesOrderId: printJobLine.salesOrderId,
      salesOrderLineId: printJobLine.salesOrderLineId,
      id: printJobLine.id,
      code: printJob.code,
      sentMicros: printJobLine.sentMicros,
      createdAt: printJobLine.createdAt,
    })
    .from(printJobLine)
    .innerJoin(printJob, eq(printJob.id, printJobLine.printJobId))
    .where(
      and(
        inArray(printJobLine.salesOrderId, [...salesOrderIds]),
        ne(printJob.state, "cancel"),
      ),
    )
    .all();
}

export async function createPrintJobRecord(
  env: Env,
  actor: Actor,
  createdBy: string,
  input: {
    supplierId: string;
    note: string | null;
    send: boolean;
    lines: PrintLineInput[];
  },
  now: Date = new Date(),
): Promise<PrintJobRecord> {
  const id = crypto.randomUUID();
  const allocated = await allocateCode(env, {
    request: { kind: "document", prefix: "IN" },
    requestId: `print-job:${id}`,
    at: now,
  });
  const state: PrintJobState = input.send ? "sent" : "job_draft";
  const db = dbFor(env);
  await db.insert(printJob).values({
    id,
    code: allocated.code,
    supplierId: input.supplierId,
    state,
    invoiced: false,
    invoiceNumber: null,
    note: input.note,
    sentAt: input.send ? now : null,
    createdBy,
    createdAt: now,
    updatedAt: now,
  });
  let position = 0;
  for (const line of input.lines) {
    position += 1;
    await db.insert(printJobLine).values({
      id: crypto.randomUUID(),
      printJobId: id,
      position,
      salesOrderId: line.salesOrderId,
      salesOrderLineId: line.salesOrderLineId,
      productId: line.productId,
      name: line.name,
      unit: line.unit,
      sentMicros: line.sentMicros,
      returnedMicros: 0,
      damagedMicros: 0,
      unitPrice: line.unitPrice,
      createdAt: now,
      updatedAt: now,
    });
  }
  await recordChange(env, actor, {
    entity: "print_job",
    entityId: id,
    field: "state",
    before: null,
    after: state,
  });
  const stored = await readPrintJobRecord(env, id);
  if (!stored) throw new SupplyError("print_job_not_found", id);
  return stored;
}

export async function sendPrintJobRecord(
  env: Env,
  actor: Actor,
  record: PrintJobRecord,
  now: Date = new Date(),
): Promise<void> {
  if (record.state !== "job_draft") {
    throw new SupplyError(
      "invalid_print_job_state",
      `${record.code} is not a draft`,
    );
  }
  await dbFor(env)
    .update(printJob)
    .set({ state: "sent", sentAt: now, updatedAt: now })
    .where(eq(printJob.id, record.id));
  await recordChange(env, actor, {
    entity: "print_job",
    entityId: record.id,
    field: "state",
    before: "job_draft",
    after: "sent",
  });
}

export type PrintReturnInput = {
  lineId: string;
  returnedMicros: number;
  damagedMicros: number;
  unitPrice: number | null | undefined;
};

export async function recordPrintReturns(
  env: Env,
  actor: Actor,
  employeeId: string,
  record: PrintJobRecord,
  entries: readonly PrintReturnInput[],
  now: Date = new Date(),
): Promise<void> {
  if (record.state !== "sent" && record.state !== "partial") {
    throw new SupplyError(
      "invalid_print_job_state",
      `${record.code} takes returns only once sent`,
    );
  }
  if (entries.length === 0)
    throw new SupplyError(
      "invalid_return_qty",
      "a return names at least one line",
    );
  const byId = new Map(record.lines.map((line) => [line.id, line]));
  const next = new Map(record.lines.map((line) => [line.id, { ...line }]));
  const movements: StockMovement[] = [];
  for (const entry of entries) {
    const line = next.get(entry.lineId);
    if (!line || !byId.has(entry.lineId))
      throw new SupplyError(
        "line_not_found",
        `${entry.lineId} is not a line of ${record.code}`,
      );
    line.returnedMicros += entry.returnedMicros;
    line.damagedMicros += entry.damagedMicros;
    if (entry.unitPrice !== undefined) line.unitPrice = entry.unitPrice;
    if (line.returnedMicros + line.damagedMicros > line.sentMicros) {
      throw new SupplyError(
        "invalid_return_qty",
        `${line.name} returns more than was sent`,
      );
    }
    if (line.returnedMicros > 0 && line.unitPrice === null) {
      throw new SupplyError(
        "missing_print_price",
        `${line.name} needs a unit price before its return posts`,
      );
    }
    if (entry.damagedMicros > 0) {
      movements.push({
        move: "print_writeoff",
        materialId: null,
        productId: line.productId,
        warehouse: "van_phat",
        unit: line.unit,
        quantityMicros: -entry.damagedMicros,
        referenceType: "print_job",
        referenceId: record.id,
        referenceLineId: line.id,
      });
    }
  }
  await appendStockMovements(env, employeeId, movements, now);
  const db = dbFor(env);
  for (const entry of entries) {
    const before = byId.get(entry.lineId);
    const after = next.get(entry.lineId);
    if (!before || !after) continue;
    await db
      .update(printJobLine)
      .set({
        returnedMicros: after.returnedMicros,
        damagedMicros: after.damagedMicros,
        unitPrice: after.unitPrice,
        updatedAt: now,
      })
      .where(eq(printJobLine.id, after.id));
    await recordFields(env, actor, "print_job_line", after.id, [
      {
        field: "returned",
        before: String(before.returnedMicros / 1_000_000),
        after: String(after.returnedMicros / 1_000_000),
      },
      {
        field: "damaged",
        before: String(before.damagedMicros / 1_000_000),
        after: String(after.damagedMicros / 1_000_000),
      },
      {
        field: "unit_price",
        before: before.unitPrice === null ? null : String(before.unitPrice),
        after: after.unitPrice === null ? null : String(after.unitPrice),
      },
    ]);
  }
  const state = printJobStateAfterReturns([...next.values()]);
  if (state !== record.state) {
    await db
      .update(printJob)
      .set({ state, updatedAt: now })
      .where(eq(printJob.id, record.id));
    await recordChange(env, actor, {
      entity: "print_job",
      entityId: record.id,
      field: "state",
      before: record.state,
      after: state,
    });
  }
}

export async function cancelPrintJobRecord(
  env: Env,
  actor: Actor,
  record: PrintJobRecord,
  reason: string | null,
  now: Date = new Date(),
): Promise<void> {
  if (
    record.state !== "job_draft" &&
    record.state !== "sent" &&
    record.state !== "partial"
  ) {
    throw new SupplyError(
      "invalid_print_job_state",
      `${record.code} is ${record.state}`,
    );
  }
  if (
    record.lines.some(
      (line) => line.returnedMicros > 0 || line.damagedMicros > 0,
    )
  ) {
    throw new SupplyError(
      "print_job_has_returns",
      `${record.code} already recorded returns or write-offs`,
    );
  }
  await dbFor(env)
    .update(printJob)
    .set({ state: "cancel", updatedAt: now })
    .where(eq(printJob.id, record.id));
  await recordChange(env, actor, {
    entity: "print_job",
    entityId: record.id,
    field: "state",
    before: record.state,
    after: "cancel",
    ...(reason === null ? {} : { reason }),
  });
}

export async function setPrintJobInvoiced(
  env: Env,
  actor: Actor,
  record: PrintJobRecord,
  invoiced: boolean,
  invoiceNumber: string | null | undefined = undefined,
  now: Date = new Date(),
): Promise<void> {
  // Strict invoice rule (Phase 2C, Sếp 2026-12-13): invoiced=true strictly
  // requires a non-empty invoice_number; clearing the number reverts to
  // uninvoiced. A null/empty/whitespace-only number with invoiced=true is
  // rejected instead of stored.
  const trimmed =
    invoiceNumber === undefined
      ? record.invoiceNumber
      : invoiceNumber === null || invoiceNumber.trim() === ""
        ? null
        : invoiceNumber.trim();
  const nextNumber = invoiced ? trimmed : null;
  if (invoiced && nextNumber === null) {
    throw new SupplyError(
      "invalid_print_job_state",
      "invoiced needs a non-empty invoice number",
    );
  }
  await dbFor(env)
    .update(printJob)
    .set({ invoiced, invoiceNumber: nextNumber, updatedAt: now })
    .where(eq(printJob.id, record.id));
  await recordChange(env, actor, {
    entity: "print_job",
    entityId: record.id,
    field: "invoiced",
    before: String(record.invoiced),
    after: String(invoiced),
  });
  if (nextNumber !== record.invoiceNumber) {
    await recordChange(env, actor, {
      entity: "print_job",
      entityId: record.id,
      field: "invoice_number",
      before: record.invoiceNumber ?? "",
      after: nextNumber ?? "",
    });
  }
}
