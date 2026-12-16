import { MoneyError } from "./voucher.ts";

const BLOWING_OWNERS = ["van_phat", "tue_nhi"] as const;
type BlowingOwner = (typeof BLOWING_OWNERS)[number];

export function parseOwner(value: unknown): BlowingOwner {
  if (value === "van_phat" || value === "tue_nhi") return value;
  throw new MoneyError(
    "invalid_owner",
    `${String(value)} is not a blowing owner`,
  );
}

export function ownerOfPartner(partnerId: string | null): BlowingOwner {
  return partnerId === null ? "van_phat" : "tue_nhi";
}

export function ownerShare(
  close: { vpShare: number; tnShare: number },
  owner: BlowingOwner,
): number {
  return owner === "van_phat" ? close.vpShare : close.tnShare;
}

export type SettlementRow = {
  owner: BlowingOwner;
  kind: "receive" | "pay";
  amount: number;
};

type OwnerSettlement = {
  owner: BlowingOwner;
  share: number;
  paid: number;
  contributed: number;
  remaining: number;
};

export function settlementOf(
  owner: BlowingOwner,
  share: number,
  settled: readonly SettlementRow[],
): OwnerSettlement {
  let paid = 0;
  let contributed = 0;
  for (const row of settled) {
    if (row.owner !== owner) continue;
    if (row.kind === "pay") paid += row.amount;
    else contributed += row.amount;
  }
  return {
    owner,
    share,
    paid,
    contributed,
    remaining: share - paid + contributed,
  };
}

type SettlementEvent = { kind: "pay" | "receive"; cap: number };

export function settlementEvent(remaining: number): SettlementEvent | null {
  if (remaining > 0) return { kind: "pay", cap: remaining };
  if (remaining < 0) return { kind: "receive", cap: -remaining };
  return null;
}

export function settlementNote(kind: "receive" | "pay", month: string): string {
  return kind === "pay" ? `Rút lãi tháng ${month}` : `Nộp bù lỗ tháng ${month}`;
}
