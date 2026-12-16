import { MoneyError, parseVoucherAmount } from "../../cash/public.ts";
import type { VoucherLineInput } from "../../cash/public.ts";
import {
  listFilmSaleAllocations,
  readFilmSaleRecord,
} from "../../cash/public.ts";
import { asInteger, type Env } from "../../platform/public.ts";
import { readOrderSnapshot } from "../../sales/public.ts";
import { isRecord } from "./session.ts";

export function parseOrderAllocations(
  raw: Record<string, unknown>,
  defaultAmount: number,
): VoucherLineInput[] {
  if (typeof raw.orderId === "string" && raw.orderId.trim() !== "") {
    return [
      {
        referenceType: "sales_order",
        referenceId: raw.orderId.trim(),
        allocatedAmount:
          raw.allocatedAmount !== undefined
            ? parseVoucherAmount(raw.allocatedAmount)
            : defaultAmount,
      },
    ];
  }
  if (!Array.isArray(raw.allocations)) return [];
  return raw.allocations.map((entry) => {
    if (!isRecord(entry)) {
      throw new MoneyError(
        "invalid_allocation",
        "an allocation line must be an object",
      );
    }
    const referenceId =
      typeof entry.referenceId === "string" ? entry.referenceId.trim() : "";
    if (entry.referenceType !== "sales_order" || referenceId === "") {
      throw new MoneyError(
        "invalid_allocation",
        "Stage 3 vouchers only allocate to sales orders",
      );
    }
    return {
      referenceType: "sales_order",
      referenceId,
      allocatedAmount: parseVoucherAmount(entry.allocatedAmount),
    };
  });
}

export async function assertOrderTargetsValid(
  env: Env,
  partnerId: string,
  allocations: readonly VoucherLineInput[],
): Promise<void> {
  for (const line of allocations) {
    if (line.referenceType !== "sales_order") continue;
    const target = await readOrderSnapshot(env, line.referenceId);
    if (!target) {
      throw new MoneyError(
        "order_not_found",
        `${line.referenceId} names no sales order`,
      );
    }
    if (target.state === "cancel") {
      throw new MoneyError(
        "invalid_order_state",
        `${target.code} is cancelled`,
      );
    }
    if (target.customerId !== partnerId) {
      throw new MoneyError(
        "invalid_allocation",
        `order ${target.code} does not belong to voucher partner ${partnerId}`,
      );
    }
  }
}

export function parseFilmSaleAllocations(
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
    if (entry.referenceType !== "film_sale" || referenceId === "") {
      throw new MoneyError(
        "invalid_allocation",
        "a film receipt allocates to a film sale",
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
    return { referenceType: "film_sale", referenceId, allocatedAmount: amount };
  });
}

export async function assertFilmSaleTargetsValid(
  env: Env,
  partnerId: string,
  allocations: readonly VoucherLineInput[],
  excludeVoucherId: string | null,
): Promise<void> {
  const targets = allocations.filter(
    (line) => line.referenceType === "film_sale",
  );
  if (targets.length === 0) return;
  const [sales, posted] = await Promise.all([
    Promise.all(
      targets.map((line) => readFilmSaleRecord(env, line.referenceId)),
    ),
    listFilmSaleAllocations(env),
  ]);
  const committed = new Map<string, number>();
  for (const line of posted) {
    if (line.voucherId === excludeVoucherId) continue;
    committed.set(
      line.referenceId,
      (committed.get(line.referenceId) ?? 0) + line.allocatedAmount,
    );
  }
  for (const [index, line] of targets.entries()) {
    const sale = sales[index];
    if (!sale)
      throw new MoneyError(
        "film_sale_not_found",
        `${line.referenceId} names no film sale`,
      );
    if (sale.state !== "posted") {
      throw new MoneyError(
        "invalid_film_sale_state",
        `${sale.code} is not posted`,
      );
    }
    if (sale.partnerId !== partnerId) {
      throw new MoneyError(
        "invalid_allocation",
        `${sale.code} belongs to another partner`,
      );
    }
    const used = committed.get(line.referenceId) ?? 0;
    if (used + line.allocatedAmount > Number(sale.total)) {
      throw new MoneyError(
        "allocation_exceeds_payable",
        `${sale.code} has ${Math.max(0, Number(sale.total) - used)} left to collect`,
      );
    }
    committed.set(line.referenceId, used + line.allocatedAmount);
  }
}
