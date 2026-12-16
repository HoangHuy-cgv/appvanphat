import type { Env } from "../../platform/public.ts";
import { listPrintJobRecords } from "./print-jobs.ts";
import { listPurchaseOrderRecords } from "./purchase-orders.ts";

export type SupplierDocument = {
  id: string;
  referenceType: "purchase_order" | "print_job";
  code: string;
  supplierId: string;
  unit: "van_phat" | "blowing_machine";
  createdAt: string;
  summary: string;
  received: boolean;
  invoiced: boolean;
  invoiceNumber: string | null;
  cancelled: boolean;
  amount: number;
};

function summaryOf(names: readonly string[]): string {
  const first = names[0] ?? "";
  if (first === "") return "—";
  return names.length > 1 ? `${first} (+${names.length - 1})` : first;
}

export async function listSupplierDocuments(
  env: Env,
): Promise<SupplierDocument[]> {
  const [orders, jobs] = await Promise.all([
    listPurchaseOrderRecords(env),
    listPrintJobRecords(env),
  ]);
  const documents: SupplierDocument[] = [
    ...orders.map((order) => ({
      id: order.id,
      referenceType: "purchase_order" as const,
      code: order.code,
      supplierId: order.supplierId,
      unit: order.unit,
      createdAt: order.createdAt.toISOString(),
      summary: summaryOf(order.lines.map((line) => line.name)),
      received: order.state === "received",
      invoiced: order.invoiced,
      invoiceNumber: order.invoiceNumber ?? null,
      cancelled: order.state === "cancel",
      amount: order.amount,
    })),
    ...jobs.map((job) => ({
      id: job.id,
      referenceType: "print_job" as const,
      code: job.code,
      supplierId: job.supplierId,
      unit: "van_phat" as const,
      createdAt: job.createdAt.toISOString(),
      summary: summaryOf(job.lines.map((line) => line.name)),
      received: job.state === "closed",
      invoiced: job.invoiced,
      invoiceNumber: job.invoiceNumber ?? null,
      cancelled: job.state === "cancel",
      amount: job.amount,
    })),
  ];
  return documents.sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt),
  );
}

export async function readSupplierDocumentCodes(
  env: Env,
  refs: readonly { referenceType: string; referenceId: string }[],
): Promise<Map<string, string>> {
  const codes = new Map<string, string>();
  const tables = {
    purchase_order: "purchase_order",
    print_job: "print_job",
  } as const;
  for (const [referenceType, table] of Object.entries(tables)) {
    const ids = refs
      .filter((ref) => ref.referenceType === referenceType)
      .map((ref) => ref.referenceId);
    if (ids.length === 0) continue;
    const marks = ids.map(() => "?").join(",");
    const rows = await env.DB.prepare(
      `select id, code from ${table} where id in (${marks})`,
    )
      .bind(...ids)
      .all<{ id: string; code: string }>();
    for (const row of rows.results ?? [])
      codes.set(`${referenceType}:${row.id}`, row.code);
  }
  return codes;
}
