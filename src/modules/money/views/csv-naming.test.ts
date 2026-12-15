import { describe, expect, it } from "vitest";

import { toCsv } from "../../platform/public.ts";
import type {
  LedgerRow,
  PayablePartner,
  ReceivablePartner,
} from "../../cash/public.ts";
import { accountExportRows, accountsCsvColumns } from "./accounts/Table.tsx";
import { ledgerCsvColumns } from "./ledger/Table.tsx";
import { payableCsvColumns } from "./payable/Table.tsx";
import { receivableCsvColumns } from "./receivable/Table.tsx";

const RECEIVABLE: ReceivablePartner = {
  partnerId: "p1",
  code: "DT-1",
  name: "Khách Ngắn",
  fullName: "CÔNG TY TNHH KHÁCH ĐẦY ĐỦ",
  role: "customer",
  paymentMode: "prepaid",
  totalBilled: 100,
  totalPaid: 0,
  receivable: 100,
  orders: [],
};

const PAYABLE: PayablePartner = {
  partnerId: "s1",
  code: "NCC-1",
  name: "NCC Ngắn",
  fullName: "CÔNG TY TNHH NCC ĐẦY ĐỦ",
  supplierKind: "material",
  paymentMode: "credit",
  totalBilled: 100,
  totalPaid: 0,
  payable: 100,
  documents: [],
};

const VOUCHER: LedgerRow = {
  id: "v1",
  code: "PT-1",
  kind: "receive",
  category: "customer_receipt",
  partnerId: "p1",
  partnerName: "Khách Ngắn",
  partnerFullName: "CÔNG TY TNHH KHÁCH ĐẦY ĐỦ",
  employeeId: null,
  employeeName: null,
  account: "cash",
  unit: "van_phat",
  amount: 100,
  allocatedAmount: 0,
  unallocatedAmount: 100,
  state: "posted",
  note: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  createdBy: "e1",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

describe("money CSV exports use partner full names", () => {
  it("prints partner fullName on phai-thu.csv and phai-tra.csv", () => {
    expect(
      toCsv(receivableCsvColumns, [{ partner: RECEIVABLE, order: null }]),
    ).toContain("CÔNG TY TNHH KHÁCH ĐẦY ĐỦ");
    expect(
      toCsv(payableCsvColumns, [{ partner: PAYABLE, document: null }]),
    ).toContain("CÔNG TY TNHH NCC ĐẦY ĐỦ");
  });

  it("prints partner fullName on so-quy.csv and tai-khoan.csv", () => {
    expect(toCsv(ledgerCsvColumns, [VOUCHER])).toContain(
      "CÔNG TY TNHH KHÁCH ĐẦY ĐỦ",
    );
    const accountsRows = accountExportRows(
      [
        {
          account: "cash",
          openingBalance: 0,
          inTotal: 100,
          outTotal: 0,
          balance: 100,
        },
      ],
      [VOUCHER],
      [],
    );
    expect(toCsv(accountsCsvColumns, accountsRows)).toContain(
      "CÔNG TY TNHH KHÁCH ĐẦY ĐỦ",
    );
    expect(toCsv(accountsCsvColumns, accountsRows)).not.toContain("Khách Ngắn");
  });
});
