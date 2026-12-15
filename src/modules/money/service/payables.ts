import {
  listSupplierAllocations,
  MoneyError,
  postedSupplierPaid,
  type PayableDocument,
  type PayablePartner,
  type SupplierAllocation,
  type VoucherLineInput,
} from "../../cash/public.ts";
import { listPartners, type CatalogPartner } from "../../catalog/public.ts";
import { asInteger, type Env } from "../../platform/public.ts";
import {
  listSupplierDocuments,
  type SupplierDocument,
} from "../../supply/public.ts";
import { isRecord } from "./session.ts";
import type { BoardReads } from "./board-reads.ts";

type PayableBoard = { total: number; partners: PayablePartner[] };

function groupPayables(
  documents: readonly SupplierDocument[],
  allocations: readonly SupplierAllocation[],
  partners: readonly CatalogPartner[],
): PayableBoard {
  const byId = new Map(partners.map((partner) => [partner.id, partner]));
  const paid = postedSupplierPaid(allocations);
  const grouped = new Map<string, PayablePartner>();
  for (const document of documents) {
    if (document.cancelled) continue;
    const settled = paid.get(`${document.referenceType}:${document.id}`) ?? 0;
    const payable = document.amount - settled;
    if (payable === 0) continue;
    const partner = byId.get(document.supplierId);
    const entry = grouped.get(document.supplierId) ?? {
      partnerId: document.supplierId,
      code: partner?.code ?? "",
      name: partner?.name ?? "",
      fullName: partner?.fullName ?? null,
      supplierKind:
        partner?.supplierKind ??
        (document.referenceType === "print_job" ? "silk" : "material"),
      paymentMode: partner?.paymentMode ?? "prepaid",
      totalBilled: 0,
      totalPaid: 0,
      payable: 0,
      documents: [],
    };
    const row: PayableDocument = {
      id: document.id,
      referenceType: document.referenceType,
      unit: document.unit,
      createdAt: document.createdAt,
      summary: document.summary,
      received: document.received,
      invoiced: document.invoiced,
      invoiceNumber: document.invoiceNumber ?? null,
      amount: document.amount,
      paid: settled,
      payable,
    };
    entry.totalBilled += document.amount;
    entry.totalPaid += settled;
    entry.payable += payable;
    entry.documents.push(row);
    grouped.set(document.supplierId, entry);
  }
  const rows = [...grouped.values()]
    .map((entry) => ({
      ...entry,
      documents: entry.documents.sort((left, right) =>
        right.createdAt.localeCompare(left.createdAt),
      ),
    }))
    .sort((left, right) => right.payable - left.payable);
  return {
    total: rows.reduce((sum, row) => sum + row.payable, 0),
    partners: rows,
  };
}

export async function payablesByPartner(
  env: Env,
  reads?: BoardReads,
): Promise<PayableBoard> {
  const documents =
    reads?.supplierDocuments ?? (await listSupplierDocuments(env));
  const allocations =
    reads?.supplierAllocations ?? (await listSupplierAllocations(env));
  return groupPayables(
    documents,
    allocations,
    reads?.partners ?? (await listPartners(env)),
  );
}

export async function blowingPayablesByPartner(
  env: Env,
  reads?: BoardReads,
): Promise<PayableBoard> {
  const documents =
    reads?.supplierDocuments ?? (await listSupplierDocuments(env));
  const allocations =
    reads?.supplierAllocations ?? (await listSupplierAllocations(env));
  const partners = reads?.partners ?? (await listPartners(env));
  return groupPayables(
    documents.filter((document) => document.unit === "blowing_machine"),
    allocations,
    partners,
  );
}

export function parseSupplierAllocations(
  raw: Record<string, unknown>,
): VoucherLineInput[] {
  if (raw.allocations === undefined) return [];
  if (!Array.isArray(raw.allocations)) {
    throw new MoneyError("invalid_allocation", "allocations is a list");
  }
  return raw.allocations.map((entry) => {
    if (!isRecord(entry)) {
      throw new MoneyError(
        "invalid_allocation",
        "an allocation line must be an object",
      );
    }
    const referenceId =
      typeof entry.referenceId === "string" ? entry.referenceId.trim() : "";
    if (
      (entry.referenceType !== "purchase_order" &&
        entry.referenceType !== "print_job") ||
      referenceId === ""
    ) {
      throw new MoneyError(
        "invalid_allocation",
        "a supplier payment allocates to a purchase order or a print job",
      );
    }
    const amount = asInteger(entry.allocatedAmount, (message) => {
      throw new MoneyError("invalid_voucher_amount", message);
    });
    if (amount <= 0) {
      throw new MoneyError(
        "invalid_voucher_amount",
        "an allocation is a whole amount above zero",
      );
    }
    return {
      referenceType: entry.referenceType,
      referenceId,
      allocatedAmount: amount,
    };
  });
}

export async function assertSupplierTargetsValid(
  env: Env,
  partnerId: string,
  lines: readonly VoucherLineInput[],
  excludeVoucherId: string | null,
): Promise<void> {
  const targets = lines.filter(
    (line) =>
      line.referenceType === "purchase_order" ||
      line.referenceType === "print_job",
  );
  if (targets.length === 0) return;
  const [documents, allocations] = await Promise.all([
    listSupplierDocuments(env),
    listSupplierAllocations(env),
  ]);
  const byKey = new Map(
    documents.map((document) => [
      `${document.referenceType}:${document.id}`,
      document,
    ]),
  );
  const committed = new Map<string, number>();
  for (const line of allocations) {
    if (line.voucherId === excludeVoucherId) continue;
    const key = `${line.referenceType}:${line.referenceId}`;
    committed.set(key, (committed.get(key) ?? 0) + line.allocatedAmount);
  }
  for (const line of targets) {
    const key = `${line.referenceType}:${line.referenceId}`;
    const document = byKey.get(key);
    if (!document)
      throw new MoneyError(
        "invalid_reference",
        `${key} names no supplier document`,
      );
    if (document.cancelled)
      throw new MoneyError(
        "invalid_allocation",
        `${document.code} is cancelled`,
      );
    if (document.supplierId !== partnerId) {
      throw new MoneyError(
        "invalid_allocation",
        `${document.code} belongs to another supplier`,
      );
    }
    const used = committed.get(key) ?? 0;
    if (used + line.allocatedAmount > document.amount) {
      throw new MoneyError(
        "allocation_exceeds_payable",
        `${document.code} has ${Math.max(0, document.amount - used)} left to pay`,
      );
    }
    committed.set(key, used + line.allocatedAmount);
  }
}
