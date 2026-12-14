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
import type { PartnerStatement } from "../model/partner-statement.ts";
import { partnerDebtStatementSpec } from "./partner-debt-pdf-model.ts";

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

function exampleStatement(patch?: Partial<PartnerStatement>): PartnerStatement {
  return {
    partner: {
      id: "c1",
      code: "DT-1",
      name: "An",
      fullName: null,
      taxCode: "0312345678",
      contactPhone: "0901234567",
      shippingAddress: "123 Xa Lo",
    },
    statementDate: "2026-12-01T00:00:00.000Z",
    orders: [
      {
        id: "o1",
        code: "DH-2611-001",
        createdAt: "2026-11-01T00:00:00.000Z",
        invoiceNumber: "HD-1",
        invoiced: true,
        lines: [
          {
            name: "Tui A",
            productGroup: "laminated_pouch",
            quantity: 1000,
            unitPrice: 5000,
            amount: 5_000_000,
          },
          {
            name: "Tui B",
            productGroup: "laminated_pouch",
            quantity: 1000,
            unitPrice: 5000,
            amount: 5_000_000,
          },
        ],
        toolRows: [],
        subtotal: 10_000_000,
        vat: 800_000,
        settlementTotal: 10_800_000,
        paid: 5_000_000,
        receivable: 5_800_000,
        refundDue: 0,
        installments: [
          {
            orderId: "o1",
            voucherId: "v1",
            code: "PT-2611-001",
            postedAt: "2026-11-03T00:00:00.000Z",
            date: "2026-11-03T00:00:00.000Z",
            kind: "receipt",
            amount: 5_000_000,
          },
          {
            orderId: "o1",
            voucherId: "v3",
            code: "PC-2611-001",
            postedAt: "2026-11-04T00:00:00.000Z",
            date: "2026-11-04T00:00:00.000Z",
            kind: "refund",
            amount: 500_000,
          },
        ],
      },
      {
        id: "o2",
        code: "DH-2611-002",
        createdAt: "2026-11-02T00:00:00.000Z",
        invoiceNumber: null,
        invoiced: false,
        lines: [
          {
            name: "Tui C",
            productGroup: "laminated_pouch",
            quantity: 4000,
            unitPrice: 5000,
            amount: 20_000_000,
          },
        ],
        toolRows: [],
        subtotal: 20_000_000,
        vat: 1_600_000,
        settlementTotal: 21_600_000,
        paid: 0,
        receivable: 21_600_000,
        refundDue: 0,
        installments: [],
      },
    ],
    totalBilled: 32_400_000,
    totalPaid: 5_000_000,
    receivable: 27_400_000,
    unallocatedTotal: 0,
    unallocatedCount: 0,
    refundDueTotal: 0,
    ...patch,
  };
}

describe("partnerDebtStatementSpec", () => {
  it("expands every open order with line items, installments, and server-anchored grand totals", () => {
    const spec = partnerDebtStatementSpec(exampleStatement());
    expect(spec.title).toBe("BIÊN BẢN ĐỐI SOÁT CÔNG NỢ");
    expect(spec.filename).toBe("DT-1-doi-soat-cong-no.pdf");
    expect(spec.pageSetup).toBe("a4-portrait");
    expect(spec.statementGroups).toHaveLength(2);
    expect(spec.table.rows).toHaveLength(2);
    expect(spec.table.tfootRows?.at(-1)).toEqual({
      label: "Còn phải thu:",
      value: "27.400.000",
      highlightGrand: true,
    });
    expect(spec.wordsLine).toEqual({
      label: "Bằng chữ:",
      text: "Hai mươi bảy triệu bốn trăm nghìn đồng.",
      boxed: true,
    });
    expect(spec.sections).toBeUndefined();
    expect(spec.bankBox?.lines[0]?.value).toContain("060158384267");
    expect(spec.signatures?.items.map((item) => item.role)).toEqual([
      "ĐẠI DIỆN BÊN BÁN",
      "ĐẠI DIỆN BÊN MUA",
    ]);
    const source = buildTypstDocument(spec, null);
    expect(source).toContain("BIÊN BẢN ĐỐI SOÁT CÔNG NỢ");
    expect(source).toContain(escapeTypst("DH-2611-001"));
    expect(source).toContain(escapeTypst("DH-2611-002"));
    expect(source).toContain("Tui A");
    expect(source).toContain(escapeTypst("Thu: PT-2611-001"));
    expect(source).toContain(escapeTypst("Hoàn: PC-2611-001"));
    expect(source).toContain(escapeTypst("-500.000"));
    expect(source).toContain("Còn phải thu:");
    expect(source).toContain("060158384267");
    expect(source).not.toContain("Ghi chú");
  });

  it("renders a separate note for unallocated receipts and overpayments without deducting them", () => {
    const spec = partnerDebtStatementSpec(
      exampleStatement({
        unallocatedTotal: 3_000_000,
        unallocatedCount: 1,
        refundDueTotal: 2_000_000,
        receivable: 27_400_000,
      }),
    );
    expect(spec.table.tfootRows?.at(-1)?.value).toBe("27.400.000");
    expect(spec.sections).toHaveLength(1);
    const source = buildTypstDocument(spec, null);
    expect(source).toContain("Tiền thu chưa phân bổ: 3.000.000 đ");
    expect(source).toContain("Tiền thừa cần hoàn khách: 2.000.000 đ");
  });

  it("compiles through the real Typst engine into vector PDF and SVG pages", async () => {
    const spec = partnerDebtStatementSpec(exampleStatement());
    const compiled = await compilePdfSheet(spec, loadTestOverrides());
    expect(String.fromCharCode(...compiled.pdfBytes.slice(0, 5))).toBe("%PDF-");
    const document = await PDFDocument.load(compiled.pdfBytes);
    expect(document.getPageCount()).toBe(compiled.svgPages.length);
    expect(compiled.svgPages.length).toBeGreaterThanOrEqual(1);
    for (const page of compiled.svgPages) {
      expect(page).not.toContain("<script");
      expect(page).toContain("<svg");
    }
  }, 120_000);
});
