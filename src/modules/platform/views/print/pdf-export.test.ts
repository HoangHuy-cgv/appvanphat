import { readFileSync } from "node:fs";
import path from "node:path";

import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import {
  buildTypstDocument,
  compilePdfSheet,
  pdfFilenameFor,
  type PdfSheetSpec,
  type TypstRuntimeOverrides,
} from "./pdf-export.ts";
import { escapeTypst } from "./typst-escape.ts";

const rootDir = path.resolve(import.meta.dirname, "../../../../..");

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

const BASE_SPEC: PdfSheetSpec = {
  filename: pdfFilenameFor("quotation", "BG-2612-001"),
  pageSetup: "a4-portrait",
  title: "BẢNG BÁO GIÁ",
  subtitleSpans: [
    { text: "Mã báo giá: " },
    { text: "BG-2612-001", bold: true },
    { text: " | Ngày báo giá: " },
    { text: "06/12/2026", bold: true },
  ],
  showWatermark: true,
  showLetterhead: true,
  infoBlocks: [
    {
      kind: "quotation-intro",
      customerName: "Công Ty Kiểm Thử #1 / Đặc Biệt * [Test]",
      intro:
        "Công ty TNHH SXTM Bao Bì Vạn Phát trân trọng gửi đến Quý khách hàng bảng báo giá bao bì như sau:",
    },
  ],
  table: {
    columns: [
      { header: "STT", widthPct: 5, align: "center" },
      { header: "Nội Dung & Quy Cách Sản Xuất", widthPct: 42, align: "left" },
      { header: "ĐVT", widthPct: 8, align: "center" },
      { header: "Số Lượng\n(Dự Kiến)", widthPct: 14, align: "right" },
      { header: "Giá\nChưa VAT", widthPct: 14, align: "right" },
      { header: "Thành Tiền\nChưa VAT", widthPct: 17, align: "right" },
    ],
    rows: [
      [
        "1",
        {
          title: "Túi màng ghép kiểm thử",
          lines: ["220 × 150 • Trục in ống đồng 3 màu"],
        },
        "túi",
        "2.000",
        "13.500",
        "27.000.000",
      ],
    ],
    tfootRows: [
      { label: "Tổng Chưa VAT", value: "27.000.000" },
      { label: "VAT 8%", value: "2.160.000" },
      {
        label: "Tổng Cộng Thanh Toán",
        value: "29.160.000",
        highlightGrand: true,
      },
    ],
  },
  wordsLine: { text: "Hai mươi chín triệu một trăm sáu mươi nghìn đồng." },
  sections: [
    {
      heading: "Ghi chú & Điều khoản thực hiện:",
      items: [
        {
          text: "Dung sai sản xuất giao vượt tối đa +20% theo quy chuẩn ngành bao bì màng ghép phức hợp.",
        },
      ],
    },
  ],
  signatures: {
    layout: "single-right",
    items: [{ role: "CÔNG TY BAO BÌ VẠN PHÁT", sub: "Giám Đốc" }],
  },
};

describe("escapeTypst", () => {
  it("escapes all Typst markup special characters", () => {
    const raw = String.raw`\#*_${"`"}@$<>[]~^=/-+`;
    const escaped = escapeTypst(raw);
    expect(escaped).toBe(String.raw`\\\#\*\_\`\@\$\<\>\[\]\~\^\=\/\-\+`);
  });
});

describe("pdfFilenameFor", () => {
  it("builds normalized PDF filenames including silk_job", () => {
    expect(pdfFilenameFor("silk_job", "IN-2612-001")).toBe(
      "IN-2612-001-phieu-giao-hang-gia-cong.pdf",
    );
    expect(pdfFilenameFor("quotation", "BG-2612-001")).toBe(
      "BG-2612-001-bao-gia.pdf",
    );
  });
});

describe("compilePdfSheet", () => {
  it("compiles A4 portrait quotation PDF and script-free SVG pages", async () => {
    const result = await compilePdfSheet(BASE_SPEC, loadTestOverrides());
    expect(Buffer.from(result.pdfBytes.subarray(0, 5)).toString("latin1")).toBe(
      "%PDF-",
    );
    const loaded = await PDFDocument.load(result.pdfBytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(loaded.getTitle()).toBe("BẢNG BÁO GIÁ");

    expect(result.svgPages.length).toBe(loaded.getPageCount());
    for (const svg of result.svgPages) {
      expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
      expect(svg).toContain('transform="translate(0, 0)"');
      expect(svg).not.toContain("<script");
    }
  });

  it("contains the text-selection overlay to its text frame in every SVG page", async () => {
    const result = await compilePdfSheet(BASE_SPEC, loadTestOverrides());
    expect(result.svgPages.length).toBeGreaterThanOrEqual(1);
    for (const svg of result.svgPages) {
      expect(svg).not.toContain("position: fixed");
      expect(svg).toContain("position: absolute");
      expect(svg).toContain("foreignObject{position:relative}");
    }
  });

  it("compiles A5 landscape delivery and silk_job sheets", async () => {
    const overrides = loadTestOverrides();
    const [delivery, silk] = await Promise.all([
      compilePdfSheet(
        {
          ...BASE_SPEC,
          filename: pdfFilenameFor("delivery", "SO-2612-001"),
          pageSetup: "a5-landscape",
          title: "PHIẾU XUẤT KHO",
          showLetterhead: false,
          table: {
            columns: [
              { header: "STT", widthPct: 5, align: "center" },
              { header: "Tên hàng", widthPct: 55, align: "left" },
              { header: "ĐVT", widthPct: 10, align: "center" },
              { header: "Yêu cầu", widthPct: 15, align: "right" },
              { header: "Thực xuất", widthPct: 15, align: "right" },
            ],
            headerFill: "#f0f4f8",
            rows: [["1", "Túi thử", "túi", "1.000", "1.000"]],
          },
        },
        overrides,
      ),
      compilePdfSheet(
        {
          ...BASE_SPEC,
          filename: pdfFilenameFor("silk_job", "IN-2612-001"),
          pageSetup: "a5-landscape",
          title: "PHIẾU GIAO HÀNG GIA CÔNG",
          showWatermark: false,
          showLetterhead: false,
          compactCompanyHeader: "BAO BÌ VẠN PHÁT",
          table: {
            columns: [
              { header: "Đơn hàng", widthPct: 18, align: "left" },
              { header: "Khách hàng", widthPct: 24, align: "left" },
              { header: "Sản phẩm", widthPct: 32, align: "left" },
              { header: "ĐVT", widthPct: 10, align: "center" },
              { header: "Số lượng", widthPct: 16, align: "right" },
            ],
            rows: [["SO-2612-001", "Khách A", "Túi B", "túi", "500"]],
          },
        },
        overrides,
      ),
    ]);

    const deliveryDoc = await PDFDocument.load(delivery.pdfBytes);
    const dPage = deliveryDoc.getPage(0);
    expect(dPage.getWidth()).toBeGreaterThan(dPage.getHeight());

    const silkDoc = await PDFDocument.load(silk.pdfBytes);
    const sPage = silkDoc.getPage(0);
    expect(sPage.getWidth()).toBeGreaterThan(sPage.getHeight());
  });

  it("emits the receipt filename slug for PN sheets", () => {
    expect(pdfFilenameFor("receipt", "PN-2612-001")).toBe(
      "PN-2612-001-phieu-nhap-kho.pdf",
    );
  });

  it("renders plain tfoot rows without bold while other sheets keep bold totals", () => {
    const spec: PdfSheetSpec = {
      ...BASE_SPEC,
      table: {
        ...BASE_SPEC.table,
        tfootRows: [
          { label: "Giá trị hàng thực tế:", value: "33.000.000", plain: true },
          {
            label: "SỐ TIỀN CẦN THANH TOÁN:",
            value: "17.098.000",
            highlightGrand: true,
          },
        ],
      },
    };
    const typst = buildTypstDocument(spec, null);
    expect(typst).toContain("Giá trị hàng thực tế:");
    expect(typst).not.toContain("#strong[Giá trị hàng thực tế:]");
    expect(typst).toContain("SỐ TIỀN CẦN THANH TOÁN:");
    expect(typst).toContain('rgb("#c00")');
  });

  it("embeds multi-page PDF appendices by probing pages 1..N", async () => {
    const appendixPdf = await PDFDocument.create();
    appendixPdf.addPage([300, 400]);
    appendixPdf.addPage([300, 400]);
    const appendixBytes = new Uint8Array(await appendixPdf.save());

    const result = await compilePdfSheet(
      {
        ...BASE_SPEC,
        appendix: {
          title: "PHỤ LỤC: HÌNH ẢNH THIẾT KẾ DUYỆT MẪU",
          captionSpans: [{ text: "(Đính kèm theo báo giá)" }],
          imageUrl: "/api/sales/design-files/test.pdf",
        },
      },
      {
        ...loadTestOverrides(),
        appendixBytes,
        appendixExt: "pdf",
      },
    );

    const loaded = await PDFDocument.load(result.pdfBytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(3);
    expect(result.svgPages.length).toBe(loaded.getPageCount());
  });
});
