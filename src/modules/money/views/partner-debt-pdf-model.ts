import {
  BANK,
  capitalizeWords,
  fmtVND,
  formatDocumentDate,
  HUONG_A_A4_TYPOGRAPHY,
  pdfFilenameFor,
  type PdfCellContent,
  type PdfSheetSpec,
} from "../../platform/public.ts";
import { GROUP_UNIT, type ProductGroup } from "../../sales/public.ts";
import type {
  PartnerStatement,
  StatementInstallment,
  StatementOrder,
} from "../model/partner-statement.ts";

const ORDER_COLUMNS: PdfSheetSpec["table"]["columns"] = [
  { header: "NGÀY", widthPct: 14, align: "left" },
  { header: "MÃ ĐƠN / HĐ", widthPct: 17, align: "left" },
  { header: "NỘI DUNG HÀNG HÓA", widthPct: 27, align: "left" },
  { header: "TỔNG TIỀN", widthPct: 15, align: "right" },
  { header: "ĐÃ THU", widthPct: 13, align: "right" },
  { header: "CÒN NỢ", widthPct: 14, align: "right" },
];

const PAYMENT_COLUMNS: PdfSheetSpec["table"]["columns"] = [
  { header: "NGÀY", widthPct: 14, align: "left" },
  { header: "CHỨNG TỪ", widthPct: 17, align: "left" },
  { header: "THEO ĐƠN", widthPct: 16, align: "left" },
  { header: "DIỄN GIẢI", widthPct: 37, align: "left" },
  { header: "SỐ TIỀN", widthPct: 16, align: "right" },
];

function contentCell(order: StatementOrder): PdfCellContent {
  const names = order.lines.map(
    (line) =>
      `${line.name} (${fmtVND(line.quantity)} ${GROUP_UNIT[line.productGroup as ProductGroup]})`,
  );
  for (const tool of order.toolRows) {
    names.push(tool.name);
  }
  if (names.length === 0) return "—";
  const [first, ...rest] = names as [string, ...string[]];
  return {
    title: first,
    lines: rest.map((name) => `+ ${name}`),
    mutedLines: true,
  };
}

/**
 * Build the partner-level `Biên bản đối chiếu công nợ` sheet: split header,
 * customer + summary card, one flat ruled order table, one ruled payment
 * table, warm note box, compact bank line, confirmation strip, signatures.
 * Server-anchored: every total comes from the statement payload, never
 * recomputed from floats (VAT derives from the server grand).
 */
export function partnerDebtStatementSpec(
  statement: PartnerStatement,
): PdfSheetSpec {
  const date = formatDocumentDate(statement.statementDate);
  const orderCount = statement.orders.length;

  const installments = statement.orders
    .flatMap((order) =>
      order.installments.map((installment: StatementInstallment) => ({
        order,
        installment,
      })),
    )
    .sort(
      (left, right) =>
        left.installment.date.localeCompare(right.installment.date) ||
        left.installment.code.localeCompare(right.installment.code),
    );

  const notes: string[] = [];
  if (statement.unallocatedTotal > 0) {
    notes.push(
      `Đã nhận thêm ${fmtVND(statement.unallocatedTotal)} đ tiền chuyển khoản chưa phân bổ ` +
        `vào đơn (${String(statement.unallocatedCount)} phiếu thu — chưa trừ vào số Còn phải thu ở trên).`,
    );
  }
  if (statement.refundDueTotal > 0) {
    notes.push(
      `Tiền thừa cần hoàn khách: ${fmtVND(statement.refundDueTotal)} đ (chưa trừ vào Còn phải thu).`,
    );
  }

  return {
    filename: pdfFilenameFor("partner_statement", statement.partner.code),
    pageSetup: "a4-portrait",
    typography: HUONG_A_A4_TYPOGRAPHY,
    compactChrome: true,
    justifySections: true,
    title: "BIÊN BẢN ĐỐI CHIẾU CÔNG NỢ",
    subtitleSpans: [{ text: `Tính đến ngày ${date} • Đơn vị tính: VNĐ` }],
    titleAlign: "split",
    splitHeader: {
      leftTitle: "CÔNG TY TNHH SX TM BAO BÌ VẠN PHÁT",
      leftLines: [
        `MST: 0314587660 · Hotline: 0941.201.949 · baobivanphat.com`,
        "336 Đoàn Nguyễn Tuấn, Xã Hưng Long, TP. Hồ Chí Minh",
      ],
    },
    showWatermark: true,
    infoBlocks: [
      {
        kind: "customer-summary",
        customerLabel: "KHÁCH HÀNG ĐỐI CHIẾU",
        customerName: statement.partner.name,
        customerLines: [
          `MST: ${statement.partner.taxCode ?? "—"} · ĐT: ${statement.partner.contactPhone ?? "—"}`,
          `Đ/c: ${statement.partner.shippingAddress ?? "—"}`,
        ],
        summaryLabel: `TÓM TẮT CÔNG NỢ (${String(orderCount)} ĐƠN CÒN NỢ)`,
        summaryRows: [
          {
            label: "Tổng phát sinh (gồm VAT)",
            value: fmtVND(statement.totalBilled),
          },
          { label: "Đã thanh toán", value: fmtVND(statement.totalPaid) },
        ],
        dueLabel: "CÒN PHẢI THU",
        dueValue: `${fmtVND(statement.receivable)} đ`,
        wordsLine: `Bằng chữ: ${capitalizeWords(statement.receivable)} đồng.`,
      },
    ],
    tableHeading: "I. DANH SÁCH ĐƠN HÀNG CÒN CÔNG NỢ",
    table: {
      columns: ORDER_COLUMNS,
      style: "ruled",
      rows: statement.orders.map((order) => [
        formatDocumentDate(order.createdAt),
        {
          title: order.code,
          lines: [
            order.invoiceNumber === null
              ? "Chưa xuất HĐ"
              : `HĐ: ${order.invoiceNumber}`,
          ],
          mutedLines: true,
        },
        contentCell(order),
        fmtVND(order.settlementTotal),
        order.paid > 0 ? fmtVND(order.paid) : { text: "0", muted: true },
        { text: fmtVND(order.receivable), bold: true },
      ]),
      tfootRows: [
        {
          label: "TỔNG CỘNG (ĐÃ GỒM VAT 8%)",
          value: fmtVND(statement.totalBilled),
          values: [
            { text: fmtVND(statement.totalPaid) },
            { text: fmtVND(statement.receivable), accent: true },
          ],
        },
      ],
    },
    extraTables:
      installments.length > 0
        ? [
            {
              heading: "II. CHI TIẾT CÁC ĐỢT THANH TOÁN ĐÃ GHI NHẬN",
              table: {
                columns: PAYMENT_COLUMNS,
                style: "ruled",
                rows: installments.map(({ order, installment }) =>
                  installment.kind === "receipt"
                    ? [
                        formatDocumentDate(installment.date),
                        {
                          text: installment.code,
                          bold: true,
                          color: "#047857",
                        },
                        order.code,
                        "Thanh toán tiền hàng",
                        {
                          text: fmtVND(installment.amount),
                          bold: true,
                          color: "#047857",
                        },
                      ]
                    : [
                        formatDocumentDate(installment.date),
                        {
                          text: installment.code,
                          bold: true,
                          color: "#b91c1c",
                        },
                        order.code,
                        "Hoàn tiền",
                        {
                          text: `-${fmtVND(installment.amount)}`,
                          bold: true,
                          color: "#b91c1c",
                        },
                      ],
                ),
                tfootRows: [
                  {
                    label: "TỔNG ĐÃ THANH TOÁN",
                    value: fmtVND(statement.totalPaid),
                  },
                ],
              },
            },
          ]
        : undefined,
    noteBox:
      notes.length > 0
        ? {
            title: "Lưu ý:",
            items: notes,
          }
        : undefined,
    bankBox: {
      heading: "Chuyển khoản thanh toán:",
      compact: true,
      lines: [
        {
          label: "STK",
          value: `${BANK.account} – ${BANK.bank} ${BANK.branch} · Chủ TK: ${BANK.owner}.`,
        },
      ],
    },
    confirmStrip: {
      intro: "Xác nhận Bên mua:",
      choices: [
        "Thống nhất số liệu trên",
        "Có chênh lệch (ghi chú): .......................",
      ],
      trailing: "",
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
