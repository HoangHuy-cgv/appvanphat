import { describe, expect, it } from "vitest";
import * as fc from "fast-check";

import {
  buildTypstDocument,
  capitalizeWords,
  escapeCsvCell,
  fmtVND,
  pdfFilenameFor,
  toCsv,
  type PdfSheetSpec,
} from "../../src/modules/platform/public.ts";
import {
  bookedTotals,
  deliveryNotePdfSpec,
  lineGoodsFromMicros,
  orderSheetPdfSpec,
  quotationPdfSpec,
  quotationPrintModel,
  settledTotals,
  toolRowsFor,
  type DeliveryNoteView,
  type OrderView,
  type ProductGroup,
  type QuotationView,
} from "../../src/modules/sales/public.ts";

type MoneyRow = {
  code: string;
  partner: string;
  amount: number | null;
  note: string | null | undefined;
};

const MONEY_COLUMNS = [
  { header: "Mã", value: (row: MoneyRow) => row.code },
  { header: "Khách hàng", value: (row: MoneyRow) => row.partner },
  { header: "Số tiền", value: (row: MoneyRow) => row.amount },
  { header: "Ghi chú", value: (row: MoneyRow) => row.note },
] as const;

const MONEY_ROWS: MoneyRow[] = [
  { code: "PT-2601-001", partner: "Vạn Phát", amount: 1500000, note: null },
  {
    code: "PT-2601-002",
    partner: 'Công ty, TNHH "An"',
    amount: 2750000,
    note: "Dòng một\ndòng hai",
  },
  {
    code: "PT-2601-003",
    partner: "=cmd|'/c calc'!A0",
    amount: null,
    note: undefined,
  },
];

describe("csv money export golden", () => {
  it("emits the exact byte-stable export for money rows", () => {
    expect(toCsv([...MONEY_COLUMNS], MONEY_ROWS)).toBe(
      "\uFEFFMã,Khách hàng,Số tiền,Ghi chú\r\n" +
        "PT-2601-001,Vạn Phát,1500000,\r\n" +
        'PT-2601-002,"Công ty, TNHH ""An""",2750000,"Dòng một\ndòng hai"\r\n' +
        "PT-2601-003,'=cmd|'/c calc'!A0,,\r\n",
    );
  });

  it("keeps every data row at the header width with CRLF endings under random cells", () => {
    const textArb = fc
      .string({ maxLength: 24 })
      .filter((text) => !/[\r\n]/.test(text));
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            code: textArb,
            partner: textArb,
            amount: fc.option(fc.integer({ min: 0, max: 999_999_999 }), {
              nil: null,
            }),
            note: fc.option(textArb, { nil: undefined }),
          }),
          { maxLength: 12 },
        ),
        (rows) => {
          const output = toCsv([...MONEY_COLUMNS], rows);
          expect(output.charCodeAt(0)).toBe(0xfeff);
          expect(output.endsWith("\r\n")).toBe(true);
          const lines = output.slice(1).split("\r\n");
          expect(lines.length).toBe(rows.length + 2);
          expect(lines[0]).toBe("Mã,Khách hàng,Số tiền,Ghi chú");
          for (const [index, row] of rows.entries()) {
            const line = lines[index + 1] as string;
            for (const cell of [row.code, row.partner, row.amount, row.note]) {
              expect(line).toContain(escapeCsvCell(cell));
            }
            if (/^[=+\-@\t\r]/.test(row.code)) {
              expect(escapeCsvCell(row.code)).toMatch(/^("?')/);
            }
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

const QUOTE: QuotationView = {
  id: "q-golden",
  code: "BG-2612-001",
  customer: {
    id: "c-golden",
    code: "KH01",
    name: "Khách Hàng Kiểm Thử",
    paymentMode: "prepaid",
  },
  salesperson: null,
  brand: null,
  productGroup: "laminated_pouch",
  printType: "rotogravure",
  hasCylinder: false,
  colorCount: 3,
  cylinderQuantity: 3,
  cylinderUnitPrice: 2000000,
  plateFee: 0,
  toolAmount: 6000000,
  designFileKey: null,
  note: null,
  state: "priced",
  effectiveState: "priced",
  rejectionReason: null,
  pricedAt: "2026-12-06T00:00:00.000Z",
  expiresAt: "2026-12-21T00:00:00.000Z",
  convertedOrderId: null,
  convertedOrderCode: null,
  createdAt: "2026-12-06T00:00:00.000Z",
  updatedAt: "2026-12-06T00:00:00.000Z",
  lines: [
    {
      id: "ql-golden",
      productId: null,
      productName: "Túi màng ghép kiểm thử",
      productFullName: null,
      quantityMicros: 2000000000,
      quantity: 2000,
      moqMicros: 2000000000,
      moq: 2000,
      unitPrice: 13500,
      spec: {},
      convertedProductId: null,
    },
  ],
};

function goldenOrder(): OrderView {
  return {
    id: "o-golden",
    code: "DH-2612-001",
    quotationId: "q-golden",
    quotationCode: "BG-2612-001",
    customer: {
      id: "c-golden",
      code: "KH01",
      name: "Khách Hàng Kiểm Thử",
      taxCode: "0312345678",
      contactPhone: "0901234567",
      shippingAddress: "123 Xa Lộ Hà Nội, TP.HCM",
    },
    salesperson: null,
    brand: null,
    paymentMode: "prepaid",
    vatRate: 8,
    productGroup: "laminated_pouch" as ProductGroup,
    printType: "rotogravure",
    route: "in_house",
    orderType: "new_print",
    designFileKey: null,
    state: "sale",
    createdAt: "2026-12-06T00:00:00.000Z",
    updatedAt: "2026-12-06T00:00:00.000Z",
    hasLiveChildren: false,
    invoiced: false,
    invoiceNumber: null,
    note: "Giao đúng tiến độ",
    hasPendingPlateFee: false,
    tool: { cylinderQuantity: 3, cylinderUnitPrice: 2000000, plateFee: 0 },
    lines: [
      {
        id: "l-golden",
        productId: "p-golden",
        productCode: "SP-00001",
        productName: "Túi màng ghép kiểm thử",
        productFullName: null,
        productGroup: "laminated_pouch" as ProductGroup,
        printType: "rotogravure",
        route: "in_house",
        quantity: 2000,
        quantityMicros: 2000000000,
        unitPrice: 13500,
        lineAmount: 27000000,
        deliveryDate: null,
        designFileKey: null,
        bomVersion: 1,
        ledger: {
          ordered: 2000,
          received: 0,
          produced: 2100,
          delivered: 0,
          settled: 2100,
          remaining: 2100,
          openWorkOrders: 0,
        },
        lineFull: false,
      },
    ],
    goods: 27000000,
    toolAmount: 6000000,
    toolCharges: [],
    toolChargeAmount: 0,
    orderTotal: 35640000,
    settlementTotal: 37098000,
    amountToCollect: 37098000,
    orderPaid: 20000000,
    orderReceivable: 17098000,
    refundDue: 0,
    requiredDeposit: null,
    missingPrice: false,
    singleRoute: true,
    needsBrand: false,
    printed: true,
    full: false,
    completed: false,
  };
}

const GOLDEN_NOTE: DeliveryNoteView = {
  id: "px-golden",
  code: "PX-2612-001",
  salesOrderId: "o-golden",
  orderCode: "DH-2612-001",
  customerName: "Khách Hàng Kiểm Thử",
  state: "delivery_done",
  photoKey: null,
  postedBy: null,
  postedAt: null,
  createdAt: "2026-12-06T00:00:00.000Z",
  lines: [
    {
      productName: "Túi màng ghép kiểm thử",
      productFullName: null,
      unit: "piece",
      quantity: "2.100",
      unitPrice: 13500,
    },
  ],
};

function columnWidthSum(spec: PdfSheetSpec): number {
  return spec.table.columns.reduce((sum, column) => sum + column.widthPct, 0);
}

describe("print sheet goldens", () => {
  it("keeps quotation totals anchored to the goods plus tool grand", () => {
    const built = quotationPrintModel(QUOTE);
    expect(built.goods).toBe(27000000);
    expect(built.tool).toBe(6000000);
    expect(built.grand).toBe(35640000);
    const spec = quotationPdfSpec(QUOTE);
    expect(spec.filename).toBe("BG-2612-001-bao-gia.pdf");
    expect(spec.pageSetup).toBe("a4-portrait");
    expect(spec.table.tfootRows?.[0]?.value).toBe(fmtVND(33000000));
    expect(spec.table.tfootRows?.[2]?.value).toBe(fmtVND(35640000));
    expect(spec.wordsLine?.text).toContain(capitalizeWords(35640000));
    expect(spec).toMatchSnapshot();
  });

  it("keeps booked sheets anchored to orderTotal and settled sheets to settlementTotal", () => {
    const order = goldenOrder();
    const booked = bookedTotals(order);
    const expectedBooked =
      order.lines.reduce(
        (sum, line) =>
          sum + lineGoodsFromMicros(line.quantityMicros, line.unitPrice ?? 0),
        0,
      ) + toolRowsFor(order).reduce((sum, row) => sum + (row.amount ?? 0), 0);
    expect(booked.subtotal).toBe(expectedBooked);
    expect(booked.grand).toBe(order.orderTotal);
    expect(booked.subtotal + (booked.grand - booked.subtotal)).toBe(
      booked.grand,
    );
    const settled = settledTotals(order);
    expect(settled.grand).toBe(order.settlementTotal);
    expect(settled.subtotal).toBeLessThanOrEqual(settled.grand);
    expect(order.orderReceivable).toBe(order.settlementTotal - order.orderPaid);
  });

  it("keeps every sheet table at one hundred percent width", () => {
    const order = goldenOrder();
    const specs: Array<[string, PdfSheetSpec]> = [
      ["quotation", quotationPdfSpec(QUOTE)],
      ["order", orderSheetPdfSpec("order", order)],
      ["contract", orderSheetPdfSpec("contract", order)],
      ["production", orderSheetPdfSpec("production", order)],
      ["payment_request", orderSheetPdfSpec("payment_request", order)],
      ["delivery", deliveryNotePdfSpec(GOLDEN_NOTE)],
    ];
    for (const [name, spec] of specs) {
      expect(`${name}:${columnWidthSum(spec)}`).toBe(`${name}:100`);
      expect(spec.filename).toMatch(/\.pdf$/);
      expect(spec.table.rows.length).toBeGreaterThan(0);
    }
    expect(specs).toMatchSnapshot();
  });

  it("keeps the payment request debt block consistent with paid and receivable", () => {
    const order = goldenOrder();
    const spec = orderSheetPdfSpec("payment_request", order);
    const values = spec.table.tfootRows?.map((row) => row.value) ?? [];
    const settled = settledTotals(order);
    expect(values).toContain(fmtVND(settled.subtotal));
    expect(values).toContain(fmtVND(settled.grand));
    expect(values).toContain(fmtVND(order.orderPaid));
    expect(values).toContain(fmtVND(order.orderReceivable));
    expect(spec.wordsLine?.text).toContain(
      capitalizeWords(order.orderReceivable),
    );
  });

  it("renders deterministic Typst geometry per page setup", () => {
    const order = goldenOrder();
    const a4 = buildTypstDocument(orderSheetPdfSpec("order", order), null);
    expect(a4).toContain("width: 210mm,");
    expect(a4).toContain("height: 297mm,");
    expect(a4).toContain(
      "margin: (top: 12mm, right: 15mm, bottom: 12mm, left: 25mm),",
    );
    expect(a4).toContain("ĐƠN ĐẶT HÀNG");
    expect(a4).toContain("35.640.000");
    const a5 = buildTypstDocument(deliveryNotePdfSpec(GOLDEN_NOTE), null);
    expect(a5).toContain("width: 210mm,");
    expect(a5).toContain("height: 148mm,");
    expect(a5).toContain(
      "margin: (top: 6mm, right: 10mm, bottom: 10mm, left: 10mm),",
    );
    expect(a5).toContain("PHIẾU XUẤT KHO");
  });

  it("emits ASCII-only filenames for every sheet kind", () => {
    const names = [
      pdfFilenameFor("quotation", "BG-2612-001"),
      pdfFilenameFor("order", "DH-2612-001"),
      pdfFilenameFor("contract", "DH-2612-001"),
      pdfFilenameFor("production", "DH-2612-001"),
      pdfFilenameFor("payment_request", "DH-2612-001"),
      pdfFilenameFor("delivery", "PX-2612-001"),
      pdfFilenameFor("purchase", "PO-2612-001"),
      pdfFilenameFor("receipt", "PN-2612-001"),
      pdfFilenameFor("silk_job", "IN-2612-001"),
    ];
    expect(names).toEqual([
      "BG-2612-001-bao-gia.pdf",
      "DH-2612-001-don-dat-hang.pdf",
      "DH-2612-001-hop-dong-mua-ban.pdf",
      "DH-2612-001-lenh-san-xuat.pdf",
      "DH-2612-001-thong-bao-thanh-toan.pdf",
      "PX-2612-001-phieu-xuat-kho.pdf",
      "PO-2612-001-don-mua-hang.pdf",
      "PN-2612-001-phieu-nhap-kho.pdf",
      "IN-2612-001-phieu-giao-hang-gia-cong.pdf",
    ]);
    fc.assert(
      fc.property(fc.string({ maxLength: 24 }), (code) => {
        for (const kind of ["order", "delivery", "quotation"] as const) {
          expect(pdfFilenameFor(kind, code)).toMatch(/^[\x00-\x7F]+$/);
        }
      }),
      { numRuns: 100 },
    );
  });
});
