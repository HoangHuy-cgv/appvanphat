import {
  BANK,
  capitalizeWords,
  fmtVND,
  formatDocumentDate,
  HUONG_A_A4_TYPOGRAPHY,
  pdfFilenameFor,
  VAT_RATE_PERCENT,
  type PdfSheetSpec,
} from "../../platform/public.ts";
import { GROUP_UNIT, type ProductGroup } from "../../sales/public.ts";
import type { PartnerStatement } from "../model/partner-statement.ts";

const GOODS_COLUMNS: PdfSheetSpec["table"]["columns"] = [
  { header: "STT", widthPct: 6, align: "center" },
  { header: "Nội dung / Quy cách", widthPct: 48, align: "left" },
  { header: "Số lượng", widthPct: 16, align: "right" },
  { header: "Đơn giá (VNĐ)", widthPct: 15, align: "right" },
  { header: "Thành tiền (VNĐ)", widthPct: 15, align: "right" },
];

const PAYMENT_COLUMNS: PdfSheetSpec["table"]["columns"] = [
  { header: "Ngày", widthPct: 18, align: "center" },
  { header: "Số phiếu", widthPct: 22, align: "left" },
  { header: "Theo đơn", widthPct: 20, align: "left" },
  { header: "Diễn giải", widthPct: 20, align: "left" },
  { header: "Số tiền (VNĐ)", widthPct: 20, align: "right" },
];

function signOf(amount: number): string {
  return amount < 0 ? `-${fmtVND(Math.abs(amount))}` : fmtVND(amount);
}

/**
 * Build the partner-level `Biên bản đối soát công nợ` sheet (Phương án A):
 * one unified goods table with light order divider rows, one compact payment
 * history table, and a single red `CÒN PHẢI THU` summary strip.
 * Server-anchored: every total comes from the statement payload, never
 * recomputed from floats (VAT and subtotals derive from the server grand).
 */
export function partnerDebtStatementSpec(
  statement: PartnerStatement,
): PdfSheetSpec {
  const date = formatDocumentDate(statement.statementDate);
  const rows: PdfSheetSpec["table"]["rows"] = [];
  let serial = 0;
  for (const order of statement.orders) {
    rows.push([
      {
        divider: `Đơn hàng ${order.code}`,
        detail: `Ngày ${formatDocumentDate(order.createdAt)} · HĐ: ${order.invoiceNumber ?? "chưa xuất"}`,
        amount: `Cộng đơn (gồm VAT): ${fmtVND(order.settlementTotal)}`,
      },
    ]);
    for (const line of order.lines) {
      serial += 1;
      rows.push([
        String(serial),
        { title: line.name },
        `${fmtVND(line.quantity)} ${GROUP_UNIT[line.productGroup as ProductGroup]}`,
        fmtVND(line.unitPrice),
        fmtVND(line.amount),
      ]);
    }
    for (const tool of order.toolRows) {
      serial += 1;
      rows.push([
        String(serial),
        { title: tool.name },
        "1 khoản",
        fmtVND(tool.amount),
        fmtVND(tool.amount),
      ]);
    }
  }
  const grandSubtotal = statement.orders.reduce(
    (sum, order) => sum + order.subtotal,
    0,
  );

  const installments = statement.orders
    .flatMap((order) =>
      order.installments.map((installment) => ({ order, installment })),
    )
    .sort(
      (left, right) =>
        left.installment.date.localeCompare(right.installment.date) ||
        left.installment.code.localeCompare(right.installment.code),
    );

  const notes: string[] = [];
  if (statement.unallocatedTotal > 0) {
    notes.push(
      `Tiền thu chưa phân bổ: ${fmtVND(statement.unallocatedTotal)} đ ` +
        `(giữ trên ${String(statement.unallocatedCount)} phiếu thu, chưa trừ vào Còn phải thu).`,
    );
  }
  if (statement.refundDueTotal > 0) {
    notes.push(
      `Tiền thừa cần hoàn khách: ${fmtVND(statement.refundDueTotal)} đ ` +
        `(chưa trừ vào Còn phải thu).`,
    );
  }

  return {
    filename: pdfFilenameFor("partner_statement", statement.partner.code),
    pageSetup: "a4-portrait",
    typography: HUONG_A_A4_TYPOGRAPHY,
    compactChrome: true,
    justifySections: true,
    title: "BIÊN BẢN ĐỐI SOÁT CÔNG NỢ",
    subtitleSpans: [
      { text: "Tính đến ngày: " },
      { text: date, bold: true },
      { text: "   •   Phạm vi: Các đơn hàng đang còn công nợ (" },
      { text: `${String(statement.orders.length)} đơn`, bold: true },
      { text: ")" },
    ],
    showWatermark: true,
    showLetterhead: true,
    infoBlocks: [
      {
        kind: "grid-4",
        rows: [
          {
            label: "Khách hàng:",
            value: statement.partner.name,
            label2: "Mã số thuế:",
            value2: statement.partner.taxCode ?? "—",
          },
          {
            label: "Địa chỉ:",
            value: statement.partner.shippingAddress ?? "—",
            label2: "Điện thoại:",
            value2: statement.partner.contactPhone ?? "—",
          },
        ],
      },
    ],
    tableHeading: "I. CHI TIẾT HÀNG HÓA & CHI PHÍ PHÁT SINH",
    table: {
      columns: GOODS_COLUMNS,
      rows,
      tfootRows: [
        {
          label: "Cộng tiền hàng & chi phí (chưa VAT):",
          value: fmtVND(grandSubtotal),
          plain: true,
        },
        {
          label: `Thuế GTGT (${VAT_RATE_PERCENT}%):`,
          value: fmtVND(statement.totalBilled - grandSubtotal),
          plain: true,
        },
        {
          label: "Tổng phát sinh:",
          value: fmtVND(statement.totalBilled),
        },
      ],
    },
    extraTables:
      installments.length > 0
        ? [
            {
              heading: "II. CÁC ĐỢT THANH TOÁN ĐÃ GHI NHẬN",
              table: {
                columns: PAYMENT_COLUMNS,
                rows: installments.map(({ order, installment }) => [
                  formatDocumentDate(installment.date),
                  installment.code,
                  order.code,
                  installment.kind === "receipt"
                    ? "Thu tiền hàng"
                    : "Hoàn tiền",
                  installment.kind === "receipt"
                    ? fmtVND(installment.amount)
                    : signOf(-installment.amount),
                ]),
                tfootRows: [
                  {
                    label: "Tổng đã thanh toán:",
                    value: fmtVND(statement.totalPaid),
                  },
                ],
              },
            },
          ]
        : undefined,
    summaryStrip: [
      { label: "Tổng phát sinh", value: `${fmtVND(statement.totalBilled)} đ` },
      { label: "Đã thanh toán", value: `${fmtVND(statement.totalPaid)} đ` },
      {
        label: "CÒN PHẢI THU",
        value: `${fmtVND(statement.receivable)} đ`,
        accent: true,
      },
    ],
    wordsLine: {
      label: "Bằng chữ:",
      text: `${capitalizeWords(statement.receivable)} đồng.`,
      boxed: true,
    },
    sections:
      notes.length > 0
        ? [
            {
              heading: "Ghi chú",
              items: notes.map((note) => ({ text: note })),
            },
          ]
        : undefined,
    bankBox: {
      heading: "Thông tin chuyển khoản:",
      lines: [
        {
          label: "Tài khoản nhận thanh toán:",
          value:
            `${BANK.account} – ${BANK.bank} (${BANK.branch}) ` +
            `· Chủ TK: ${BANK.owner}.`,
        },
      ],
    },
    signatures: {
      layout: "columns",
      gapMm: 28,
      items: [
        {
          role: "ĐẠI DIỆN BÊN BÁN",
          hint: "(Ký, ghi rõ họ tên & đóng dấu)",
        },
        {
          role: "ĐẠI DIỆN BÊN MUA",
          hint: "(Ký, ghi rõ họ tên & đóng dấu)",
        },
      ],
    },
  };
}
