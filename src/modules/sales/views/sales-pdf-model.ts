import {
  BANK,
  capitalizeWords,
  COMPANY,
  CONTRACT_TERMS,
  CONTRACT_TERMS_READY_MADE,
  customPayments,
  fmtVND,
  formatDocumentDate,
  HUONG_A_A4_TYPOGRAPHY,
  HUONG_A_A5_TYPOGRAPHY,
  NOTES_CUSTOM,
  NOTES_READY_MADE,
  pdfFilenameFor,
  readyMadePayments,
  VAT_RATE_PERCENT,
  type PaymentLine,
  type PdfCellContent,
  type PdfSectionItem,
  type PdfSheetSpec,
} from "../../platform/public.ts";
import type { OrderView, ProductGroup } from "../model/order.ts";
import { externalProductName } from "../model/order.ts";
import type { DeliveryNoteView } from "../public.ts";
import { lineGoodsFromMicros } from "../model/order.ts";
import { labelFor } from "../../../labels/index.ts";
import type { QuotationView } from "../model/quotation.ts";
import { GROUP_UNIT } from "./labels.ts";
import { designFileUrl, isStoredDesignFile } from "./MediaThumb.tsx";
import { quotationSpecLines } from "./quotation-frame.ts";

export { quotationSpecLines };

export type SalesPrintDoc =
  | "quotation"
  | "order"
  | "contract"
  | "production"
  | "payment_request"
  | "delivery"
  | "settlement";

/** Printable goods or tooling row shared by quotation and sales order sheets. */
export type GoodsLine = {
  name: string;
  specs: string[];
  unit: string;
  qty: number;
  price: number;
  amount?: number;
};

const isReadyMadeGroup = (group: ProductGroup | null): boolean =>
  group === "tui_ngcs" || group === "single_film_pouch";

const unitFor = (group: ProductGroup): string => GROUP_UNIT[group];

/** Compute pure quotation print line items, server-aligned totals, payment schedule, and notes. */
export const quotationPrintModel = (
  quote: QuotationView,
): {
  lines: GoodsLine[];
  goods: number;
  tool: number;
  grand: number;
  payments: PaymentLine[];
  notes: readonly string[];
  readyMade: boolean;
} => {
  const readyMade = isReadyMadeGroup(quote.productGroup);
  const goodsLines: GoodsLine[] = quote.lines.map((l) => ({
    name: externalProductName(l),
    specs: quotationSpecLines(l.spec, quote.productGroup),
    unit: unitFor(quote.productGroup),
    qty: l.quantity,
    price: l.unitPrice ?? 0,
    amount:
      l.unitPrice === null
        ? 0
        : lineGoodsFromMicros(l.quantityMicros, l.unitPrice),
  }));
  const toolLines: GoodsLine[] = [];
  if (quote.cylinderQuantity > 0 && quote.cylinderUnitPrice > 0) {
    toolLines.push({
      name: `Trục in ống đồng ${quote.cylinderQuantity} màu`,
      specs: [],
      unit: "trục",
      qty: quote.cylinderQuantity,
      price: quote.cylinderUnitPrice,
      amount: quote.cylinderQuantity * quote.cylinderUnitPrice,
    });
  }
  if (quote.plateFee > 0) {
    toolLines.push({
      name: "Phí khuôn in",
      specs: [],
      unit: "lần",
      qty: 1,
      price: quote.plateFee,
      amount: quote.plateFee,
    });
  }
  const lines = [...goodsLines, ...toolLines];
  const goods = goodsLines.reduce((sum, l) => sum + (l.amount ?? 0), 0);
  const tool = quote.toolAmount;
  const grand = Math.round((goods + tool) * (1 + VAT_RATE_PERCENT / 100));
  const shaft = quote.printType === "rotogravure" ? tool : 0;
  return {
    lines,
    goods,
    tool,
    grand,
    payments: readyMade
      ? readyMadePayments(goods, VAT_RATE_PERCENT)
      : customPayments(goods, shaft, VAT_RATE_PERCENT),
    notes: readyMade ? NOTES_READY_MADE : NOTES_CUSTOM,
    readyMade,
  };
};

/** Build cylinder, plate, and approved extra tool rows for an order. */
export const toolRowsFor = (
  order: Pick<OrderView, "tool" | "toolChargeAmount">,
): GoodsLine[] => {
  const rows: GoodsLine[] = [];
  if (order.tool.cylinderQuantity > 0 && order.tool.cylinderUnitPrice > 0) {
    rows.push({
      name: `Trục in ống đồng ${order.tool.cylinderQuantity} màu`,
      specs: [],
      unit: "trục",
      qty: order.tool.cylinderQuantity,
      price: order.tool.cylinderUnitPrice,
      amount: order.tool.cylinderQuantity * order.tool.cylinderUnitPrice,
    });
  }
  if (order.tool.plateFee > 0) {
    rows.push({
      name: "Phí khuôn in",
      specs: [],
      unit: "lần",
      qty: 1,
      price: order.tool.plateFee,
      amount: order.tool.plateFee,
    });
  }
  if (order.toolChargeAmount > 0) {
    rows.push({
      name: "Trục in phát sinh (đã duyệt)",
      specs: [],
      unit: "khoản",
      qty: 1,
      price: order.toolChargeAmount,
      amount: order.toolChargeAmount,
    });
  }
  return rows;
};

const bookedGoodsLines = (order: OrderView): GoodsLine[] =>
  order.lines.map((l) => ({
    name: externalProductName(l),
    specs: [],
    unit: unitFor(l.productGroup),
    qty: l.quantity,
    price: l.unitPrice ?? 0,
    amount:
      l.unitPrice === null
        ? 0
        : lineGoodsFromMicros(l.quantityMicros, l.unitPrice),
  }));

/** Compute booked lines and totals anchored to the server orderTotal. */
export const bookedTotals = (
  order: OrderView,
): { subtotal: number; vat: number; grand: number; lines: GoodsLine[] } => {
  const lines = [...bookedGoodsLines(order), ...toolRowsFor(order)];
  const subtotal = lines.reduce((sum, l) => sum + (l.amount ?? 0), 0);
  return {
    subtotal,
    vat: order.orderTotal - subtotal,
    grand: order.orderTotal,
    lines,
  };
};

const settledLines = (order: OrderView): GoodsLine[] =>
  order.lines.map((l) => {
    const qty = l.ledger.settled > 0 ? l.ledger.settled : l.quantity;
    return {
      name: externalProductName(l),
      specs: [],
      unit: unitFor(l.productGroup),
      qty,
      price: l.unitPrice ?? 0,
      amount: l.lineAmount,
    };
  });

/** Compute settled lines and totals anchored to the server settlementTotal. */
export const settledTotals = (
  order: OrderView,
): { subtotal: number; vat: number; grand: number; lines: GoodsLine[] } => {
  const lines = [...settledLines(order), ...toolRowsFor(order)];
  const subtotal = lines.reduce((sum, l) => sum + (l.amount ?? 0), 0);
  return {
    subtotal,
    vat: order.settlementTotal - subtotal,
    grand: order.settlementTotal,
    lines,
  };
};

const GOODS_COLUMNS: PdfSheetSpec["table"]["columns"] = [
  { header: "STT", widthPct: 5, align: "center" },
  { header: "Nội Dung & Quy Cách Sản Xuất", widthPct: 42, align: "left" },
  { header: "ĐVT", widthPct: 8, align: "center" },
  { header: "Số Lượng\n(Dự Kiến)", widthPct: 14, align: "right" },
  { header: "Giá\nChưa VAT", widthPct: 14, align: "right" },
  { header: "Thành Tiền\nChưa VAT", widthPct: 17, align: "right" },
];

const CONTRACT_COLUMNS: PdfSheetSpec["table"]["columns"] = [
  { header: "STT", widthPct: 4, align: "center" },
  { header: "Tên hàng & Quy cách kỹ thuật", widthPct: 46, align: "left" },
  { header: "ĐVT", widthPct: 8, align: "center" },
  { header: "Số lượng", widthPct: 12, align: "right" },
  { header: "Đơn giá (VNĐ)", widthPct: 14, align: "right" },
  { header: "Thành tiền (VNĐ)", widthPct: 16, align: "right" },
];

const PAYMENT_REQUEST_COLUMNS: PdfSheetSpec["table"]["columns"] = [
  { header: "STT", widthPct: 5, align: "center" },
  { header: "Nội Dung & Quy Cách Sản Xuất", widthPct: 45, align: "left" },
  { header: "Số lượng", widthPct: 16, align: "right" },
  { header: "Đơn giá (VNĐ)", widthPct: 16, align: "right" },
  { header: "Thành tiền (VNĐ)", widthPct: 18, align: "right" },
];

function paymentRequestRows(lines: GoodsLine[]): PdfCellContent[][] {
  return lines.map((line, index) => [
    String(index + 1),
    line.specs.length > 0
      ? { title: line.name, lines: line.specs }
      : { title: line.name },
    `${fmtVND(line.qty)} ${line.unit}`,
    fmtVND(line.price),
    fmtVND(line.amount ?? Math.round(line.qty * line.price)),
  ]);
}

const WORKSHOP_STEPS = ["Ghép", "Chia cuộn", "Cắt", "Phụ kiện"] as const;

function lineTableRows(lines: GoodsLine[]): PdfCellContent[][] {
  return lines.map((line, index) => [
    String(index + 1),
    line.specs.length > 0
      ? { title: line.name, lines: line.specs }
      : { title: line.name },
    line.unit,
    fmtVND(line.qty),
    fmtVND(line.price),
    fmtVND(line.amount ?? Math.round(line.qty * line.price)),
  ]);
}

function goodsTfootRows(
  subtotal: number,
  vat: number,
  grand: number,
): NonNullable<PdfSheetSpec["table"]["tfootRows"]> {
  return [
    { label: "Tổng Tiền Hàng Chưa VAT:", value: fmtVND(subtotal) },
    { label: `Thuế GTGT (${VAT_RATE_PERCENT}%):`, value: fmtVND(vat) },
    {
      label: "Tổng Cộng Thanh Toán:",
      value: fmtVND(grand),
      highlightGrand: true,
    },
  ];
}

function contractTfootRows(
  subtotal: number,
  vat: number,
  grand: number,
  grandLabel: string,
  vatLabel?: string | undefined,
): NonNullable<PdfSheetSpec["table"]["tfootRows"]> {
  return [
    { label: "Tổng Tiền Hàng Chưa VAT:", value: fmtVND(subtotal) },
    {
      label: vatLabel ?? `Thuế GTGT (${VAT_RATE_PERCENT}%):`,
      value: fmtVND(vat),
    },
    { label: grandLabel, value: fmtVND(grand) },
  ];
}

function printableDesignFileKey(designFileKey: string | null): string | null {
  if (designFileKey === null) return null;
  const key = designFileKey.trim();
  if (key === "") return null;
  if (
    key.includes("..") ||
    key.includes("\\") ||
    key.includes("%") ||
    /\s/.test(key)
  ) {
    return null;
  }
  if (key.startsWith("design/")) {
    const rest = key.slice("design/".length);
    if (
      rest === "" ||
      rest.split("/").some((segment) => segment === "" || segment === ".")
    ) {
      return null;
    }
    return key;
  }
  if (isStoredDesignFile(key)) {
    return key.includes("/") ? null : key;
  }
  return null;
}

function designAppendix(
  docLabel: string,
  docCode: string,
  createdAt: string,
  designFileKey: string | null,
): PdfSheetSpec["appendix"] {
  const printableKey = printableDesignFileKey(designFileKey);
  if (!printableKey) return undefined;
  return {
    title: "PHỤ LỤC: HÌNH ẢNH THIẾT KẾ DUYỆT MẪU",
    captionSpans: [
      { text: `(${docLabel} ` },
      { text: docCode, bold: true },
      { text: " — Ngày: " },
      { text: formatDocumentDate(createdAt), bold: true },
      { text: ")" },
    ],
    imageUrl: designFileUrl(printableKey),
  };
}

function orderProductAppendices(
  order: OrderView,
): NonNullable<PdfSheetSpec["productAppendices"]> {
  return order.lines.flatMap((line) => {
    const printableKey = printableDesignFileKey(line.designFileKey);
    if (!printableKey) return [];
    return [
      {
        name: externalProductName(line),
        code: line.productCode ?? undefined,
        detail: `${fmtVND(line.quantity)} ${unitFor(line.productGroup)} • Đơn giá ${fmtVND(line.unitPrice ?? 0)}`,
        imageUrl: designFileUrl(printableKey),
      },
    ];
  });
}

function bankSectionItem(): PdfSectionItem {
  return {
    boldPrefix: "Tài khoản nhận thanh toán:",
    text: `${BANK.account} – ${BANK.bank} ${BANK.branch}`,
    secondLinePrefix: "Chủ tài khoản:",
    secondLineText: `${COMPANY.name}.`,
  };
}

function orderTermsItems(order: OrderView): PdfSectionItem[] {
  const readyMade = isReadyMadeGroup(order.productGroup);
  return [
    {
      boldPrefix: "Đợt 1 (Đặt cọc):",
      text: readyMade
        ? "50% tiền hàng ngay khi duyệt mẫu để tiến hành sản xuất."
        : "50% tiền hàng + 100% tiền trục in ngay khi duyệt file thiết kế.",
    },
    {
      boldPrefix: "Đợt 2 (Tất toán):",
      text: "Phần còn lại theo Thông báo thanh toán (tính trên số lượng hoàn thành thực tế) trước khi giao hàng.",
    },
    bankSectionItem(),
    {
      boldPrefix: "Dung sai sản xuất:",
      text: readyMade
        ? "Giao đúng số lượng đặt, không áp dụng dung sai."
        : "Dung sai tối đa ±20% (cho phép thiếu hoặc vượt), quyết toán theo số lượng thực xuất.",
    },
    {
      boldPrefix: "Thời gian giao hàng:",
      text: readyMade
        ? "06 – 08 ngày làm việc kể từ ngày duyệt mẫu (trừ Thứ 7, Chủ nhật, ngày lễ)."
        : "17 – 22 ngày làm việc sau khi xong trục và duyệt mẫu (trừ Thứ 7, Chủ nhật, ngày lễ).",
    },
    {
      boldPrefix: "Bản quyền thương hiệu:",
      text: "Khách hàng chịu hoàn toàn trách nhiệm pháp lý về nhãn hiệu và nội dung in ấn.",
    },
  ];
}

function splitColonItems(terms: readonly string[]): PdfSectionItem[] {
  return terms.map((term) => {
    const sep = term.indexOf(":");
    if (sep > 0) {
      return {
        boldPrefix: `${term.slice(0, sep)}:`,
        text: term.slice(sep + 1).trim(),
      };
    }
    return { text: term };
  });
}

/** Build the Typst sheet spec for Sheet 1 (Báo giá). */
export const quotationPdfSpec = (quote: QuotationView): PdfSheetSpec => {
  const built = quotationPrintModel(quote);
  const subtotal = built.goods + built.tool;
  const vat = built.grand - subtotal;
  return {
    filename: pdfFilenameFor("quotation", quote.code),
    pageSetup: "a4-portrait",
    typography: HUONG_A_A4_TYPOGRAPHY,
    compactChrome: true,
    justifySections: true,
    title: "BẢNG BÁO GIÁ",
    subtitleSpans: [
      { text: "Mã báo giá: " },
      { text: quote.code, bold: true },
      { text: "   |   Ngày báo giá: " },
      { text: formatDocumentDate(quote.createdAt), bold: true },
    ],
    showWatermark: true,
    showLetterhead: true,
    infoBlocks: [
      {
        kind: "quotation-intro",
        customerName: quote.customer.name,
        intro:
          "Công ty TNHH SXTM Bao Bì Vạn Phát trân trọng gửi đến Quý khách hàng bảng báo giá bao bì như sau:",
      },
    ],
    table: {
      columns: GOODS_COLUMNS,
      rows: lineTableRows(built.lines),
      tfootRows: goodsTfootRows(subtotal, vat, built.grand),
    },
    wordsLine: { text: `${capitalizeWords(built.grand)} đồng.` },
    italicNote:
      quote.toolAmount > 0 && quote.printType === "rotogravure"
        ? "Dùng bao nhiêu màu, tính bấy nhiêu cây trục."
        : undefined,
    sections: [
      {
        heading: "Ghi chú & Điều khoản thực hiện:",
        items: built.notes.map((text) => ({ text })),
      },
      {
        heading: "Tiến độ & Thông tin thanh toán:",
        underlineHeading: true,
        items: [
          ...built.payments.map((payment) => ({
            boldPrefix: `${payment.label}:`,
            text: payment.detail,
          })),
          bankSectionItem(),
        ],
      },
    ],
    signatures: {
      layout: "single-right",
      gapMm: 28,
      items: [{ role: "CÔNG TY BAO BÌ VẠN PHÁT", sub: "Giám Đốc" }],
    },
    appendix: designAppendix(
      "Đính kèm theo báo giá số:",
      quote.code,
      quote.createdAt,
      quote.designFileKey,
    ),
  };
};

/** Build the Typst sheet spec for the PX delivery-note Phiếu xuất kho (Giao hàng drawer, A5 landscape). */
export const deliveryNotePdfSpec = (note: DeliveryNoteView): PdfSheetSpec => {
  const date = formatDocumentDate(note.createdAt);
  const customer = note.customerName.trim() === "" ? "—" : note.customerName;
  return {
    filename: pdfFilenameFor("delivery", note.code),
    pageSetup: "a5-landscape",
    typography: HUONG_A_A5_TYPOGRAPHY,
    compactChrome: true,
    justifySections: true,
    title: "PHIẾU XUẤT KHO",
    subtitleSpans: [
      { text: "Số phiếu: " },
      { text: note.code, bold: true },
      { text: "   •   Ngày xuất: " },
      { text: date, bold: true },
      { text: "   •   Theo đơn hàng: " },
      { text: note.orderCode, bold: true },
    ],
    showWatermark: true,
    showLetterhead: false,
    infoBlocks: [
      {
        kind: "kv",
        rows: [
          {
            label: "Khách hàng:",
            value: customer.toUpperCase(),
            boldValue: true,
          },
          {
            label: "Kho xuất hàng:",
            value:
              "Kho Bình Chánh — 336 Đoàn Nguyễn Tuấn, Xã Hưng Long, H. Bình Chánh, TP.HCM",
            boldValue: true,
          },
        ],
      },
    ],
    table: {
      columns: [
        { header: "STT", widthPct: 6, align: "center" },
        {
          header: "Tên hàng hóa & Quy cách bao bì",
          widthPct: 58,
          align: "left",
        },
        { header: "ĐVT", widthPct: 12, align: "center" },
        { header: "Số lượng thực xuất", widthPct: 24, align: "right" },
      ],
      headerFill: "#f0f4f8",
      rows: note.lines.map((line, index) => [
        String(index + 1),
        { title: externalProductName(line) },
        labelFor("unit", line.unit),
        line.quantity,
      ]),
    },
    signatures: {
      layout: "columns",
      gapMm: 12,
      items: [
        { role: "NGƯỜI LẬP BIỂU", hint: "(Ký, ghi rõ họ tên)" },
        { role: "THỦ KHO XUẤT", hint: "(Ký xác nhận xuất)" },
        { role: "NGƯỜI GIAO HÀNG", hint: "(Ký xác nhận nhận)" },
        { role: "KHÁCH HÀNG NHẬN", hint: "(Ký, ghi rõ họ tên)" },
      ],
    },
  };
};

/** Build the Typst sheet spec for Sheets 2–7 (all sales order drawer sheets). */
export const orderSheetPdfSpec = (
  doc: Exclude<SalesPrintDoc, "quotation" | "delivery">,
  order: OrderView,
): PdfSheetSpec => {
  const date = formatDocumentDate(order.createdAt);

  if (doc === "production") {
    const booked = bookedTotals(order);
    return {
      filename: pdfFilenameFor("production", order.code),
      pageSetup: "a4-portrait",
      title: "LỆNH SẢN XUẤT",
      subtitleSpans: [
        { text: "Mã đơn hàng: " },
        { text: order.code, bold: true },
        { text: "   |   Ngày lập: " },
        { text: date, bold: true },
      ],
      showWatermark: true,
      showLetterhead: true,
      table: {
        columns: GOODS_COLUMNS,
        rows: lineTableRows(booked.lines),
        tfootRows: goodsTfootRows(booked.subtotal, booked.vat, booked.grand),
      },
      wordsLine: { text: `${capitalizeWords(booked.grand)} đồng.` },
      workshopSteps: {
        heading: "Công đoạn xưởng:",
        steps: WORKSHOP_STEPS,
      },
      sections: order.note
        ? [{ heading: "Ghi chú sản xuất:", items: [{ text: order.note }] }]
        : undefined,
      signatures: {
        layout: "columns",
        items: [
          { role: "QUẢN LÝ XƯỞNG", hint: "(Ký, ghi rõ họ tên & đóng dấu)" },
          {
            role: "TRƯỞNG CA / THỢ VẬN HÀNH",
            hint: "(Ký, ghi rõ họ tên & đóng dấu)",
          },
        ],
      },
    };
  }

  if (doc === "payment_request") {
    const settled = settledTotals(order);
    return {
      filename: pdfFilenameFor("payment_request", order.code),
      pageSetup: "a4-portrait",
      typography: HUONG_A_A4_TYPOGRAPHY,
      compactChrome: true,
      justifySections: true,
      title: "THÔNG BÁO THANH TOÁN",
      subtitleSpans: [
        { text: "Mã đơn hàng: " },
        { text: order.code, bold: true },
        { text: "   |   Ngày lập: " },
        { text: date, bold: true },
      ],
      showWatermark: true,
      showLetterhead: true,
      infoBlocks: [
        {
          kind: "kv",
          rows: [
            { label: "Bên mua:", value: order.customer.name, boldValue: true },
            { label: "Mã đơn hàng:", value: order.code, boldValue: true },
          ],
        },
      ],
      table: {
        columns: PAYMENT_REQUEST_COLUMNS,
        rows: paymentRequestRows(settled.lines),
        tfootRows: [
          {
            label: "Giá trị hàng thực tế:",
            value: fmtVND(settled.subtotal),
            plain: true,
          },
          {
            label: `Thuế GTGT (${VAT_RATE_PERCENT}%):`,
            value: fmtVND(settled.vat),
            plain: true,
          },
          {
            label: "Tổng cộng sau thuế:",
            value: fmtVND(settled.grand),
            plain: true,
          },
          {
            label: "Đã thanh toán / đặt cọc:",
            value: fmtVND(order.orderPaid),
            plain: true,
          },
          {
            label: "SỐ TIỀN CẦN THANH TOÁN:",
            value: fmtVND(order.orderReceivable),
            highlightGrand: true,
          },
        ],
      },
      wordsLine: {
        label: "Bằng chữ:",
        text: `${capitalizeWords(order.orderReceivable)} đồng.`,
        boxed: true,
      },
      bankBox: {
        heading: "Thông tin chuyển khoản:",
        lines: [
          {
            label: "Tài khoản nhận thanh toán:",
            value: `${BANK.account} – ${BANK.bank} (${BANK.branch})`,
          },
          { label: "Chủ tài khoản:", value: `${BANK.owner}.` },
        ],
      },
      signatures: {
        layout: "columns",
        gapMm: 28,
        items: [
          {
            role: "KẾ TOÁN THANH TOÁN",
            hint: "(Ký, ghi rõ họ tên và đóng dấu)",
          },
          {
            role: "ĐẠI DIỆN KHÁCH HÀNG",
            hint: "(Ký, ghi rõ họ tên và đóng dấu)",
          },
        ],
      },
    };
  }

  if (doc === "settlement") {
    const settled = settledTotals(order);
    return {
      filename: pdfFilenameFor("settlement", order.code),
      pageSetup: "a4-portrait",
      title: "BIÊN BẢN ĐỐI SOÁT CÔNG NỢ",
      subtitleSpans: [
        { text: "Mã đơn hàng: " },
        { text: order.code, bold: true },
        { text: "   |   Ngày lập: " },
        { text: date, bold: true },
      ],
      showWatermark: true,
      showLetterhead: true,
      infoBlocks: [
        {
          kind: "kv",
          rows: [
            { label: "Bên mua:", value: order.customer.name, boldValue: true },
            { label: "Mã đơn hàng:", value: order.code, boldValue: true },
          ],
        },
      ],
      table: {
        columns: GOODS_COLUMNS,
        rows: lineTableRows(settled.lines),
        tfootRows: goodsTfootRows(settled.subtotal, settled.vat, settled.grand),
      },
      wordsLine: { text: `${capitalizeWords(settled.grand)} đồng.` },
      debtSummary: [
        {
          label: "Tổng tiền:",
          value: `${fmtVND(settled.grand)} đ`,
          boldValue: true,
          suffix: "(đã gồm VAT)",
        },
        { label: "Đã thu:", value: `${fmtVND(order.orderPaid)} đ` },
        {
          label: "Còn phải thu:",
          value: `${fmtVND(order.orderReceivable)} đ`,
          boldValue: true,
        },
      ],
      signatures: {
        layout: "columns",
        items: [
          { role: "ĐẠI DIỆN BÊN MUA", hint: "(Ký, ghi rõ họ tên & đóng dấu)" },
          { role: "ĐẠI DIỆN BÊN BÁN", hint: "(Ký, ghi rõ họ tên & đóng dấu)" },
        ],
      },
    };
  }

  if (doc === "contract") {
    const booked = bookedTotals(order);
    const readyMade = isReadyMadeGroup(order.productGroup);
    const terms = readyMade ? CONTRACT_TERMS_READY_MADE : CONTRACT_TERMS;
    const contractCode = `HĐ-${order.code}`;
    const lineAppendices = orderProductAppendices(order);
    return {
      filename: pdfFilenameFor("contract", order.code),
      pageSetup: "a4-portrait",
      typography: HUONG_A_A4_TYPOGRAPHY,
      compactChrome: true,
      justifySections: true,
      title: "HỢP ĐỒNG MUA BÁN",
      subtitleSpans: [
        { text: "Số hợp đồng: " },
        { text: contractCode, bold: true },
        { text: "   •   Ngày lập: " },
        { text: date, bold: true },
      ],
      showWatermark: true,
      showLetterhead: true,
      infoBlocks: [
        {
          kind: "parties-stacked",
          leftTitle: "BÊN A (BÊN BÁN)",
          leftLines: [
            { label: "Đơn vị:", value: COMPANY.name },
            {
              label: "Mã số thuế:",
              value: `${COMPANY.taxId} | Hotline: ${COMPANY.hotline}`,
            },
            {
              label: "Nhà máy:",
              value: "336 Đoàn Nguyễn Tuấn, Hưng Long, Bình Chánh, TP.HCM",
            },
            {
              label: "Đại diện:",
              value: `${COMPANY.repName} – ${COMPANY.repRole}`,
            },
          ],
          rightTitle: "BÊN B (BÊN MUA)",
          rightLines: [
            { label: "Đơn vị:", value: order.customer.name.toUpperCase() },
            {
              label: "Mã số thuế:",
              value: `${order.customer.taxCode ?? "—"} | Điện thoại: ${order.customer.contactPhone ?? "—"}`,
            },
            { label: "Địa chỉ:", value: order.customer.shippingAddress ?? "—" },
            {
              label: "Đại diện:",
              value: "Giám Đốc hoặc Người Đại Diện Hợp Pháp",
            },
          ],
        },
      ],
      table: {
        columns: CONTRACT_COLUMNS,
        headerFill: "#f0f4f8",
        rows: lineTableRows(booked.lines),
        tfootRows: contractTfootRows(
          booked.subtotal,
          booked.vat,
          booked.grand,
          "TỔNG GIÁ TRỊ HỢP ĐỒNG:",
        ),
      },
      wordsLine: {
        label: "Bằng chữ:",
        text: `${capitalizeWords(booked.grand)} đồng.`,
        boxed: true,
      },
      sections: [
        {
          heading: "Điều khoản thực hiện hợp đồng",
          uppercaseHeading: true,
          items: splitColonItems(terms),
        },
      ],
      signatures: {
        layout: "columns",
        gapMm: 28,
        items: [
          {
            role: "ĐẠI DIỆN BÊN A",
            hint: "(Ký, ghi rõ họ tên và đóng dấu)",
          },
          {
            role: "ĐẠI DIỆN BÊN B",
            hint: "(Ký, ghi rõ họ tên và đóng dấu)",
          },
        ],
      },
      appendix:
        lineAppendices.length > 0
          ? undefined
          : designAppendix(
              "Đính kèm theo hợp đồng số:",
              contractCode,
              order.createdAt,
              order.designFileKey,
            ),
      productAppendices: lineAppendices.length > 0 ? lineAppendices : undefined,
    };
  }

  const booked = bookedTotals(order);
  const lineAppendices = orderProductAppendices(order);
  return {
    filename: pdfFilenameFor("order", order.code),
    pageSetup: "a4-portrait",
    typography: HUONG_A_A4_TYPOGRAPHY,
    compactChrome: true,
    justifySections: true,
    title: "ĐƠN ĐẶT HÀNG",
    subtitleSpans: [
      { text: "Số: " },
      { text: order.code, bold: true },
      { text: "   •   Ngày đặt: " },
      { text: date, bold: true },
    ],
    showWatermark: true,
    showLetterhead: true,
    infoBlocks: [
      {
        kind: "grid-4",
        rows: [
          { label: "Khách hàng:", value: order.customer.name, span: true },
          {
            label: "Mã số thuế:",
            value: order.customer.taxCode ?? "—",
            label2: "Điện thoại:",
            value2: order.customer.contactPhone ?? "—",
          },
          {
            label: "Địa chỉ nhận hàng:",
            value: order.customer.shippingAddress ?? "—",
            span: true,
          },
        ],
      },
    ],
    table: {
      columns: CONTRACT_COLUMNS,
      headerFill: "#f0f4f8",
      rows: lineTableRows(booked.lines),
      tfootRows: contractTfootRows(
        booked.subtotal,
        booked.vat,
        booked.grand,
        "TỔNG CỘNG THANH TOÁN:",
        `Thuế GTGT (${VAT_RATE_PERCENT}%):`,
      ),
    },
    wordsLine: {
      label: "Bằng chữ:",
      text: `${capitalizeWords(booked.grand)} đồng.`,
      boxed: true,
    },
    sections: [
      {
        heading: "Tiến độ thanh toán & Điều khoản thực hiện",
        uppercaseHeading: true,
        items: orderTermsItems(order),
      },
    ],
    signatures: {
      layout: "columns",
      gapMm: 28,
      items: [
        { role: "ĐẠI DIỆN VẠN PHÁT", hint: "(Ký, ghi rõ họ tên và đóng dấu)" },
        {
          role: "ĐẠI DIỆN KHÁCH HÀNG",
          hint: "(Ký, ghi rõ họ tên và đóng dấu)",
        },
      ],
    },
    appendix:
      lineAppendices.length > 0
        ? undefined
        : designAppendix(
            "Đính kèm theo đơn đặt hàng số:",
            order.code,
            order.createdAt,
            order.designFileKey,
          ),
    productAppendices: lineAppendices.length > 0 ? lineAppendices : undefined,
  };
};
