import type { MaterialRow } from "../../catalog/public.ts";
import type { BlowingOutputView } from "../../inventory/public.ts";
import type {
  FilmTradeView,
  LedgerRow,
  MoneyBoard,
  MoneyRole,
  OpeningBalanceMap,
  TransferView,
} from "../../cash/public.ts";

export type PartyOption = {
  id: string;
  code: string;
  name: string;
  stands: readonly ("customer" | "supplier")[];
};

export type PersonOption = { id: string; name: string };

export type MaterialOption = Pick<MaterialRow, "id" | "code" | "name">;

export function toMaterialOptions(
  materials: readonly MaterialRow[],
): MaterialOption[] {
  return materials
    .filter((material) => material.group === "film" && material.unit === "kg")
    .map((material) => ({
      id: material.id,
      code: material.code,
      name: material.name,
    }));
}

export type MoneyBoardBody = MoneyBoard & { transfers: TransferView[] };

export type ScreenPartnerRow = {
  id: string;
  code: string;
  name: string;
  paymentMode: string;
  customer: { salespersonId: string | null } | null;
  supplier: { kind: string } | null;
};

type RefundOption = Pick<
  LedgerRow,
  "id" | "account" | "createdAt" | "unallocatedAmount"
> & {
  partnerId: string;
};

export type MoneyScreenBody = MoneyBoardBody & {
  periodOpeningBalances?: OpeningBalanceMap;
  focusedVoucher?: LedgerRow;
  refundOptions?: RefundOption[];
  partners: ScreenPartnerRow[];
  people: PersonOption[];
};

export type BlowingScreenBody = MoneyScreenBody & {
  materials: MaterialRow[];
  outputs: BlowingOutputView[];
  purchases: FilmTradeView[];
};

export type PartyWire = {
  id: string;
  code: string;
  name: string;
  paymentMode: string;
  customer: { salespersonId: string | null } | null;
  supplier: { kind: string } | null;
};

export function toPartyOptions(partners: readonly PartyWire[]): PartyOption[] {
  return partners.map((partner) => {
    const stands: ("customer" | "supplier")[] = [];
    if (partner.customer !== null) stands.push("customer");
    if (partner.supplier !== null) stands.push("supplier");
    return { id: partner.id, code: partner.code, name: partner.name, stands };
  });
}

export type MoneyDesk =
  | { screen: "refused" }
  | {
      screen: "open";
      role: MoneyRole;
      board: MoneyBoard;
      periodOpeningBalances?: OpeningBalanceMap;
      focusedVoucher?: LedgerRow;
      refundOptions?: RefundOption[];
      transfers: readonly TransferView[];
      parties: readonly PartyOption[];
      people: readonly PersonOption[];
    };

export type BlowingDesk =
  | { screen: "refused" }
  | (Extract<MoneyDesk, { screen: "open" }> & {
      materials: readonly MaterialOption[];
      outputs: readonly BlowingOutputView[];
      trades: readonly FilmTradeView[];
    });
