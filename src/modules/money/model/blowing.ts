export type BlowingMonth = {
  month: string;
  revenue: number;
  expense: number;
  result: number;
};

export type BlowingSaleAmount = {
  state: "posted" | "cancel";
  subtotal: number;
  month: string;
};

export type BlowingVoucherAmount = {
  kind: "receive" | "pay";
  amount: number;
  settlementMonth: string | null;
  month: string;
};

export function summarizeBlowing(
  sales: readonly BlowingSaleAmount[],
  vouchers: readonly BlowingVoucherAmount[],
): { fund: number; months: BlowingMonth[] } {
  let fund = 0;
  const byMonth = new Map<string, BlowingMonth>();
  const entryFor = (month: string): BlowingMonth => {
    const entry = byMonth.get(month) ?? {
      month,
      revenue: 0,
      expense: 0,
      result: 0,
    };
    byMonth.set(month, entry);
    return entry;
  };

  for (const sale of sales) {
    if (sale.state !== "posted") continue;
    entryFor(sale.month).revenue += sale.subtotal;
  }
  for (const voucher of vouchers) {
    fund += voucher.kind === "receive" ? voucher.amount : -voucher.amount;
    const month = voucher.settlementMonth ?? voucher.month;
    const entry = entryFor(month);
    if (voucher.settlementMonth === null && voucher.kind === "pay")
      entry.expense += voucher.amount;
  }
  for (const entry of byMonth.values())
    entry.result = entry.revenue - entry.expense;

  return {
    fund,
    months: [...byMonth.values()].sort((left, right) =>
      right.month.localeCompare(left.month),
    ),
  };
}
