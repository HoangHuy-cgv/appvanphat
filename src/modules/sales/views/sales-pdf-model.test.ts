import { BANK } from "../../platform/public.ts";
import { readFileSync } from "node:fs";
import path from "node:path";

import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import {
  buildTypstDocument,
  capitalizeWords,
  compilePdfSheet,
  escapeTypst,
  fmtVND,
  pdfFilenameFor,
  type PdfSheetSpec,
  type TypstRuntimeOverrides,
} from "../../platform/public.ts";
import { lineGoodsFromMicros, settlementTotal } from "../model/order.ts";
import type { OrderView } from "../model/order.ts";
import type { QuotationView } from "../model/quotation.ts";
import {
  bookedTotals,
  deliveryNotePdfSpec,
  orderSheetPdfSpec,
  quotationPdfSpec,
  quotationPrintModel,
  quotationSpecLines,
  settledTotals,
} from "./sales-pdf-model.ts";
import type { DeliveryNoteView } from "../public.ts";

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

const QUOTE: QuotationView = {
  id: "q-1",
  code: "BG-2612-001",
  customer: {
    id: "c-1",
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
  cylinderUnitPrice: 2_000_000,
  plateFee: 0,
  toolAmount: 6_000_000,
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
      id: "ql-1",
      productId: null,
      productName: "Túi màng ghép kiểm thử",
      productFullName: null,
      quantityMicros: 2_000_000_000,
      quantity: 2000,
      moqMicros: 2_000_000_000,
      moq: 2000,
      unitPrice: 13_500,
      spec: {},
      convertedProductId: null,
    },
  ],
};

const ORDER: OrderView = {
  id: "o-1",
  code: "DH-2612-001",
  quotationId: "q-1",
  quotationCode: "BG-2612-001",
  customer: {
    id: "c-1",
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
  productGroup: "laminated_pouch",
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
  tool: { cylinderQuantity: 3, cylinderUnitPrice: 2_000_000, plateFee: 0 },
  lines: [
    {
      id: "l-1",
      productId: "p-1",
      productCode: "SP-00001",
      productName: "Túi màng ghép kiểm thử",
      productFullName: null,
      productGroup: "laminated_pouch",
      printType: "rotogravure",
      route: "in_house",
      quantity: 2000,
      quantityMicros: 2_000_000_000,
      unitPrice: 13_500,
      lineAmount: 28_350_000,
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
  goods: 27_000_000,
  toolAmount: 6_000_000,
  toolCharges: [],
  toolChargeAmount: 0,
  orderTotal: 35_640_000,
  settlementTotal: 37_098_000,
  amountToCollect: 37_098_000,
  orderPaid: 20_000_000,
  orderReceivable: 17_098_000,
  refundDue: 0,
  requiredDeposit: null,
  missingPrice: false,
  singleRoute: true,
  needsBrand: false,
  printed: true,
  full: false,
  completed: false,
};

const parseVnd = (text: string): number => Number(text.replace(/[^\d]/g, ""));

const NOTE: DeliveryNoteView = {
  id: "px-1",
  code: "PX-2612-001",
  salesOrderId: "order-1",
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

describe("pdfFilenameFor", () => {
  it("emits clean ASCII document-coded filenames for every sheet kind", () => {
    expect(pdfFilenameFor("quotation", "BG-2612-001")).toBe(
      "BG-2612-001-bao-gia.pdf",
    );
    expect(pdfFilenameFor("order", "DH-2612-001")).toBe(
      "DH-2612-001-don-dat-hang.pdf",
    );
    expect(pdfFilenameFor("contract", "DH-2612-001")).toBe(
      "DH-2612-001-hop-dong-mua-ban.pdf",
    );
    expect(pdfFilenameFor("production", "DH-2612-001")).toBe(
      "DH-2612-001-lenh-san-xuat.pdf",
    );
    expect(pdfFilenameFor("payment_request", "DH-2612-001")).toBe(
      "DH-2612-001-thong-bao-thanh-toan.pdf",
    );
    expect(pdfFilenameFor("delivery", "DH-2612-001")).toBe(
      "DH-2612-001-phieu-xuat-kho.pdf",
    );
    expect(pdfFilenameFor("purchase", "PO-2612-001")).toBe(
      "PO-2612-001-don-mua-hang.pdf",
    );
    expect(pdfFilenameFor("receipt", "PN-2612-001")).toBe(
      "PN-2612-001-phieu-nhap-kho.pdf",
    );
    expect(pdfFilenameFor("silk_job", "IN-2612-001")).toBe(
      "IN-2612-001-phieu-giao-hang-gia-cong.pdf",
    );
    for (const name of [
      pdfFilenameFor("quotation", "BG-2612-001"),
      pdfFilenameFor("order", "DH-2612-001"),
      pdfFilenameFor("contract", "DH-2612-001"),
    ]) {
      expect(name).toMatch(/^[\x00-\x7F]+$/);
    }
  });
});

describe("quotationPdfSpec and domain reconciliation", () => {
  it("prints the external full name on goods lines and Khuôn in on plate rows", () => {
    const built = quotationPrintModel({
      ...QUOTE,
      plateFee: 1_500_000,
      toolAmount: 7_500_000,
      lines: [
        {
          ...QUOTE.lines[0]!,
          productName: "Minh Râu Tím 3.2kg",
          productFullName: "Túi Nước Giặt Minh Râu Tím 3.2kg",
        },
      ],
    });
    expect(built.lines[0]?.name).toBe("Túi Nước Giặt Minh Râu Tím 3.2kg");
    expect(built.lines.some((line) => line.name === "Phí khuôn in")).toBe(true);
    expect(built.lines.some((line) => line.name === "Phí chế bản in")).toBe(
      false,
    );
  });

  it("falls back to the short name when the full name is empty", () => {
    const built = quotationPrintModel(QUOTE);
    expect(built.lines[0]?.name).toBe("Túi màng ghép kiểm thử");
  });
  it("keeps the server-anchored micros grand, cylinder row, and amount in words", () => {
    const built = quotationPrintModel(QUOTE);
    expect(built.readyMade).toBe(false);
    expect(built.payments[0]?.detail).toContain("100% tiền trục");
    expect(built.lines.some((l) => l.name === "Trục in ống đồng 3 màu")).toBe(
      true,
    );
    const rowSum = built.lines.reduce((sum, l) => sum + (l.amount ?? 0), 0);
    expect(rowSum).toBe(33_000_000);
    expect(built.goods + built.tool).toBe(rowSum);

    const spec = quotationPdfSpec(QUOTE);
    expect(spec.filename).toBe("BG-2612-001-bao-gia.pdf");
    expect(spec.pageSetup).toBe("a4-portrait");
    expect(spec.showWatermark).toBe(true);
    expect(spec.showLetterhead).toBe(true);
    expect(spec.table.tfootRows?.[2]?.value).toBe(fmtVND(built.grand));
    expect(spec.table.tfootRows?.[2]?.highlightGrand).toBe(true);
    expect(spec.wordsLine?.text).toContain(capitalizeWords(built.grand));
    expect(spec.italicNote).toBe(
      "Dùng bao nhiêu màu, tính bấy nhiêu cây trục.",
    );
    expect(spec.signatures?.layout).toBe("single-right");
    expect(spec.signatures?.items).toEqual([
      { role: "CÔNG TY BAO BÌ VẠN PHÁT", sub: "Giám Đốc" },
    ]);

    const rowAmounts = spec.table.rows.map((row) =>
      parseVnd(String(row[5] ?? "0")),
    );
    const subtotal = parseVnd(spec.table.tfootRows?.[0]?.value ?? "0");
    expect(rowAmounts.reduce((sum, amount) => sum + amount, 0)).toBe(subtotal);

    const typst = buildTypstDocument(spec, null);
    expect(typst).toContain("BẢNG BÁO GIÁ");
    expect(typst).toContain(escapeTypst("BG-2612-001"));
    expect(typst).toContain("35.640.000");
    expect(typst).toContain("Ba mươi lăm triệu sáu trăm bốn mươi nghìn đồng.");
    expect(typst).toContain("khắc trục in ống đồng");
    expect(typst).toContain("Trục in ống đồng 3 màu");
  });

  it("prints quotation item specs from the line spec via quotationSpecLines", () => {
    const specQuote: QuotationView = {
      ...QUOTE,
      lines: [
        {
          ...QUOTE.lines[0]!,
          spec: {
            lengthMm: "220",
            widthMm: "150",
            thicknessMic: "80",
            bottomGussetMm: "40",
            sideGussetMm: "",
            materialSpec: "PET / MPET / PE Sữa",
            pouchStyle: "stand_up_pouch",
            sealType: "none",
            closure: "open",
            spoutMm: "",
            features: [],
            handleType: "none",
            cutPitchMm: "",
            webWidthMm: "",
            finishedWidthMm: "",
          },
        },
      ],
    };
    const specs = quotationSpecLines(
      specQuote.lines[0]!.spec,
      specQuote.productGroup,
    );
    expect(specs.length).toBeGreaterThan(0);
    const model = quotationPrintModel(specQuote);
    expect(model.lines[0]?.specs.length).toBeGreaterThan(0);
    const typst = buildTypstDocument(quotationPdfSpec(specQuote), null);
    expect(typst).toContain("220 × 150");
    expect(typst).toContain(escapeTypst("Chất liệu: PET / MPET / PE Sữa"));
  });

  it("attaches design appendix only when designFileKey is present", () => {
    expect(quotationPdfSpec(QUOTE).appendix).toBeUndefined();
    const withDesign = quotationPdfSpec({
      ...QUOTE,
      designFileKey: "design-file-q1",
    });
    expect(withDesign.appendix?.imageUrl).toBe(
      "/api/sales/designs/design-file-q1",
    );
  });

  it("skips non-design-file keys and prints only real design files (X-574ce48ba6)", () => {
    const mediaKey =
      "api/inventory/photos/delivery-photo-12345678-1234-4234-8234-123456789abc.png";
    const realKey = "design-file-550e8400-e29b-41d4-a716-446655440000.png";
    expect(
      quotationPdfSpec({ ...QUOTE, designFileKey: mediaKey }).appendix,
    ).toBeUndefined();
    expect(
      quotationPdfSpec({
        ...QUOTE,
        designFileKey: "https://example.com/secret.png",
      }).appendix,
    ).toBeUndefined();
    expect(
      quotationPdfSpec({
        ...QUOTE,
        designFileKey: "design/../api/inventory/photos/x.png",
      }).appendix,
    ).toBeUndefined();
    expect(
      quotationPdfSpec({ ...QUOTE, designFileKey: realKey }).appendix?.imageUrl,
    ).toBe(`/api/sales/designs/${realKey}`);
    expect(
      quotationPdfSpec({ ...QUOTE, designFileKey: "design/mau.png" }).appendix
        ?.imageUrl,
    ).toBe("/design/mau.png");

    const mixed = orderSheetPdfSpec("order", {
      ...ORDER,
      designFileKey: mediaKey,
      lines: [
        { ...ORDER.lines[0]!, designFileKey: mediaKey },
        { ...ORDER.lines[0]!, id: "l-2", designFileKey: realKey },
        {
          ...ORDER.lines[0]!,
          id: "l-3",
          designFileKey: "design/../api/inventory/photos/x.png",
        },
      ],
    });
    expect(mixed.productAppendices).toHaveLength(1);
    expect(mixed.productAppendices?.[0]?.imageUrl).toBe(
      `/api/sales/designs/${realKey}`,
    );
    expect(mixed.appendix).toBeUndefined();

    const headerOnly = orderSheetPdfSpec("order", {
      ...ORDER,
      designFileKey: mediaKey,
    });
    expect(headerOnly.appendix).toBeUndefined();
    expect(headerOnly.productAppendices).toBeUndefined();
  });
});

describe("orderSheetPdfSpec and domain reconciliation", () => {
  it("emits one product appendix page per order line image, replacing the header design appendix", () => {
    const withLineImages = orderSheetPdfSpec("order", {
      ...ORDER,
      designFileKey: "design-file-order",
      lines: [
        { ...ORDER.lines[0]!, designFileKey: "design/mau.png" },
        {
          ...ORDER.lines[0]!,
          id: "l-2",
          productName: "Túi đứng có vòi kiểm thử",
          designFileKey: "design/offset.png",
        },
      ],
    });
    expect(withLineImages.productAppendices).toHaveLength(2);
    expect(withLineImages.productAppendices?.[0]?.imageUrl).toBe(
      "/design/mau.png",
    );
    expect(withLineImages.productAppendices?.[0]?.name).toContain(
      "Túi màng ghép kiểm thử",
    );
    expect(withLineImages.productAppendices?.[1]?.imageUrl).toBe(
      "/design/offset.png",
    );
    expect(withLineImages.appendix).toBeUndefined();

    const typst = buildTypstDocument(
      withLineImages,
      null,
      new Map([
        ["/design/mau.png", { virtualPath: "/appendix-2.png", pageCount: 1 }],
        [
          "/design/offset.png",
          { virtualPath: "/appendix-3.png", pageCount: 1 },
        ],
      ]),
    );
    expect(typst.match(/#pagebreak\(\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(typst).toContain("PHỤ LỤC: HÌNH ẢNH SẢN PHẨM");
    expect(typst).toContain("Túi đứng có vòi kiểm thử");
    expect(typst).toContain("Sản phẩm 1\\/2");
    expect(typst).toContain("Sản phẩm 2\\/2");
  });

  it("keeps the single header design appendix when order lines have no images", () => {
    const spec = orderSheetPdfSpec("order", {
      ...ORDER,
      designFileKey: "design-file-o1",
    });
    expect(spec.productAppendices).toBeUndefined();
    expect(spec.appendix?.imageUrl).toBe("/api/sales/designs/design-file-o1");
    const typst = buildTypstDocument(spec, null);
    expect(typst).not.toContain("PHỤ LỤC: HÌNH ẢNH SẢN PHẨM");
  });

  it("anchors booked sheets (order, contract, production) to orderTotal with rows summing to subtotal", () => {
    for (const doc of ["order", "contract", "production"] as const) {
      const booked = bookedTotals(ORDER);
      expect(booked.grand).toBe(ORDER.orderTotal);
      const spec = orderSheetPdfSpec(doc, ORDER);
      expect(spec.table.tfootRows?.at(-1)?.value).toBe(
        fmtVND(ORDER.orderTotal),
      );
      const rowAmounts = spec.table.rows.map((row) =>
        parseVnd(String(row[row.length - 1] ?? "0")),
      );
      const subtotal = parseVnd(spec.table.tfootRows?.[0]?.value ?? "0");
      expect(rowAmounts.reduce((sum, amount) => sum + amount, 0)).toBe(
        subtotal,
      );
      expect(spec.wordsLine?.text).toContain(capitalizeWords(ORDER.orderTotal));
    }
  });

  it("keeps decimal kg quantities on the domain micros amount (no 1-đồng drift)", () => {
    const microOrder: OrderView = {
      ...ORDER,
      lines: [
        {
          ...ORDER.lines[0]!,
          quantity: 100.067,
          quantityMicros: 100_067_000,
          unitPrice: 18_500,
          lineAmount: 1_851_240,
          ledger: { ...ORDER.lines[0]!.ledger, settled: 100.067 },
        },
      ],
      goods: 1_851_240,
      orderTotal: 8_479_339,
      settlementTotal: 8_479_339,
      amountToCollect: 8_479_339,
      orderReceivable: 8_479_339,
    };
    expect(lineGoodsFromMicros(100_067_000, 18_500)).toBe(1_851_240);
    const typst = buildTypstDocument(
      orderSheetPdfSpec("order", microOrder),
      null,
    );
    expect(typst).toContain("1.851.240");
    expect(typst).toContain("8.479.339");
  });

  it("prints customer tax code, phone, shipping address, and HĐ- prefix on order and contract", () => {
    const orderTypst = buildTypstDocument(
      orderSheetPdfSpec("order", ORDER),
      null,
    );
    expect(orderTypst).toContain("ĐƠN ĐẶT HÀNG");
    expect(orderTypst).toContain("0312345678");
    expect(orderTypst).toContain("0901234567");
    expect(orderTypst).toContain("123 Xa Lộ Hà Nội");
    expect(orderTypst).toContain("33.000.000");
    expect(orderTypst).toContain("2.640.000");
    expect(orderTypst).toContain("35.640.000");

    const contractSpec = orderSheetPdfSpec("contract", {
      ...ORDER,
      designFileKey: "design-file-o1",
    });
    expect(contractSpec.filename).toBe("DH-2612-001-hop-dong-mua-ban.pdf");
    expect(
      contractSpec.appendix?.captionSpans.map((s) => s.text).join(""),
    ).toContain("HĐ-DH-2612-001");
    const contractTypst = buildTypstDocument(contractSpec, null);
    expect(contractTypst).toContain("HỢP ĐỒNG MUA BÁN");
    expect(contractTypst).toContain(escapeTypst("HĐ-DH-2612-001"));
    expect(contractTypst).toContain("BÊN B (BÊN MUA)");
    expect(contractTypst).toContain("Bản quyền & Hiệu lực");
    expect(contractTypst).toContain("0312345678");
    expect(contractTypst).toContain("0901234567");
    expect(contractTypst).toContain("123 Xa Lộ Hà Nội");
    expect(contractTypst).toContain("TỔNG GIÁ TRỊ HỢP ĐỒNG:");
  });

  it("stacks contract parties full-width with bank account only in the payment terms", () => {
    const contractSpec = orderSheetPdfSpec("contract", ORDER);
    expect(contractSpec.typography).toMatchObject({
      baseSize: "11pt",
      titleSize: "16pt",
      metaSize: "11pt",
      leading: "4.5pt",
      spacing: "7pt",
      tableSize: "10pt",
      tableCellInset: "(x: 6pt, y: 4pt)",
      footerSize: "8.5pt",
      hintSize: "8.5pt",
      listSpacing: "7pt",
      pageMargin: "(top: 12mm, right: 15mm, bottom: 12mm, left: 25mm)",
    });
    expect(contractSpec.compactChrome).toBe(true);
    expect(contractSpec.justifySections).toBe(true);
    expect(contractSpec.signatures?.gapMm).toBe(28);
    expect(contractSpec.signatures?.items.map((item) => item.role)).toEqual([
      "ĐẠI DIỆN BÊN A",
      "ĐẠI DIỆN BÊN B",
    ]);
    const info = contractSpec.infoBlocks?.[0];
    expect(info?.kind).toBe("parties-stacked");
    if (info?.kind === "parties-stacked") {
      expect(info.leftTitle).toContain("BÊN A");
      expect(info.rightTitle).toContain("BÊN B");
      expect(info.leftLines).toHaveLength(4);
      expect(info.rightLines).toHaveLength(4);
      expect(
        info.leftLines.some((line) => line.label.includes("Tài khoản")),
      ).toBe(false);
      expect(
        info.rightLines.some((line) => line.label.includes("Tài khoản")),
      ).toBe(false);
    }
    const contractTypst = buildTypstDocument(contractSpec, null);
    expect(contractTypst).toContain("BÊN A (BÊN BÁN)");
    expect(contractTypst).toContain("BÊN B (BÊN MUA)");
    expect(contractTypst.split(BANK.account).length - 1).toBe(1);
    expect(contractTypst).toContain("justify: true");
    expect(contractTypst).toContain("Tiến độ thanh toán");
    expect(contractTypst).toContain("Tài khoản nhận thanh toán");
  });

  it("rolls Hướng A typography and unslop labels out to quotation, order, and payment_request", () => {
    const specs = [
      quotationPdfSpec(QUOTE),
      orderSheetPdfSpec("order", ORDER),
      orderSheetPdfSpec("payment_request", ORDER),
    ];
    for (const spec of specs) {
      expect(spec.pageSetup).toBe("a4-portrait");
      expect(spec.typography).toMatchObject({
        baseSize: "11pt",
        titleSize: "16pt",
        metaSize: "11pt",
        leading: "4.5pt",
        spacing: "7pt",
        tableSize: "10pt",
        tableCellInset: "(x: 6pt, y: 4pt)",
        footerSize: "8.5pt",
        hintSize: "8.5pt",
        listSpacing: "7pt",
        pageMargin: "(top: 12mm, right: 15mm, bottom: 12mm, left: 25mm)",
      });
      expect(spec.compactChrome).toBe(true);
      expect(spec.justifySections).toBe(true);
      expect(spec.signatures?.gapMm).toBe(28);
      const typst = buildTypstDocument(spec, null);
      expect(typst).toContain("Thuế GTGT (8%):");
      expect(typst).not.toContain("Tài khoản thụ hưởng");
      expect(typst).not.toContain("Tên người thụ hưởng");
      expect(typst).not.toContain("Thuế VAT");
      expect(typst).not.toContain("(VAT 8%)");
    }

    const orderSpec = orderSheetPdfSpec("order", ORDER);
    expect(orderSpec.signatures?.items.map((item) => item.role)).toEqual([
      "ĐẠI DIỆN VẠN PHÁT",
      "ĐẠI DIỆN KHÁCH HÀNG",
    ]);
    const orderTypst = buildTypstDocument(orderSpec, null);
    expect(orderTypst).toContain("Tài khoản nhận thanh toán");
    expect(orderTypst).toContain("Chủ tài khoản:");
    expect(orderTypst).toContain("±20%");
    expect(orderTypst).toContain("trừ Thứ 7, Chủ nhật, ngày lễ");
    expect(orderTypst).toContain("theo Thông báo thanh toán");
    expect(orderTypst).not.toContain("túi có vòi");
    expect(orderTypst).not.toContain("STK:");

    const paymentSpec = orderSheetPdfSpec("payment_request", ORDER);
    expect(paymentSpec.signatures?.items.map((item) => item.role)).toEqual([
      "KẾ TOÁN THANH TOÁN",
      "ĐẠI DIỆN KHÁCH HÀNG",
    ]);
    const paymentTypst = buildTypstDocument(paymentSpec, null);
    expect(paymentTypst).toContain("Tài khoản nhận thanh toán");
    expect(paymentTypst).toContain("Chủ tài khoản:");
    expect(paymentTypst).not.toContain("STK:");

    const quoteTypst = buildTypstDocument(quotationPdfSpec(QUOTE), null);
    expect(quoteTypst).toContain("Tài khoản nhận thanh toán");
    expect(quoteTypst).toContain("±20%");
    expect(quoteTypst).toContain("trừ Thứ 7, Chủ nhật, ngày lễ");
    expect(quoteTypst).toContain("theo Thông báo thanh toán");
  });

  it("appends one page per pictured line on the contract, header artwork otherwise", () => {
    const withLines = orderSheetPdfSpec("contract", {
      ...ORDER,
      lines: [{ ...ORDER.lines[0]!, designFileKey: "design-file-l1" }],
    });
    expect(withLines.appendix).toBeUndefined();
    expect(withLines.productAppendices).toHaveLength(1);
    expect(withLines.productAppendices?.[0]?.name).toBe(
      "Túi màng ghép kiểm thử",
    );

    const headerOnly = orderSheetPdfSpec("contract", {
      ...ORDER,
      designFileKey: "design-file-o1",
    });
    expect(headerOnly.productAppendices).toBeUndefined();
    expect(
      headerOnly.appendix?.captionSpans.map((s) => s.text).join(""),
    ).toContain("HĐ-DH-2612-001");
  });

  it("anchors the payment request sheet to settlementTotal", () => {
    const expected = settlementTotal(
      ORDER.lines.map((l) => ({
        quantity: l.ledger.settled,
        unitPrice: l.unitPrice ?? 0,
      })),
      ORDER.toolAmount + ORDER.toolChargeAmount,
    );
    expect(expected).toBe(ORDER.settlementTotal);

    const settled = settledTotals(ORDER);
    expect(settled.grand).toBe(ORDER.settlementTotal);
    const paymentSpec = orderSheetPdfSpec("payment_request", ORDER);
    expect(paymentSpec.appendix).toBeUndefined();
    const paymentRowAmounts = paymentSpec.table.rows.map((row) =>
      parseVnd(String(row[row.length - 1] ?? "0")),
    );
    expect(paymentRowAmounts.reduce((sum, amount) => sum + amount, 0)).toBe(
      parseVnd(paymentSpec.table.tfootRows?.[0]?.value ?? "0"),
    );
    expect(paymentSpec.table.columns.map((column) => column.header)).toEqual([
      "STT",
      "Nội Dung & Quy Cách Sản Xuất",
      "Số lượng",
      "Đơn giá (VNĐ)",
      "Thành tiền (VNĐ)",
    ]);
    expect(paymentSpec.table.rows[0]?.slice(0, 3)).toEqual([
      "1",
      { title: "Túi màng ghép kiểm thử" },
      "2.100 túi",
    ]);
    expect(paymentSpec.table.rows[1]?.slice(2, 3)).toEqual(["3 trục"]);
    expect(paymentSpec.table.rows[0]?.slice(2)).toEqual([
      "2.100 túi",
      "13.500",
      "28.350.000",
    ]);
    expect(paymentSpec.table.tfootRows?.[0]).toMatchObject({
      label: "Giá trị hàng thực tế:",
      value: "34.350.000",
    });
    expect(paymentSpec.table.tfootRows?.[1]).toMatchObject({
      label: "Thuế GTGT (8%):",
      value: "2.748.000",
    });
    expect(paymentSpec.table.tfootRows?.map((row) => row.label)).toEqual([
      "Giá trị hàng thực tế:",
      "Thuế GTGT (8%):",
      "Tổng cộng sau thuế:",
      "Đã thanh toán / đặt cọc:",
      "SỐ TIỀN CẦN THANH TOÁN:",
    ]);
    expect(
      paymentSpec.table.tfootRows
        ?.slice(0, 4)
        .every((row) => row.plain === true),
    ).toBe(true);
    expect(paymentSpec.table.tfootRows?.at(-1)).toMatchObject({
      value: fmtVND(ORDER.orderReceivable),
      highlightGrand: true,
    });
    expect(paymentSpec.wordsLine).toMatchObject({
      label: "Bằng chữ:",
      boxed: true,
    });
    expect(paymentSpec.wordsLine?.text).toContain(
      capitalizeWords(ORDER.orderReceivable),
    );
    expect(paymentSpec.debtSummary).toBeUndefined();

    const paymentTypst = buildTypstDocument(paymentSpec, null);
    expect(paymentTypst).toContain("THÔNG BÁO THANH TOÁN");
    expect(paymentTypst).toContain("Trục in ống đồng 3 màu");
    expect(paymentTypst).toContain("2.100 túi");
    expect(paymentTypst).toContain("3 trục");
    expect(paymentTypst).toContain("Đơn giá (VNĐ)");
    expect(paymentTypst).toContain("37.098.000");
    expect(paymentTypst).toContain("20.000.000");
    expect(paymentTypst).toContain("17.098.000");
    expect(paymentTypst).toContain("SỐ TIỀN CẦN THANH TOÁN:");
    expect(paymentTypst).toContain(
      "Mười bảy triệu không trăm chín mươi tám nghìn đồng.",
    );
    expect(paymentTypst).toContain("Thông tin chuyển khoản:");
    expect(paymentTypst).not.toContain("Đã thu:");
    expect(paymentTypst).not.toContain("Còn phải thu:");
  });

  it("renders production sheet with workshop steps and conditional note, no appendix", () => {
    const spec = orderSheetPdfSpec("production", {
      ...ORDER,
      designFileKey: "design-file-o1",
    });
    expect(spec.appendix).toBeUndefined();
    expect(spec.workshopSteps?.steps).toEqual([
      "Ghép",
      "Chia cuộn",
      "Cắt",
      "Phụ kiện",
    ]);
    const typst = buildTypstDocument(spec, null);
    expect(typst).toContain("LỆNH SẢN XUẤT");
    expect(typst).toContain("Chia cuộn");
    expect(typst).toContain("Ghi chú sản xuất:");
    expect(typst).toContain("Giao đúng tiến độ");
  });

  it("renders the PX delivery slip on A5 landscape from actual note lines, no money, 4 signers", () => {
    const spec = deliveryNotePdfSpec(NOTE);
    expect(spec.filename).toBe("PX-2612-001-phieu-xuat-kho.pdf");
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
    expect(spec.table.columns).toHaveLength(4);
    expect(spec.table.tfootRows).toBeUndefined();
    expect(spec.wordsLine).toBeUndefined();
    expect(spec.appendix).toBeUndefined();
    expect(spec.signatures?.items).toHaveLength(4);
    expect(spec.table.rows).toHaveLength(1);
    expect(spec.table.rows[0]).not.toContain("Đủ chuẩn");
    const typst = buildTypstDocument(spec, null);
    expect(typst).toContain("PHIẾU XUẤT KHO");
    expect(typst).not.toContain("Đủ chuẩn");
    expect(typst).toContain(escapeTypst("PX-2612-001"));
    expect(typst).toContain("THỦ KHO XUẤT");
    expect(typst).toContain("KHÁCH HÀNG NHẬN");
    expect(typst).not.toContain("Trục in ống đồng");
  });
});

describe("Typst compilation for all 7 sales sheets", () => {
  it("compiles the PX delivery slip on exactly one A5 landscape page", async () => {
    const compiled = await compilePdfSheet(
      deliveryNotePdfSpec(NOTE),
      loadTestOverrides(),
    );
    expect(
      Buffer.from(compiled.pdfBytes.subarray(0, 5)).toString("latin1"),
    ).toBe("%PDF-");
    const doc = await PDFDocument.load(compiled.pdfBytes);
    expect(doc.getPageCount()).toBe(1);
    const page = doc.getPage(0);
    expect(Math.round(page.getWidth())).toBe(595);
    expect(Math.round(page.getHeight())).toBe(420);
  }, 30_000);

  it("compiles the polished order sheet with two product image appendix pages", async () => {
    const overrides = loadTestOverrides();
    const pngA = new Uint8Array(
      readFileSync(path.join(rootDir, "public/design/mau.png")),
    );
    const pngB = new Uint8Array(
      readFileSync(path.join(rootDir, "public/design/offset.png")),
    );
    const spec = orderSheetPdfSpec("order", {
      ...ORDER,
      lines: [
        { ...ORDER.lines[0]!, designFileKey: "design/mau.png" },
        {
          ...ORDER.lines[0]!,
          id: "l-2",
          productName: "Túi đứng có vòi kiểm thử",
          designFileKey: "design/offset.png",
        },
      ],
    });
    expect(spec.productAppendices).toHaveLength(2);
    const compiled = await compilePdfSheet(spec, {
      ...overrides,
      extraAppendixBytes: [pngA, pngB],
      extraAppendixExts: ["png", "png"],
    });
    expect(
      Buffer.from(compiled.pdfBytes.subarray(0, 5)).toString("latin1"),
    ).toBe("%PDF-");
    const doc = await PDFDocument.load(compiled.pdfBytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(3);
    expect(compiled.svgPages.length).toBe(doc.getPageCount());
    expect(compiled.svgPages[0]).toContain("ĐƠN ĐẶT HÀNG");
  }, 30_000);

  it("compiles quotation and all 6 sales order sheets into valid PDFs with expected MediaBoxes", async () => {
    const overrides = loadTestOverrides();
    const cases: Array<{
      label: string;
      spec: PdfSheetSpec;
      expectedPortrait: boolean;
    }> = [
      {
        label: "quotation",
        spec: quotationPdfSpec(QUOTE),
        expectedPortrait: true,
      },
      {
        label: "order",
        spec: orderSheetPdfSpec("order", ORDER),
        expectedPortrait: true,
      },
      {
        label: "contract",
        spec: orderSheetPdfSpec("contract", ORDER),
        expectedPortrait: true,
      },
      {
        label: "production",
        spec: orderSheetPdfSpec("production", ORDER),
        expectedPortrait: true,
      },
      {
        label: "payment_request",
        spec: orderSheetPdfSpec("payment_request", ORDER),
        expectedPortrait: true,
      },
      {
        label: "delivery_note",
        spec: deliveryNotePdfSpec(NOTE),
        expectedPortrait: false,
      },
    ];

    for (const entry of cases) {
      const compiled = await compilePdfSheet(entry.spec, overrides);
      expect(
        Buffer.from(compiled.pdfBytes.subarray(0, 5)).toString("latin1"),
      ).toBe("%PDF-");
      const doc = await PDFDocument.load(compiled.pdfBytes);
      expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
      expect(compiled.svgPages.length).toBe(doc.getPageCount());
      const page = doc.getPage(0);
      if (entry.expectedPortrait) {
        expect(Math.round(page.getWidth())).toBe(595);
        expect(Math.round(page.getHeight())).toBe(842);
      } else {
        expect(Math.round(page.getWidth())).toBe(595);
        expect(Math.round(page.getHeight())).toBe(420);
      }
    }
  }, 30_000);
});

describe("external PDFs use partner and product full names", () => {
  const fullCustomer = {
    ...ORDER.customer,
    name: "Khách Ngắn",
    fullName: "CÔNG TY TNHH KHÁCH HÀNG ĐẦY ĐỦ",
  };

  it("prints the partner full name on quotation, order, contract, and payment notice", () => {
    const fullQuote: QuotationView = {
      ...QUOTE,
      customer: {
        ...QUOTE.customer,
        name: "Khách Ngắn",
        fullName: fullCustomer.fullName,
      },
    };
    const quoteTypst = buildTypstDocument(quotationPdfSpec(fullQuote), null);
    expect(quoteTypst).toContain(escapeTypst("CÔNG TY TNHH KHÁCH HÀNG ĐẦY ĐỦ"));
    expect(quoteTypst).not.toContain(escapeTypst("Khách Ngắn"));

    const fullOrder: OrderView = {
      ...ORDER,
      customer: fullCustomer,
      lines: [
        {
          ...ORDER.lines[0]!,
          productName: "Minh Râu Tím 3.2kg",
          productFullName: "Túi Nước Giặt Minh Râu Tím 3.2kg",
        },
      ],
    };
    for (const doc of ["order", "contract", "payment_request"] as const) {
      const spec = orderSheetPdfSpec(doc, fullOrder);
      const typst = buildTypstDocument(spec, null);
      expect(typst).toContain(escapeTypst("CÔNG TY TNHH KHÁCH HÀNG ĐẦY ĐỦ"));
      expect(typst).toContain(escapeTypst("Túi Nước Giặt Minh Râu Tím 3.2kg"));
      expect(typst).not.toContain(escapeTypst("Khách Ngắn"));
    }
  });

  it("prints the partner full name and product full name on the delivery note", () => {
    const note: DeliveryNoteView = {
      ...NOTE,
      customerName: "Khách Ngắn",
      customerFullName: "CÔNG TY TNHH KHÁCH HÀNG ĐẦY ĐỦ",
      lines: [
        {
          ...NOTE.lines[0]!,
          productName: "Minh Râu Tím 3.2kg",
          productFullName: "Túi Nước Giặt Minh Râu Tím 3.2kg",
        },
      ],
    };
    const spec = deliveryNotePdfSpec(note);
    expect(spec.infoBlocks?.[0]).toMatchObject({
      kind: "kv",
      rows: [
        {
          label: "Khách hàng:",
          value: "CÔNG TY TNHH KHÁCH HÀNG ĐẦY ĐỦ",
        },
        expect.anything(),
      ],
    });
    const typst = buildTypstDocument(spec, null);
    expect(typst).toContain(escapeTypst("CÔNG TY TNHH KHÁCH HÀNG ĐẦY ĐỦ"));
    expect(typst).toContain(escapeTypst("Túi Nước Giặt Minh Râu Tím 3.2kg"));
    expect(typst).not.toContain(escapeTypst("Khách Ngắn"));
  });
});
