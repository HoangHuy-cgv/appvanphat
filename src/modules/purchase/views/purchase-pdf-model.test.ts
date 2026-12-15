import { readFileSync } from "node:fs";
import path from "node:path";

import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import {
  buildTypstDocument,
  compilePdfSheet,
  escapeTypst,
  type TypstRuntimeOverrides,
} from "../../platform/public.ts";
import {
  printJobPdfSpec,
  purchaseOrderPdfSpec,
  purchaseReceiptPdfSpec,
  shouldIncludePurchaseImagePage,
} from "./purchase-pdf-model.ts";
import type { PrintJobView, PurchaseOrderView, ReceiptView } from "./types.ts";

const rootDir = path.resolve(import.meta.dirname, "../../../..");

function loadTestOverrides(): TypstRuntimeOverrides {
  return {
    compilerWasmBytes: new Uint8Array(
      readFileSync(
        path.join(
          rootDir,
          "node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm",
        ),
      ),
    ),
    rendererWasmBytes: new Uint8Array(
      readFileSync(
        path.join(
          rootDir,
          "node_modules/@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer_bg.wasm",
        ),
      ),
    ),
    fonts: [
      new Uint8Array(
        readFileSync(path.join(rootDir, "public/fonts/be-vietnam-pro-400.ttf")),
      ),
      new Uint8Array(
        readFileSync(
          path.join(rootDir, "public/fonts/be-vietnam-pro-400-italic.ttf"),
        ),
      ),
      new Uint8Array(
        readFileSync(path.join(rootDir, "public/fonts/be-vietnam-pro-700.ttf")),
      ),
    ],
    logoSvgBytes: new Uint8Array(
      readFileSync(path.join(rootDir, "public/brand/logo-vanphat-mark.svg")),
    ),
  };
}

const ORDER: PurchaseOrderView = {
  id: "po-1",
  code: "PO-2612-001",
  origin: "order",
  state: "ordered",
  salesOrderId: "o-1",
  salesOrderCode: "DH-2612-001",
  customer: { id: "c-1", name: "Khách Hàng Kiểm Thử" },
  supplier: { id: "sup-tt", code: "ANHTUNG", name: "Cơ sở in Thanh Tùng" },
  unit: "van_phat",
  invoiced: false,
  invoiceNumber: null,
  note: null,
  createdBy: "director",
  createdByName: "Giám đốc",
  orderType: "new_print",
  route: "in_house",
  designFileKey: null,
  createdAt: "2026-12-06T00:00:00.000Z",
  updatedAt: "2026-12-06T00:00:00.000Z",
  subtotal: 50_000_000,
  vat: 4_000_000,
  amount: 54_000_000,
  paid: 0,
  payable: 54_000_000,
  lines: [
    {
      id: "line-1",
      kind: "printed_film",
      materialId: "mat-pet",
      productId: "p-1",
      salesOrderLineId: "l-1",
      designFileKey: null,
      name: "PET 888 Phấn Thơm",
      fullName: "Màng PET in 888 phấn thơm K620 12mic",
      unit: "kg",
      quantity: 1000,
      received: 0,
      returned: 0,
      netReceived: 0,
      unitPrice: 50_000,
      lineAmount: 50_000_000,
    },
  ],
  receipts: [],
  actions: {
    edit: false,
    receive: false,
    close: false,
    cancel: false,
    return: false,
  },
};

const PRINT_JOB: PrintJobView = {
  id: "pj-1",
  code: "IN-2612-001",
  state: "sent",
  supplier: { id: "sup-silk", code: "INLUA", name: "Xưởng In Lụa Minh Tâm" },
  invoiced: false,
  invoiceNumber: null,
  note: null,
  createdAt: "2026-12-06T00:00:00.000Z",
  sentAt: "2026-12-07T00:00:00.000Z",
  amount: 1_500_000,
  paid: 500_000,
  payable: 1_000_000,
  lines: [
    {
      id: "pjl-1",
      salesOrderId: "o-1",
      salesOrderCode: "DH-2612-001",
      customer: { id: "c-1", name: "Khách Hàng Kiểm Thử" },
      salesOrderLineId: "l-1",
      productId: "p-1",
      designFileKey: null,
      name: "Túi NGCS In Lụa 25x35",
      brand: null,
      materialSpec: "PE trắng sữa 80 mic",
      unit: "piece",
      sent: 500,
      returned: 0,
      damaged: 0,
      outstanding: 500,
      unitPrice: 3_000,
      lineAmount: 1_500_000,
    },
  ],
  actions: { send: false, return: true, cancel: false },
};

describe("shouldIncludePurchaseImagePage", () => {
  it("reserves the image appendix for artwork-specific lines with a design key", () => {
    expect(shouldIncludePurchaseImagePage(ORDER)).toBe(false);
    expect(
      shouldIncludePurchaseImagePage({
        ...ORDER,
        designFileKey: "design-file-abc",
      }),
    ).toBe(true);
    const stock: PurchaseOrderView = {
      ...ORDER,
      designFileKey: "design-file-abc",
      lines: [{ ...ORDER.lines[0]!, kind: "accessory" }],
    };
    expect(shouldIncludePurchaseImagePage(stock)).toBe(false);
    const stockPrinted: PurchaseOrderView = {
      ...ORDER,
      origin: "stock",
      designFileKey: "design-file-abc",
    };
    expect(shouldIncludePurchaseImagePage(stockPrinted)).toBe(false);
  });
});

describe("purchaseOrderPdfSpec", () => {
  it("reuses stored subtotal, VAT, and total with the supplier block and compiles on A4 portrait", async () => {
    const spec = purchaseOrderPdfSpec(ORDER);
    expect(spec.filename).toBe("PO-2612-001-don-mua-hang.pdf");
    expect(spec.pageSetup).toBe("a4-portrait");
    expect(spec.typography).toMatchObject({
      baseSize: "11pt",
      tableSize: "10pt",
      pageMargin: "(top: 12mm, right: 15mm, bottom: 12mm, left: 25mm)",
    });
    expect(spec.compactChrome).toBe(true);
    expect(spec.justifySections).toBe(true);
    expect(spec.showWatermark).toBe(true);
    expect(spec.showLetterhead).toBe(true);
    expect(spec.table.columns.map((column) => column.header)).toEqual([
      "STT",
      "Tên hàng / Vật tư",
      "Số lượng",
      "Đơn giá (VNĐ)",
      "Thành tiền (VNĐ)",
    ]);
    expect(spec.table.rows[0]).toEqual([
      "1",
      "Màng PET in 888 phấn thơm K620 12mic",
      "1.000 kg",
      "50.000",
      "50.000.000",
    ]);
    expect(spec.table.tfootRows?.map((row) => row.label)).toEqual([
      "Tiền hàng chưa VAT:",
      "Thuế GTGT (8%):",
      "TỔNG GIÁ TRỊ ĐƠN MUA:",
    ]);
    expect(spec.table.tfootRows?.at(0)).toMatchObject({
      value: "50.000.000",
      plain: true,
    });
    expect(spec.table.tfootRows?.at(-1)).toMatchObject({
      value: "54.000.000",
      highlightGrand: true,
    });
    expect(spec.wordsLine).toMatchObject({ label: "Bằng chữ:", boxed: true });
    expect(spec.sections).toHaveLength(1);
    expect(spec.sections?.[0]?.items).toHaveLength(2);
    expect(spec.signatures?.gapMm).toBe(28);
    expect(spec.signatures?.items).toHaveLength(2);
    expect(spec.appendix).toBeUndefined();

    const typst = buildTypstDocument(spec, null);
    expect(typst).toContain("ĐƠN MUA HÀNG");
    expect(typst).toContain("Số đơn mua:");
    expect(typst).toContain("Cơ sở in Thanh Tùng (ANHTUNG)");
    expect(typst).toContain("Địa chỉ giao hàng:");
    expect(typst).toContain(
      "336 Đoàn Nguyễn Tuấn, Xã Hưng Long, TP. Hồ Chí Minh",
    );
    expect(typst).toContain("Thuế GTGT (8%):");
    expect(typst).toContain("TỔNG GIÁ TRỊ ĐƠN MUA:");
    expect(typst).toContain("Năm mươi bốn triệu đồng.");
    expect(typst).toContain("Điều khoản giao nhận:");
    expect(typst).toContain("Giao đúng quy cách, số lượng theo đơn mua.");
    expect(typst).toContain("1.000 kg");
    expect(typst).not.toContain("ĐVT");
    expect(typst).not.toContain(
      "336 Đoàn Nguyễn Tuấn, Xã Hưng Long, TP. Hồ Chí Minh).",
    );
    expect(typst).not.toContain("VAT (8%):");
    expect(typst).not.toContain("Tổng Cộng Thanh Toán:");

    const compiled = await compilePdfSheet(spec, loadTestOverrides());
    expect(
      Buffer.from(compiled.pdfBytes.subarray(0, 5)).toString("latin1"),
    ).toBe("%PDF-");
    const doc = await PDFDocument.load(compiled.pdfBytes);
    expect(doc.getPageCount()).toBe(1);
    const page = doc.getPage(0);
    expect(Math.round(page.getWidth())).toBe(595);
    expect(Math.round(page.getHeight())).toBe(842);
  }, 20_000);
});

describe("printJobPdfSpec", () => {
  it("builds Sheet 9 on A5 landscape with materialSpec, compact header, and zero money strings", async () => {
    const spec = printJobPdfSpec(PRINT_JOB);
    expect(spec.filename).toBe("IN-2612-001-phieu-giao-hang-gia-cong.pdf");
    expect(spec.pageSetup).toBe("a5-landscape");
    expect(spec.typography).toMatchObject({
      baseSize: "9.5pt",
      titleSize: "13.5pt",
      tableSize: "9pt",
      footerSize: "8pt",
      hintSize: "8pt",
    });
    expect(spec.compactChrome).toBe(true);
    expect(spec.showWatermark).toBe(true);
    expect(spec.showLetterhead).toBe(false);
    expect(spec.compactCompanyHeader).toBe("BAO BÌ VẠN PHÁT");
    expect(spec.table.columns).toHaveLength(5);
    expect(spec.signatures?.items).toEqual([
      { role: "NGƯỜI GIAO HÀNG", hint: "(Ký, ghi rõ họ tên)" },
      { role: "NHÀ CUNG CẤP", hint: "(Ký, ghi rõ họ tên)" },
    ]);

    const typst = buildTypstDocument(spec, null);
    expect(typst).toContain("BAO BÌ VẠN PHÁT");
    expect(typst).toContain("PHIẾU GIAO HÀNG GIA CÔNG");
    expect(typst).toContain("Mã phiếu:");
    expect(typst).toContain(escapeTypst("IN-2612-001"));
    expect(typst).toContain("Xưởng In Lụa Minh Tâm");
    expect(typst).toContain("Túi NGCS In Lụa 25x35");
    expect(typst).toContain("PE trắng sữa 80 mic");
    expect(typst).toContain("túi");
    expect(typst).toContain("500");

    expect(typst).not.toContain(" đ");
    expect(typst).not.toContain("Còn phải trả");
    expect(typst).not.toContain("1.500.000");
    expect(typst).not.toContain("3.000");
    expect(typst).not.toContain("1.000.000");

    const compiled = await compilePdfSheet(spec, loadTestOverrides());
    expect(
      Buffer.from(compiled.pdfBytes.subarray(0, 5)).toString("latin1"),
    ).toBe("%PDF-");
    const doc = await PDFDocument.load(compiled.pdfBytes);
    expect(doc.getPageCount()).toBe(1);
    const page = doc.getPage(0);
    expect(Math.round(page.getWidth())).toBe(595);
    expect(Math.round(page.getHeight())).toBe(420);
  }, 20_000);
});

describe("purchase appendix rules", () => {
  it("appends one page per pictured line for print-film orders", async () => {
    const appendixPdf = await PDFDocument.create();
    appendixPdf.addPage([300, 400]);
    const appendixBytes = new Uint8Array(await appendixPdf.save());
    const spec = purchaseOrderPdfSpec({
      ...ORDER,
      lines: [{ ...ORDER.lines[0]!, designFileKey: "design-file-l1" }],
    });
    expect(spec.appendix).toBeUndefined();
    expect(spec.productAppendices).toHaveLength(1);
    expect(spec.productAppendices?.[0]?.imageUrl).toBe(
      "/api/sales/designs/design-file-l1",
    );

    const typst = buildTypstDocument(
      spec,
      null,
      new Map([
        [
          "/api/sales/designs/design-file-l1",
          { virtualPath: "/appendix-2.png", pageCount: 1 },
        ],
      ]),
    );
    expect(typst).toContain("PHỤ LỤC: HÌNH ẢNH SẢN PHẨM");

    const compiled = await compilePdfSheet(spec, {
      ...loadTestOverrides(),
      extraAppendixBytes: [appendixBytes],
      extraAppendixExts: ["pdf"],
    });
    const doc = await PDFDocument.load(compiled.pdfBytes);
    expect(doc.getPageCount()).toBe(2);
    expect(compiled.svgPages).toHaveLength(2);
  }, 20_000);

  it("omits every appendix for stock-supply orders", () => {
    const spec = purchaseOrderPdfSpec({
      ...ORDER,
      origin: "stock",
      designFileKey: "design-file-abc",
      lines: [{ ...ORDER.lines[0]!, designFileKey: "design-file-l1" }],
    });
    expect(spec.appendix).toBeUndefined();
    expect(spec.productAppendices).toBeUndefined();
  });

  it("falls back to the single header artwork when no line carries an image", () => {
    const spec = purchaseOrderPdfSpec({
      ...ORDER,
      designFileKey: "design-file-abc",
    });
    expect(spec.productAppendices).toBeUndefined();
    expect(spec.appendix?.imageUrl).toBe("/api/sales/designs/design-file-abc");
  });
});

const RECEIPT: ReceiptView = {
  id: "rcpt-1",
  code: "PN-2612-001",
  state: "receipt_done",
  isReturn: false,
  returnAgainst: null,
  returnReason: null,
  proofPhotoKey: null,
  proofPhotoUrl: null,
  note: null,
  createdAt: "2026-12-06T00:00:00.000Z",
  postedAt: "2026-12-07T00:00:00.000Z",
  lines: [{ purchaseOrderLineId: "line-1", quantity: 400 }],
};

describe("purchaseReceiptPdfSpec", () => {
  it("builds the PN sheet on A5 landscape from actual received quantities", async () => {
    const spec = purchaseReceiptPdfSpec(ORDER, RECEIPT);
    expect(spec.filename).toBe("PN-2612-001-phieu-nhap-kho.pdf");
    expect(spec.pageSetup).toBe("a5-landscape");
    expect(spec.typography).toMatchObject({
      baseSize: "9.5pt",
      titleSize: "13.5pt",
      tableSize: "9pt",
      footerSize: "8pt",
      hintSize: "8pt",
    });
    expect(spec.compactChrome).toBe(true);
    expect(spec.title).toBe("PHIẾU NHẬP KHO");
    expect(spec.showWatermark).toBe(true);
    expect(spec.showLetterhead).toBe(false);
    expect(spec.table.columns).toHaveLength(4);
    expect(spec.signatures?.items).toHaveLength(3);

    const typst = buildTypstDocument(spec, null);
    expect(typst).toContain("PHIẾU NHẬP KHO");
    expect(typst).toContain(escapeTypst("PN-2612-001"));
    expect(typst).toContain(escapeTypst("PO-2612-001"));
    expect(typst).toContain("Màng PET in 888 phấn thơm K620 12mic");
    expect(typst).toContain("400");

    const compiled = await compilePdfSheet(spec, loadTestOverrides());
    expect(
      Buffer.from(compiled.pdfBytes.subarray(0, 5)).toString("latin1"),
    ).toBe("%PDF-");
    const doc = await PDFDocument.load(compiled.pdfBytes);
    expect(doc.getPageCount()).toBe(1);
    const page = doc.getPage(0);
    expect(Math.round(page.getWidth())).toBe(595);
    expect(Math.round(page.getHeight())).toBe(420);
  }, 20_000);
});

describe("purchase PDFs use partner and product full names", () => {
  it("prints supplier, customer, and product full names on PO, silk slip, and receipt", () => {
    const fullOrder: PurchaseOrderView = {
      ...ORDER,
      customer: {
        id: "c-1",
        name: "Khách Ngắn",
        fullName: "CÔNG TY TNHH KHÁCH ĐẦY ĐỦ",
      },
      supplier: {
        ...ORDER.supplier,
        name: "NCC Ngắn",
        fullName: "CÔNG TY TNHH NHÀ CUNG CẤP ĐẦY ĐỦ",
      },
      lines: [
        {
          ...ORDER.lines[0]!,
          name: "Minh Râu Tím 3.2kg",
          fullName: "Túi Nước Giặt Minh Râu Tím 3.2kg",
        },
      ],
    };
    const poTypst = buildTypstDocument(purchaseOrderPdfSpec(fullOrder), null);
    expect(poTypst).toContain(
      escapeTypst("CÔNG TY TNHH NHÀ CUNG CẤP ĐẦY ĐỦ (ANHTUNG)"),
    );
    expect(poTypst).toContain(escapeTypst("Túi Nước Giặt Minh Râu Tím 3.2kg"));
    expect(poTypst).not.toContain(escapeTypst("NCC Ngắn"));

    const receipt: ReceiptView = {
      id: "rc-1",
      code: "PN-2612-001",
      state: "receipt_done",
      isReturn: false,
      returnAgainst: null,
      returnReason: null,
      proofPhotoKey: null,
      proofPhotoUrl: null,
      note: null,
      createdAt: "2026-12-07T00:00:00.000Z",
      postedAt: "2026-12-07T00:00:00.000Z",
      lines: [{ purchaseOrderLineId: "line-1", quantity: 1000 }],
    };
    const receiptTypst = buildTypstDocument(
      purchaseReceiptPdfSpec(fullOrder, receipt),
      null,
    );
    expect(receiptTypst).toContain(
      escapeTypst("CÔNG TY TNHH NHÀ CUNG CẤP ĐẦY ĐỦ"),
    );
    expect(receiptTypst).toContain(
      escapeTypst("Túi Nước Giặt Minh Râu Tím 3.2kg"),
    );

    const fullJob: PrintJobView = {
      ...PRINT_JOB,
      supplier: {
        ...PRINT_JOB.supplier,
        name: "Xưởng Ngắn",
        fullName: "CÔNG TY TNHH XƯỞNG IN ĐẦY ĐỦ",
      },
      lines: [
        {
          ...PRINT_JOB.lines[0]!,
          name: "Túi Ngắn",
          fullName: "Túi NGCS In Lụa Đầy Đủ",
          customer: {
            id: "c-1",
            name: "Khách Ngắn",
            fullName: "CÔNG TY TNHH KHÁCH ĐẦY ĐỦ",
          },
        },
      ],
    };
    const jobTypst = buildTypstDocument(printJobPdfSpec(fullJob), null);
    expect(jobTypst).toContain(escapeTypst("CÔNG TY TNHH XƯỞNG IN ĐẦY ĐỦ"));
    expect(jobTypst).toContain(escapeTypst("CÔNG TY TNHH KHÁCH ĐẦY ĐỦ"));
    expect(jobTypst).toContain(escapeTypst("Túi NGCS In Lụa Đầy Đủ"));
  });
});
