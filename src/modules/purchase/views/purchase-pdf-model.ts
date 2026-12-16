import { externalName } from "../../catalog/public.ts";
import { labelFor } from "../../../labels/index.ts";
import {
  capitalizeWords,
  COMPANY,
  formatDocumentDate,
  HUONG_A_A4_TYPOGRAPHY,
  HUONG_A_A5_TYPOGRAPHY,
  pdfFilenameFor,
  type PdfSheetSpec,
} from "../../platform/public.ts";
import { designFileUrl } from "../../sales/public.ts";
import { formatMoney, formatNumber } from "./format.ts";
import type {
  PrintJobLineView,
  PrintJobView,
  PurchaseOrderView,
  ReceiptView,
} from "./types.ts";

export const shouldIncludePurchaseImagePage = (
  order: PurchaseOrderView,
): boolean =>
  order.origin === "order" &&
  order.lines.some((l) => l.kind === "printed_film" || l.kind === "pouch") &&
  order.designFileKey !== null;

function silkUnitOf(line: PrintJobLineView): string {
  return labelFor(
    "product_group_unit",
    line.unit === "kg" ? "single_film_pouch" : "tui_ngcs",
  );
}

function vnd(amount: number): string {
  return formatMoney(amount).replace(/ đ$/, "");
}

/** Build the Typst sheet spec for Sheet 8 (Đơn mua hàng). */
export const purchaseOrderPdfSpec = (
  order: PurchaseOrderView,
): PdfSheetSpec => {
  const date = formatDocumentDate(order.createdAt);
  const lineAppendices =
    order.origin === "order"
      ? order.lines
          .filter(
            (line): line is typeof line & { designFileKey: string } =>
              typeof line.designFileKey === "string" &&
              line.designFileKey.trim() !== "",
          )
          .map((line) => ({
            name: line.fullName ?? line.name,
            detail: `${formatNumber(line.quantity)} ${labelFor("unit", line.unit)}`,
            imageUrl: designFileUrl(line.designFileKey.trim()),
          }))
      : [];
  const singleAppendix =
    lineAppendices.length === 0 &&
    shouldIncludePurchaseImagePage(order) &&
    order.designFileKey
      ? {
          title: "PHỤ LỤC: HÌNH ẢNH THIẾT KẾ DUYỆT MẪU",
          captionSpans: [
            { text: "(Đính kèm theo đơn mua hàng số: " },
            { text: order.code, bold: true },
            { text: " — Ngày: " },
            { text: date, bold: true },
            { text: ")" },
          ],
          imageUrl: designFileUrl(order.designFileKey),
        }
      : undefined;
  return {
    filename: pdfFilenameFor("purchase", order.code),
    pageSetup: "a4-portrait",
    typography: HUONG_A_A4_TYPOGRAPHY,
    compactChrome: true,
    justifySections: true,
    title: "ĐƠN MUA HÀNG",
    subtitleSpans: [
      { text: "Số đơn mua: " },
      { text: order.code, bold: true },
      { text: "   |   Ngày đặt: " },
      { text: date, bold: true },
    ],
    showWatermark: true,
    showLetterhead: true,
    infoBlocks: [
      {
        kind: "kv",
        rows: [
          {
            label: "Nhà cung cấp:",
            value: `${externalName(order.supplier.fullName, order.supplier.name)} (${order.supplier.code})`,
            boldValue: true,
          },
          {
            label: "Địa chỉ giao hàng:",
            value: COMPANY.address,
          },
          ...(order.note !== null && order.note.trim() !== ""
            ? [{ label: "Ghi chú:", value: order.note }]
            : []),
        ],
      },
    ],
    table: {
      columns: [
        { header: "STT", widthPct: 5, align: "center" },
        { header: "Tên hàng / Vật tư", widthPct: 43, align: "left" },
        { header: "Số lượng", widthPct: 15, align: "right" },
        { header: "Đơn giá (VNĐ)", widthPct: 17, align: "right" },
        { header: "Thành tiền (VNĐ)", widthPct: 20, align: "right" },
      ],
      headerFill: "#f0f4f8",
      rows: order.lines.map((line, index) => [
        String(index + 1),
        line.fullName ?? line.name,
        `${formatNumber(line.quantity)} ${labelFor("unit", line.unit)}`,
        vnd(line.unitPrice),
        vnd(line.lineAmount),
      ]),
      tfootRows: [
        {
          label: "Tiền hàng chưa VAT:",
          value: vnd(order.subtotal),
          plain: true,
        },
        { label: "Thuế GTGT (8%):", value: vnd(order.vat), plain: true },
        {
          label: "TỔNG GIÁ TRỊ ĐƠN MUA:",
          value: vnd(order.amount),
          highlightGrand: true,
        },
      ],
    },
    wordsLine: {
      label: "Bằng chữ:",
      text: `${capitalizeWords(order.amount)} đồng.`,
      boxed: true,
    },
    sections: [
      {
        heading: "Điều khoản giao nhận:",
        items: [
          {
            text: "Giao đúng quy cách, số lượng theo đơn mua.",
          },
          {
            text: "Kèm phiếu giao hàng khi giao nhận và hóa đơn GTGT hợp lệ (nếu có).",
          },
        ],
      },
    ],
    signatures: {
      layout: "columns",
      gapMm: 28,
      items: [
        { role: "ĐẠI DIỆN BÊN MUA", hint: "(Ký, ghi rõ họ tên và đóng dấu)" },
        {
          role: "ĐẠI DIỆN NHÀ CUNG CẤP",
          hint: "(Ký, ghi rõ họ tên và đóng dấu)",
        },
      ],
    },
    appendix: singleAppendix,
    productAppendices: lineAppendices.length > 0 ? lineAppendices : undefined,
  };
};

/** Build the Typst sheet spec for Sheet 9 (Phiếu giao hàng gia công — A5 landscape, zero money). */
export const printJobPdfSpec = (job: PrintJobView): PdfSheetSpec => {
  const date = formatDocumentDate(job.sentAt ?? job.createdAt);
  const lineAppendices = job.lines
    .filter(
      (line): line is typeof line & { designFileKey: string } =>
        typeof line.designFileKey === "string" &&
        line.designFileKey.trim() !== "",
    )
    .map((line) => ({
      name: line.fullName ?? line.name,
      detail:
        line.materialSpec === null
          ? `${formatNumber(line.sent)} ${silkUnitOf(line)} • Đã gửi`
          : `${line.materialSpec} • ${formatNumber(line.sent)} ${silkUnitOf(line)} • Đã gửi`,
      imageUrl: designFileUrl(line.designFileKey.trim()),
    }));
  return {
    filename: pdfFilenameFor("silk_job", job.code),
    pageSetup: "a5-landscape",
    typography: HUONG_A_A5_TYPOGRAPHY,
    compactChrome: true,
    justifySections: true,
    title: "PHIẾU GIAO HÀNG GIA CÔNG",
    subtitleSpans: [
      { text: "Mã phiếu: " },
      { text: job.code, bold: true },
      { text: "   |   Ngày giao: " },
      { text: date, bold: true },
    ],
    showWatermark: true,
    showLetterhead: false,
    compactCompanyHeader: "BAO BÌ VẠN PHÁT",
    infoBlocks: [
      {
        kind: "kv",
        rows: [
          {
            label: `${labelFor("entity", "supplier")}:`,
            value: externalName(job.supplier.fullName, job.supplier.name),
            boldValue: true,
          },
        ],
      },
    ],
    table: {
      columns: [
        {
          header: labelFor("entity", "sales_order"),
          widthPct: 18,
          align: "left",
        },
        { header: labelFor("entity", "customer"), widthPct: 24, align: "left" },
        { header: labelFor("entity", "product"), widthPct: 32, align: "left" },
        { header: labelFor("field", "unit"), widthPct: 10, align: "center" },
        { header: labelFor("field", "quantity"), widthPct: 16, align: "right" },
      ],
      rows: job.lines.map((line) => [
        line.salesOrderCode ?? "",
        line.customer === null
          ? ""
          : externalName(line.customer.fullName, line.customer.name),
        line.materialSpec === null
          ? (line.fullName ?? line.name)
          : {
              title: line.fullName ?? line.name,
              lines: [line.materialSpec],
            },
        silkUnitOf(line),
        formatNumber(line.sent),
      ]),
    },
    signatures: {
      layout: "columns",
      gapMm: 14,
      items: [
        { role: "NGƯỜI GIAO HÀNG", hint: "(Ký, ghi rõ họ tên)" },
        { role: "NHÀ CUNG CẤP", hint: "(Ký, ghi rõ họ tên)" },
      ],
    },
    productAppendices: lineAppendices.length > 0 ? lineAppendices : undefined,
  };
};

/** Build the Typst sheet spec for the PN receiving-note Phiếu nhập kho (Nhận hàng drawer, A5 landscape). */
export const purchaseReceiptPdfSpec = (
  order: PurchaseOrderView,
  receipt: ReceiptView,
): PdfSheetSpec => {
  const date = formatDocumentDate(receipt.postedAt ?? receipt.createdAt);
  const lineById = new Map(order.lines.map((line) => [line.id, line]));
  return {
    filename: pdfFilenameFor("receipt", receipt.code),
    pageSetup: "a5-landscape",
    typography: HUONG_A_A5_TYPOGRAPHY,
    compactChrome: true,
    justifySections: true,
    title: "PHIẾU NHẬP KHO",
    subtitleSpans: [
      { text: "Số phiếu: " },
      { text: receipt.code, bold: true },
      { text: "   •   Ngày nhập: " },
      { text: date, bold: true },
      { text: "   •   Theo đơn mua: " },
      { text: order.code, bold: true },
    ],
    showWatermark: true,
    showLetterhead: false,
    infoBlocks: [
      {
        kind: "kv",
        rows: [
          {
            label: "Nhà cung cấp:",
            value: externalName(order.supplier.fullName, order.supplier.name),
            boldValue: true,
          },
          { label: "Số đơn mua:", value: order.code },
          ...(receipt.note !== null && receipt.note.trim() !== ""
            ? [{ label: "Ghi chú:", value: receipt.note }]
            : []),
        ],
      },
    ],
    table: {
      columns: [
        { header: "STT", widthPct: 8, align: "center" },
        { header: "Tên vật tư / Hàng hóa", widthPct: 58, align: "left" },
        { header: "ĐVT", widthPct: 14, align: "center" },
        { header: "Số lượng thực nhận", widthPct: 20, align: "right" },
      ],
      headerFill: "#f0f4f8",
      rows: receipt.lines.map((line, index) => {
        const ordered = lineById.get(line.purchaseOrderLineId);
        return [
          String(index + 1),
          { title: ordered?.fullName ?? ordered?.name ?? "—" },
          ordered === undefined ? "—" : labelFor("unit", ordered.unit),
          formatNumber(line.quantity),
        ];
      }),
    },
    signatures: {
      layout: "columns",
      gapMm: 12,
      items: [
        { role: "NGƯỜI GIAO HÀNG", hint: "(Ký, ghi rõ họ tên)" },
        { role: "THỦ KHO NHẬN", hint: "(Ký xác nhận nhập)" },
        { role: "KẾ TOÁN", hint: "(Ký xác nhận)" },
      ],
    },
  };
};
