import {
  BANK,
  capitalizeWords,
  fmtVND,
  formatDocumentDate,
  HUONG_A_A4_TYPOGRAPHY,
  pdfFilenameFor,
  VAT_RATE_PERCENT,
  type PdfSheetSpec,
  type PdfStatementGroup,
} from "../../platform/public.ts";
import { GROUP_UNIT, type ProductGroup } from "../../sales/public.ts";
import type {
  PartnerStatement,
  StatementOrder,
} from "../model/partner-statement.ts";

const DETAIL_COLUMNS: PdfStatementGroup["columns"] = [
  { header: "STT", widthPct: 6, align: "center" },
  { header: "Nội Dung & Quy Cách Sản Xuất", widthPct: 46, align: "left" },
  { header: "Số lượng", widthPct: 16, align: "right" },
  { header: "Đơn giá (VNĐ)", widthPct: 16, align: "right" },
  { header: "Thành tiền (VNĐ)", widthPct: 16, align: "right" },
];

const SUMMARY_COLUMNS: PdfSheetSpec["table"]["columns"] = [
  { header: "STT", widthPct: 5, align: "center" },
  { header: "Đơn hàng", widthPct: 27, align: "left" },
  { header: "Ngày lập", widthPct: 18, align: "center" },
  { header: "Tổng phát sinh (VNĐ)", widthPct: 17, align: "right" },
  { header: "Đã thu (VNĐ)", widthPct: 16, align: "right" },
  { header: "Còn phải thu (VNĐ)", widthPct: 17, align: "right" },
];

function orderGroup(order: StatementOrder, index: number): PdfStatementGroup {
  const rows: PdfStatementGroup["rows"] = [];
  order.lines.forEach((line, lineIndex) => {
    rows.push([
      String(lineIndex + 1),
      { title: line.name },
      `${fmtVND(line.quantity)} ${GROUP_UNIT[line.productGroup as ProductGroup]}`,
      fmtVND(line.unitPrice),
      fmtVND(line.amount),
    ]);
  });
  order.toolRows.forEach((row) => {
    rows.push([
      String(rows.length + 1),
      { title: row.name },
      `1 khoản`,
      fmtVND(row.amount),
      fmtVND(row.amount),
    ]);
  });
  return {
    heading: `Đơn ${String(index + 1)}: ${order.code}`,
    subheading: `Ngày: ${formatDocumentDate(order.createdAt)} · Hóa đơn: ${order.invoiceNumber ?? "—"}`,
    columns: DETAIL_COLUMNS,
    rows,
    tfootRows: [
      {
        label: "Tổng tiền hàng (chưa VAT):",
        value: fmtVND(order.subtotal),
        plain: true,
      },
      {
        label: `Thuế GTGT (${VAT_RATE_PERCENT}%):`,
        value: fmtVND(order.vat),
        plain: true,
      },
      {
        label: "Tổng cộng:",
        value: fmtVND(order.settlementTotal),
        plain: true,
      },
      { label: "Đã thu:", value: fmtVND(order.paid), plain: true },
      {
        label: "Còn phải thu:",
        value: fmtVND(order.receivable),
        highlightGrand: true,
      },
    ],
    installments: order.installments.map((installment) => ({
      label:
        installment.kind === "receipt"
          ? `Thu: ${installment.code}`
          : `Hoàn: ${installment.code}`,
      value:
        installment.kind === "receipt"
          ? `ngày ${formatDocumentDate(installment.date)}: ${fmtVND(installment.amount)} đ.`
          : `ngày ${formatDocumentDate(installment.date)}: -${fmtVND(installment.amount)} đ.`,
    })),
  };
}

/**
 * Build the partner-level `Biên bản đối soát công nợ` sheet: one detail
 * section per open order (settled lines, approved tool charges, receipt /
 * refund installments) plus a grand summary table, boxed `Bằng chữ`, an
 * optional unallocated / overpayment note, the Sacombank box, and the two
 * signature columns. Server-anchored: every total comes from the statement
 * payload, never recomputed from floats.
 */
export function partnerDebtStatementSpec(
  statement: PartnerStatement,
): PdfSheetSpec {
  const date = formatDocumentDate(statement.statementDate);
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
      { text: "Khách hàng: " },
      { text: statement.partner.name, bold: true },
      { text: "   •   Ngày lập: " },
      { text: date, bold: true },
    ],
    showWatermark: true,
    showLetterhead: true,
    infoBlocks: [
      {
        kind: "kv",
        rows: [
          { label: "Bên mua:", value: statement.partner.name, boldValue: true },
          {
            label: "Mã số thuế:",
            value: statement.partner.taxCode ?? "—",
          },
          {
            label: "Điện thoại:",
            value: statement.partner.contactPhone ?? "—",
          },
          {
            label: "Địa chỉ:",
            value: statement.partner.shippingAddress ?? "—",
          },
          {
            label: "Số đơn còn nợ:",
            value: String(statement.orders.length),
          },
        ],
      },
    ],
    statementGroups: statement.orders.map((order, index) =>
      orderGroup(order, index),
    ),
    table: {
      columns: SUMMARY_COLUMNS,
      rows: statement.orders.map((order, index) => [
        String(index + 1),
        { title: order.code },
        formatDocumentDate(order.createdAt),
        fmtVND(order.settlementTotal),
        fmtVND(order.paid),
        fmtVND(order.receivable),
      ]),
      tfootRows: [
        {
          label: "Tổng phát sinh:",
          value: fmtVND(statement.totalBilled),
          plain: true,
        },
        { label: "Đã thu:", value: fmtVND(statement.totalPaid), plain: true },
        {
          label: "Còn phải thu:",
          value: fmtVND(statement.receivable),
          highlightGrand: true,
        },
      ],
    },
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
