import { COMPANY } from "./print-model.ts";
import { escapeTypst } from "./typst-escape.ts";
import {
  compileTypstDocument,
  type CompiledTypstDocument,
  type TypstAppendixAsset,
  type TypstRuntimeOverrides,
} from "./typst-runtime.ts";

export type { CompiledTypstDocument, TypstRuntimeOverrides };

/** Supported paper orientations and page sizes for Vạn Phát sheets. */
export type PdfPageSetup = "a4-portrait" | "a5-landscape" | "a5-portrait";

/** Horizontal text alignment inside table cells. */
export type PdfAlign = "left" | "center" | "right";

export type PdfSheetFilenameKind =
  | "quotation"
  | "order"
  | "contract"
  | "production"
  | "payment_request"
  | "delivery"
  | "settlement"
  | "partner_statement"
  | "purchase"
  | "receipt"
  | "silk_job";

/** Formatted inline text run inside headers, captions, or subtitles. */
export type PdfRichSpan = {
  text: string;
  bold?: boolean | undefined;
  italic?: boolean | undefined;
  color?: string | undefined;
};

/** Single-string or multi-line structured content for a table body cell. */
export type PdfCellContent =
  | string
  | {
      title: string;
      lines?: string[] | undefined;
      mutedLines?: boolean | undefined;
    }
  | {
      text: string;
      bold?: boolean | undefined;
      muted?: boolean | undefined;
      color?: string | undefined;
    };

/** Metadata block rendered between the title and the main line-item table. */
export type PdfInfoBlock =
  | {
      kind: "quotation-intro";
      customerName: string;
      intro: string;
    }
  | {
      kind: "kv";
      columns?: 1 | 2 | undefined;
      rows: Array<{
        label: string;
        value: string;
        boldValue?: boolean | undefined;
      }>;
    }
  | {
      kind: "grid-4";
      rows: Array<
        | { label: string; value: string; span?: true | undefined }
        | { label: string; value: string; label2: string; value2: string }
      >;
    }
  | {
      kind: "parties-stacked";
      leftTitle: string;
      leftLines: Array<{ label: string; value: string }>;
      rightTitle: string;
      rightLines: Array<{ label: string; value: string }>;
    }
  | {
      kind: "customer-summary";
      customerLabel: string;
      customerName: string;
      customerLines: string[];
      summaryLabel: string;
      summaryRows: Array<{ label: string; value: string }>;
      dueLabel: string;
      dueValue: string;
      wordsLine: string;
    };

/** Per-sheet typography overrides. Absent fields fall back to the page-setup geometry and shared defaults. */
export type PdfTypographyOverrides = {
  baseSize?: string | undefined;
  titleSize?: string | undefined;
  metaSize?: string | undefined;
  leading?: string | undefined;
  spacing?: string | undefined;
  tableSize?: string | undefined;
  tableCellInset?: string | undefined;
  footerSize?: string | undefined;
  hintSize?: string | undefined;
  listSpacing?: string | undefined;
  pageMargin?: string | undefined;
};

/** Bullet item inside a notes, terms, or payment schedule section. */
export type PdfSectionItem = {
  boldPrefix?: string | undefined;
  text: string;
  italic?: boolean | undefined;
  secondLinePrefix?: string | undefined;
  secondLineText?: string | undefined;
};

/**
 * Shared Hướng A A4 reading geometry for external sheets: 11pt body, 10pt
 * table, 16pt title, 8.5pt footer and signature hints, 25mm left binding
 * margin, compact chrome, and 7pt clause gaps over 4.5pt leading.
 */
export const HUONG_A_A4_TYPOGRAPHY: PdfTypographyOverrides = {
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
};

/**
 * Shared Hướng A reading geometry for A5 landscape dispatch and warehouse
 * slips: 9.5pt body, 9pt table, 13.5pt title, 8pt footer and signature hints.
 * Page margins stay at the A5 landscape geometry; compact chrome keeps each
 * slip on exactly one page.
 */
export const HUONG_A_A5_TYPOGRAPHY: PdfTypographyOverrides = {
  baseSize: "9.5pt",
  titleSize: "13.5pt",
  metaSize: "9.5pt",
  leading: "4.5pt",
  spacing: "6pt",
  tableSize: "9pt",
  footerSize: "8pt",
  hintSize: "8pt",
  listSpacing: "6pt",
};

/** Section block rendered below the main table. */
export type PdfSectionBlock = {
  heading: string;
  underlineHeading?: boolean | undefined;
  uppercaseHeading?: boolean | undefined;
  items: PdfSectionItem[];
};

/** Signature column entry rendered in a non-breakable signature grid. */
export type PdfSignatureItem = {
  role: string;
  sub?: string | undefined;
  hint?: string | undefined;
};

/** Optional section heading printed above the main line-item table. */
export type PdfTableHeading = string;

/** Extra compact tables printed after the main table (e.g. a payment history). */
export type PdfExtraTable = {
  heading?: string | undefined;
  table: PdfSheetSpec["table"];
};

/** Warm callout box for notes that must stay visible but never alter totals. */
export type PdfNoteBox = {
  title: string;
  items: string[];
};

/** Inline confirmation strip with hollow checkboxes (e.g. buyer sign-off). */
export type PdfConfirmStrip = {
  intro: string;
  choices: string[];
  trailing: string;
};

/** Split header: compact company block left, title block right of a rule. */
export type PdfSplitHeader = {
  leftTitle: string;
  leftLines: string[];
};

/** Complete Typst sheet specification shared by all Vạn Phát print documents. */
export type PdfSheetSpec = {
  filename: string;
  pageSetup: PdfPageSetup;
  typography?: PdfTypographyOverrides | undefined;
  compactChrome?: boolean | undefined;
  justifySections?: boolean | undefined;
  title: string;
  subtitleSpans?: PdfRichSpan[] | undefined;
  showWatermark?: boolean | undefined;
  showLetterhead?: boolean | undefined;
  compactCompanyHeader?: string | undefined;
  infoBlocks?: PdfInfoBlock[] | undefined;
  table: {
    columns: Array<{ header: string; widthPct: number; align: PdfAlign }>;
    headerFill?: string | undefined;
    style?: "grid" | "ruled" | undefined;
    rows: PdfCellContent[][];
    tfootRows?:
      | Array<{
          label: string;
          value: string;
          values?:
            Array<{ text: string; accent?: boolean | undefined }> | undefined;
          highlightGrand?: boolean | undefined;
          plain?: boolean | undefined;
        }>
      | undefined;
  };
  wordsLine?:
    | {
        label?: string | undefined;
        text: string;
        boxed?: boolean | undefined;
      }
    | undefined;
  tableHeading?: PdfTableHeading | undefined;
  extraTables?: PdfExtraTable[] | undefined;
  titleAlign?: "center" | "split" | undefined;
  splitHeader?: PdfSplitHeader | undefined;
  noteBox?: PdfNoteBox | undefined;
  confirmStrip?: PdfConfirmStrip | undefined;
  italicNote?: string | undefined;
  workshopSteps?:
    | {
        heading: string;
        steps: readonly string[];
      }
    | undefined;
  sections?: PdfSectionBlock[] | undefined;
  debtSummary?:
    | Array<{
        label: string;
        value: string;
        boldValue?: boolean | undefined;
        suffix?: string | undefined;
      }>
    | undefined;
  bankBox?:
    | {
        heading: string;
        compact?: boolean | undefined;
        lines: Array<{
          label: string;
          value: string;
          suffix?: string | undefined;
        }>;
      }
    | undefined;
  signatures?:
    | {
        layout: "single-right" | "columns";
        items: PdfSignatureItem[];
        gapMm?: number | undefined;
      }
    | undefined;
  appendix?:
    | {
        title: string;
        captionSpans: PdfRichSpan[];
        imageUrl: string;
      }
    | undefined;
  productAppendices?:
    | Array<{
        name: string;
        code?: string | undefined;
        detail?: string | undefined;
        imageUrl: string;
      }>
    | undefined;
};

const FILENAME_SLUG: Record<PdfSheetFilenameKind, string> = {
  quotation: "bao-gia",
  order: "don-dat-hang",
  contract: "hop-dong-mua-ban",
  production: "lenh-san-xuat",
  payment_request: "thong-bao-thanh-toan",
  delivery: "phieu-xuat-kho",
  settlement: "bien-ban-doi-soat-cong-no",
  partner_statement: "doi-soat-cong-no",
  purchase: "don-mua-hang",
  receipt: "phieu-nhap-kho",
  silk_job: "phieu-giao-hang-gia-cong",
};

/** Return the normalized PDF download filename for a sheet kind and document code. */
export const pdfFilenameFor = (
  kind: PdfSheetFilenameKind,
  documentCode: string,
): string => {
  const safe = documentCode.replace(/[^A-Za-z0-9-]+/g, "-").replace(/-+/g, "-");
  return `${safe}-${FILENAME_SLUG[kind]}.pdf`;
};

type PageGeometry = {
  width: string;
  height: string;
  margin: string;
  baseSize: string;
  titleSize: string;
  metaSize: string;
  watermarkWidth: string;
  appendixMaxHeight: string;
};

const PAGE_GEOMETRY: Record<PdfPageSetup, PageGeometry> = {
  "a4-portrait": {
    width: "210mm",
    height: "297mm",
    margin: "(top: 14mm, right: 15mm, bottom: 15mm, left: 15mm)",
    baseSize: "9pt",
    titleSize: "16.5pt",
    metaSize: "9pt",
    watermarkWidth: "120mm",
    appendixMaxHeight: "228mm",
  },
  "a5-landscape": {
    width: "210mm",
    height: "148mm",
    margin: "(top: 6mm, right: 10mm, bottom: 10mm, left: 10mm)",
    baseSize: "8pt",
    titleSize: "12.5pt",
    metaSize: "8pt",
    watermarkWidth: "75mm",
    appendixMaxHeight: "100mm",
  },
  "a5-portrait": {
    width: "148mm",
    height: "210mm",
    margin: "(top: 8mm, right: 10mm, bottom: 12mm, left: 10mm)",
    baseSize: "8.5pt",
    titleSize: "12.5pt",
    metaSize: "8pt",
    watermarkWidth: "75mm",
    appendixMaxHeight: "150mm",
  },
};

function escapeTypstString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function renderLines(value: string): string {
  return value
    .split(/\r?\n/)
    .map((line) => escapeTypst(line))
    .join(" #linebreak() ");
}

function renderRichSpans(spans: PdfRichSpan[]): string {
  return spans
    .map((span) => {
      let node = renderLines(span.text);
      if (span.italic) node = `#emph[${node}]`;
      if (span.bold) node = `#strong[${node}]`;
      if (span.color) {
        node = `#text(fill: rgb("${escapeTypstString(span.color)}"))[${node}]`;
      }
      return node;
    })
    .join("");
}

function renderCell(cell: PdfCellContent): string {
  if (typeof cell === "string") {
    return `[${renderLines(cell)}]`;
  }
  if ("text" in cell) {
    if (cell.color !== undefined && cell.color !== "") {
      return `[#text(fill: rgb("${escapeTypstString(cell.color)}"), weight: "bold")[${renderLines(cell.text)}]]`;
    }
    let node = renderLines(cell.text);
    if (cell.bold === true) node = `#strong[${node}]`;
    if (cell.muted === true) {
      node = `#text(fill: rgb("#64748b"))[${node}]`;
    }
    return `[${node}]`;
  }
  const titleMarkup = `#strong[${renderLines(cell.title)}]`;
  if (!cell.lines || cell.lines.length === 0) {
    return `[${titleMarkup}]`;
  }
  const extra = cell.lines
    .map((line) =>
      cell.mutedLines === true
        ? `#text(size: 8.5pt, fill: rgb("#64748b"))[${renderLines(line)}]`
        : renderLines(line),
    )
    .join(" #linebreak() ");
  return `[${titleMarkup} #linebreak() ${extra}]`;
}

function renderLetterhead(compact?: boolean | undefined): string {
  if (compact === true) {
    return [
      "#table(",
      "  columns: (1fr, 22mm),",
      "  stroke: none,",
      "  inset: 0pt,",
      "  align: (left + bottom, right + bottom),",
      `  [#text(size: 10pt, weight: "bold", fill: rgb("#0b66c3"))[${escapeTypst(COMPANY.fullName)}]#linebreak()#text(size: 7.5pt, fill: rgb("#333333"))[#strong[MST:] ${escapeTypst(COMPANY.taxId)} • #strong[Hotline:] ${escapeTypst(COMPANY.hotline)} • #strong[Website:] ${escapeTypst(COMPANY.web)}#linebreak()#strong[Nhà máy:] ${escapeTypst(COMPANY.address)}]],`,
      '  [#image("/logo.svg", width: 20mm)],',
      ")",
      "#v(2pt)",
      '#line(length: 100%, stroke: 1pt + rgb("#0b66c3"))',
      "#v(5pt)",
    ].join("\n");
  }
  return [
    "#table(",
    "  columns: (1fr, 28mm),",
    "  stroke: none,",
    "  inset: 0pt,",
    "  align: (left + bottom, right + bottom),",
    `  [#text(size: 10.5pt, weight: "bold", fill: rgb("#0b66c3"))[${escapeTypst(COMPANY.fullName)}]#linebreak()#text(size: 8pt, fill: rgb("#333333"))[#strong[MST:] ${escapeTypst(COMPANY.taxId)} • #strong[Hotline:] ${escapeTypst(COMPANY.hotline)} • #strong[Website:] ${escapeTypst(COMPANY.web)}#linebreak()#strong[Nhà máy:] ${escapeTypst(COMPANY.address)}]],`,
    '  [#image("/logo.svg", width: 26mm)],',
    ")",
    "#v(3pt)",
    '#line(length: 100%, stroke: 1.5pt + rgb("#0b66c3"))',
    "#v(8pt)",
  ].join("\n");
}

function renderInfoBlock(block: PdfInfoBlock): string {
  if (block.kind === "quotation-intro") {
    return [
      `#text[#strong[Kính gửi:] #strong[${escapeTypst(block.customerName)}]]`,
      "#v(3pt)",
      `#emph[${renderLines(block.intro)}]`,
      "#v(5pt)",
    ].join("\n");
  }

  if (block.kind === "kv") {
    if (block.columns === 2) {
      const cells: string[] = [];
      for (let i = 0; i < block.rows.length; i += 2) {
        const left = block.rows[i];
        const right = block.rows[i + 1];
        if (left !== undefined) {
          cells.push(
            `[#text(fill: rgb("#555555"))[${escapeTypst(left.label)}]]`,
          );
          cells.push(
            left.boldValue
              ? `[#strong[${renderLines(left.value)}]]`
              : `[${renderLines(left.value)}]`,
          );
        }
        if (right !== undefined) {
          cells.push(
            `[#text(fill: rgb("#555555"))[${escapeTypst(right.label)}]]`,
          );
          cells.push(
            right.boldValue
              ? `[#strong[${renderLines(right.value)}]]`
              : `[${renderLines(right.value)}]`,
          );
        } else {
          cells.push("[]", "[]");
        }
      }
      return [
        "#table(",
        "  columns: (auto, 1fr, auto, 1fr),",
        "  stroke: none,",
        "  inset: (x: 3pt, y: 3pt),",
        ...cells.map((cell) => `  ${cell},`),
        ")",
        "#v(5pt)",
      ].join("\n");
    }
    const cells = block.rows.flatMap((row) => [
      `[#strong[${escapeTypst(row.label)}]]`,
      row.boldValue
        ? `[#strong[${renderLines(row.value)}]]`
        : `[${renderLines(row.value)}]`,
    ]);
    return [
      "#table(",
      "  columns: (auto, 1fr),",
      "  stroke: none,",
      "  inset: (x: 3pt, y: 3pt),",
      ...cells.map((cell) => `  ${cell},`),
      ")",
      "#v(5pt)",
    ].join("\n");
  }

  if (block.kind === "grid-4") {
    const cells: string[] = [];
    for (const row of block.rows) {
      if ("label2" in row) {
        cells.push(`[#strong[${escapeTypst(row.label)}]]`);
        cells.push(`[${renderLines(row.value)}]`);
        cells.push(`[#strong[${escapeTypst(row.label2)}]]`);
        cells.push(`[${renderLines(row.value2)}]`);
      } else {
        cells.push(`[#strong[${escapeTypst(row.label)}]]`);
        cells.push(`table.cell(colspan: 3)[${renderLines(row.value)}]`);
      }
    }
    return [
      "#table(",
      "  columns: (34mm, 1fr, 26mm, 1fr),",
      "  stroke: none,",
      "  inset: (x: 2pt, y: 3pt),",
      ...cells.map((cell) => `  ${cell},`),
      ")",
      "#v(5pt)",
    ].join("\n");
  }

  const formatPartyBox = (
    title: string,
    lines: Array<{ label: string; value: string }>,
  ): string => {
    const header = `#text(weight: "bold")[${escapeTypst(title)}]`;
    const cells = lines.flatMap((line) => [
      `[#strong[${escapeTypst(line.label)}]]`,
      `[${renderLines(line.value)}]`,
    ]);
    return [
      '#rect(stroke: 0.6pt + rgb("#333333"), inset: 6pt, width: 100%)[',
      `  ${header}`,
      "  #v(3pt)",
      "  #table(",
      "    columns: (auto, 1fr),",
      "    stroke: none,",
      "    inset: (x: 3pt, y: 2.5pt),",
      ...cells.map((cell) => `    ${cell},`),
      "  )",
      "]",
    ].join("\n");
  };
  if (block.kind === "customer-summary") {
    return renderCustomerSummary(block);
  }
  if (block.kind !== "parties-stacked") {
    return "";
  }
  return [
    formatPartyBox(block.leftTitle, block.leftLines),
    "#v(8pt)",
    formatPartyBox(block.rightTitle, block.rightLines),
    "#v(7pt)",
  ].join("\n");
}

function renderMainTable(
  tableSpec: PdfSheetSpec["table"],
  size?: string | undefined,
  cellInset?: string | undefined,
): string {
  const colWidths = tableSpec.columns
    .map((c) => `${String(c.widthPct)}%`)
    .join(", ");
  const colAligns = tableSpec.columns.map((c) => c.align).join(", ");
  const colCount = tableSpec.columns.length;
  const fillArg = tableSpec.headerFill
    ? `, fill: rgb("${escapeTypstString(tableSpec.headerFill)}")`
    : "";

  const bodyCells = tableSpec.rows.flatMap((row) =>
    row.map((cell) => renderCell(cell)),
  );

  const tfootValueCell = (
    text: string,
    align: string,
    accent: boolean | undefined,
  ): string =>
    accent === true
      ? `table.cell(align: ${align})[#text(fill: rgb("#c00"), weight: "bold")[${escapeTypst(text)}]]`
      : `table.cell(align: ${align})[#strong[${escapeTypst(text)}]]`;

  const tfootCells = (tableSpec.tfootRows ?? []).flatMap((foot) => {
    const extra = foot.values ?? [];
    const aligns =
      tableSpec.style === "ruled"
        ? tableSpec.columns.map((col) => col.align)
        : tableSpec.columns.map(() => "right" as const);
    const labelSpan = Math.max(1, colCount - 1 - extra.length);
    const labelCell =
      foot.plain === true
        ? `table.cell(colspan: ${String(labelSpan)}, align: right)[${escapeTypst(foot.label)}]`
        : `table.cell(colspan: ${String(labelSpan)}, align: right)[#strong[${escapeTypst(foot.label)}]]`;
    const valueCell = foot.highlightGrand
      ? `table.cell(align: right)[#text(fill: rgb("#c00"), weight: "bold")[${escapeTypst(foot.value)}]]`
      : foot.plain === true
        ? `table.cell(align: right)[${escapeTypst(foot.value)}]`
        : tfootValueCell(
            foot.value,
            aligns[colCount - 1 - extra.length] ?? "right",
            false,
          );
    return [
      labelCell,
      valueCell,
      ...extra.map((item, index) =>
        tfootValueCell(
          item.text,
          aligns[colCount - 1 - extra.length + 1 + index] ?? "right",
          item.accent,
        ),
      ),
    ];
  });

  const ruled = tableSpec.style === "ruled";
  const totalStart = tableSpec.rows.length + 1;
  const strokeArg = ruled
    ? [
        "  stroke: (x, y) => {",
        "    if y == 0 {",
        '      (top: 1.5pt + rgb("#0f172a"), bottom: 0.8pt + rgb("#94a3b8"))',
        "    } else if y >= " + `${String(totalStart)} {`,
        '      (top: 1.2pt + rgb("#0f172a"), bottom: 1.5pt + rgb("#0f172a"))',
        "    } else {",
        '      (bottom: 0.5pt + rgb("#e2e8f0"))',
        "    }",
        "  },",
        `  fill: (x, y) => if y >= ${String(totalStart)} { rgb("#fafafa") },`,
      ]
    : ['  stroke: 0.6pt + rgb("#222222"),'];
  const headerMarkup = ruled
    ? (header: string): string =>
        `#text(fill: rgb("#475569"), weight: "bold")[${renderLines(header)}]`
    : (header: string): string => `#strong[${renderLines(header)}]`;

  const headerCells = tableSpec.columns.map(
    (col) => `table.cell(align: center${fillArg})[${headerMarkup(col.header)}]`,
  );

  return [
    ...(size !== undefined ? [`#text(size: ${size})[`] : []),
    "#table(",
    `  columns: (${colWidths}),`,
    `  align: (${colAligns}),`,
    ...(ruled ? strokeArg : ['  stroke: 0.6pt + rgb("#222222"),']),
    `  inset: ${cellInset ?? (ruled ? "(x: 6pt, y: 6.5pt)" : "(x: 6pt, y: 5pt)")},`,
    "  table.header(",
    "    repeat: true,",
    ...headerCells.map((cell) => `    ${cell},`),
    "  ),",
    ...bodyCells.map((cell) => `  ${cell},`),
    ...tfootCells.map((cell) => `  ${cell},`),
    ")",
    ...(size !== undefined ? ["]"] : []),
    "#v(5pt)",
  ].join("\n");
}

function renderSplitHeader(
  title: string,
  subtitle: string,
  leftTitle: string,
  leftLines: string[],
): string {
  return [
    "#table(",
    "  columns: (1fr, 12pt, auto),",
    "  stroke: none,",
    "  inset: 0pt,",
    "  align: (left + top, left + top, right + top),",
    `  [#text(size: 10.5pt, weight: "bold", fill: rgb("#1d4ed8"))[${escapeTypst(leftTitle)}]#linebreak()#text(size: 8.5pt, fill: rgb("#64748b"))[${leftLines.map((line) => renderLines(line)).join(" #linebreak() ")}]],`,
    "  [],",
    `  [#align(right)[#text(size: 14.5pt, weight: "bold", fill: rgb("#0f172a"))[${escapeTypst(title)}]#linebreak()#text(size: 10pt, fill: rgb("#475569"))[${subtitle}]]],`,
    ")",
    "#v(3pt)",
    '#line(length: 100%, stroke: 1.5pt + rgb("#1e293b"))',
    "#v(6pt)",
  ].join("\n");
}

function renderCustomerSummary(
  block: Extract<PdfInfoBlock, { kind: "customer-summary" }>,
): string {
  const customerLines = block.customerLines
    .map((line) => renderLines(line))
    .join(" #linebreak() ");
  const summaryCells = block.summaryRows.flatMap((row) => [
    `[#text(size: 9pt, fill: rgb("#64748b"))[${escapeTypst(row.label)}]]`,
    `[#align(right)[#strong[${renderLines(row.value)}]]]`,
  ]);
  return [
    "#table(",
    "  columns: (1.05fr, 1.15fr),",
    "  stroke: none,",
    "  inset: 0pt,",
    "  align: (left + top, left + top),",
    "  [",
    `    #text(size: 9pt, fill: rgb("#64748b"), weight: "bold")[${escapeTypst(block.customerLabel)}]`,
    "    #v(2pt)",
    `    #text(size: 12pt, weight: "bold")[${renderLines(block.customerName)}]`,
    "    #v(2pt)",
    `    #text(size: 9.5pt, fill: rgb("#334155"))[${customerLines}]`,
    "  ],",
    '  [#block(fill: rgb("#f8fafc"), stroke: 0.75pt + rgb("#cbd5e1"), radius: 4pt, inset: 9pt)[',
    `    #text(size: 9pt, fill: rgb("#64748b"), weight: "bold")[${escapeTypst(block.summaryLabel)}]`,
    "    #v(3pt)",
    "    #table(",
    "      columns: (1fr, auto),",
    "      stroke: none,",
    "      inset: (x: 0pt, y: 2.5pt),",
    "      align: (left, right),",
    ...summaryCells.map((cell) => `      ${cell},`),
    "    )",
    '    #line(length: 100%, stroke: 0.5pt + rgb("#cbd5e1"))',
    "    #v(2pt)",
    `    #grid(columns: (1fr, auto), align: (left + horizon, right + horizon), [#strong[${escapeTypst(block.dueLabel)}]], [#text(size: 15pt, fill: rgb("#dc2626"), weight: "bold")[${renderLines(block.dueValue)}]])`,
    "    #v(1pt)",
    `    #align(right)[#text(size: 9pt, style: "italic", fill: rgb("#64748b"))[${escapeTypst(block.wordsLine)}]]`,
    "  ]],",
    ")",
    "#v(5pt)",
  ].join("\n");
}

function renderNoteBox(box: PdfNoteBox): string {
  return [
    '#block(fill: rgb("#fffbeb"), stroke: (left: 2.5pt + rgb("#d97706")), inset: 8pt, radius: 2pt)[',
    `  #strong[${escapeTypst(box.title)}]`,
    "  #v(2pt)",
    ...box.items.map((item) => `  ${renderLines(item)} #linebreak()`),
    "]",
    "#v(5pt)",
  ].join("\n");
}

function renderConfirmStrip(strip: PdfConfirmStrip): string {
  const box = '#box(width: 8pt, height: 8pt, stroke: 0.75pt + rgb("#222222"))';
  const spaced = strip.choices
    .map((choice) => `${box}#h(3pt)${escapeTypst(choice)}`)
    .join("#h(14pt)");
  const tail =
    strip.trailing === "" ? "" : `#h(6pt)${escapeTypst(strip.trailing)}`;
  return [
    '#block(stroke: 0.5pt + rgb("#e2e8f0"), inset: (x: 8pt, y: 6pt))[',
    `  ${escapeTypst(strip.intro)}#h(10pt)${spaced}${tail}`,
    "]",
    "#v(5pt)",
  ].join("\n");
}

function renderSectionBlock(
  section: PdfSectionBlock,
  listSpacing?: string | undefined,
  justify?: boolean | undefined,
): string {
  const headingText = section.uppercaseHeading
    ? section.heading.toUpperCase()
    : section.heading;
  let headingMarkup = `#strong[${escapeTypst(headingText)}]`;
  if (section.underlineHeading) headingMarkup = `#underline[${headingMarkup}]`;

  const itemsMarkup = section.items.map((item) => {
    const prefix = item.boldPrefix
      ? `#strong[${escapeTypst(item.boldPrefix)}] `
      : "";
    const mainText = item.italic
      ? `#emph[${renderLines(item.text)}]`
      : renderLines(item.text);
    const secondLine =
      item.secondLineText !== undefined
        ? ` #linebreak() ${item.secondLinePrefix ? `#strong[${escapeTypst(item.secondLinePrefix)}] ` : ""}${renderLines(item.secondLineText)}`
        : "";
    return `  [${prefix}${mainText}${secondLine}],`;
  });

  return [
    "#block(breakable: true)[",
    ...(justify === true ? ["  #set par(justify: true)"] : []),
    ...(section.heading ? [`  ${headingMarkup}`, "  #v(3pt)"] : []),
    "  #list(",
    "    marker: [•],",
    `    spacing: ${listSpacing ?? "4pt"},`,
    ...itemsMarkup,
    "  )",
    "]",
    "#v(6pt)",
  ].join("\n");
}

function renderSignatures(
  signatures: NonNullable<PdfSheetSpec["signatures"]>,
  hintSize?: string | undefined,
  preGap?: string | undefined,
): string {
  const gapMm = signatures.gapMm ?? 16;
  const hint = hintSize ?? "7.5pt";
  const formatItem = (item: PdfSignatureItem): string => {
    const parts = [`#strong[${renderLines(item.role)}]`];
    if (item.sub) parts.push(`#linebreak() #strong[${renderLines(item.sub)}]`);
    if (item.hint) {
      parts.push(
        `#linebreak() #text(size: ${hint}, style: "italic", fill: rgb("#555555"))[${renderLines(item.hint)}]`,
      );
    }
    parts.push(`#v(${String(gapMm)}mm)`);
    return `[${parts.join(" ")}]`;
  };

  if (signatures.layout === "single-right") {
    const first = signatures.items[0];
    if (first === undefined) return "";
    return [
      `#v(${preGap ?? "10pt"})`,
      "#block(breakable: false)[",
      "  #table(",
      "    columns: (1fr, 58mm),",
      "    stroke: none,",
      "    align: center,",
      `    [], ${formatItem(first)},`,
      "  )",
      "]",
    ].join("\n");
  }

  const cols = signatures.items.map(() => "1fr").join(", ");
  const cells = signatures.items.map(formatItem).join(", ");
  return [
    `#v(${preGap ?? "10pt"})`,
    "#block(breakable: false)[",
    "  #table(",
    `    columns: (${cols}),`,
    "    stroke: none,",
    "    align: center,",
    `    ${cells},`,
    "  )",
    "]",
  ].join("\n");
}

export function buildTypstDocument(
  spec: PdfSheetSpec,
  appendix: TypstAppendixAsset | null,
  extraByUrl?: Map<string, TypstAppendixAsset> | undefined,
): string {
  const geometry = PAGE_GEOMETRY[spec.pageSetup];
  const typo = spec.typography ?? {};
  const baseSize = typo.baseSize ?? geometry.baseSize;
  const titleSize = typo.titleSize ?? geometry.titleSize;
  const metaSize = typo.metaSize ?? geometry.metaSize;
  const parts: string[] = [];

  parts.push(`#set document(title: "${escapeTypstString(spec.title)}")`);
  parts.push("#set page(");
  parts.push(`  width: ${geometry.width},`);
  parts.push(`  height: ${geometry.height},`);
  parts.push(`  margin: ${typo.pageMargin ?? geometry.margin},`);
  if (spec.showWatermark) {
    parts.push(
      `  background: place(center + horizon, image("/watermark.svg", width: ${geometry.watermarkWidth})),`,
    );
  }
  parts.push("  footer: context {");
  parts.push("    let total = counter(page).final().first()");
  parts.push("    let current = counter(page).get().first()");
  parts.push(
    '    align(center)[#line(length: 100%, stroke: 0.5pt + rgb("#cccccc"))]',
  );
  parts.push(spec.compactChrome === true ? "    v(2pt)" : "    v(3pt)");
  parts.push(
    `    align(center, text(size: ${typo.footerSize ?? "7.5pt"}, fill: rgb("#737373"))[`,
  );
  parts.push(
    "      Vạn Phát • baobivanphat.com#if total > 1 [ • Trang #current/#total]",
  );
  parts.push("    ])");
  parts.push("  },");
  parts.push(")");
  parts.push(
    `#set text(font: "Be Vietnam Pro", lang: "vi", hyphenate: false, size: ${baseSize}, fill: rgb("#111111"))`,
  );
  parts.push(
    `#set par(leading: ${typo.leading ?? "4.5pt"}, spacing: ${typo.spacing ?? "6pt"})`,
  );
  parts.push("");

  if (spec.titleAlign === "split" && spec.splitHeader !== undefined) {
    parts.push(
      renderSplitHeader(
        spec.title,
        renderRichSpans(spec.subtitleSpans ?? []),
        spec.splitHeader.leftTitle,
        spec.splitHeader.leftLines,
      ),
    );
  } else {
    if (spec.showLetterhead) {
      parts.push(renderLetterhead(spec.compactChrome === true));
    } else if (spec.compactCompanyHeader) {
      parts.push(
        `#align(center, text(size: 10pt, weight: "bold", fill: rgb("#0b66c3"))[${escapeTypst(spec.compactCompanyHeader)}])`,
      );
      parts.push("#v(2pt)");
    }

    parts.push(
      `#align(center, text(size: ${titleSize}, weight: "bold", fill: rgb("#111111"))[${escapeTypst(spec.title)}])`,
    );
    if (spec.subtitleSpans && spec.subtitleSpans.length > 0) {
      parts.push(spec.compactChrome === true ? "#v(2pt)" : "#v(3pt)");
      parts.push(
        `#align(center, text(size: ${metaSize}, fill: rgb("#444444"))[${renderRichSpans(spec.subtitleSpans)}])`,
      );
    }
    parts.push(spec.compactChrome === true ? "#v(6pt)" : "#v(8pt)");
  }

  for (const block of spec.infoBlocks ?? []) {
    if (block.kind === "customer-summary") {
      parts.push(renderCustomerSummary(block));
    } else {
      parts.push(renderInfoBlock(block));
    }
  }

  if (spec.tableHeading !== undefined && spec.tableHeading !== "") {
    parts.push(`#strong[${escapeTypst(spec.tableHeading)}]`);
    parts.push("#v(3pt)");
  }

  parts.push(renderMainTable(spec.table, typo.tableSize, typo.tableCellInset));

  for (const extra of spec.extraTables ?? []) {
    if (extra.heading !== undefined && extra.heading !== "") {
      parts.push(`#strong[${escapeTypst(extra.heading)}]`);
      parts.push("#v(3pt)");
    }
    parts.push(
      renderMainTable(extra.table, typo.tableSize, typo.tableCellInset),
    );
  }

  if (spec.noteBox !== undefined && spec.noteBox.items.length > 0) {
    parts.push(renderNoteBox(spec.noteBox));
  }

  if (spec.wordsLine) {
    const labelPart =
      spec.wordsLine.label !== undefined
        ? `#strong[${escapeTypst(spec.wordsLine.label)}] `
        : "Bằng chữ: ";
    const content = `${labelPart}#emph[${escapeTypst(spec.wordsLine.text)}]`;
    if (spec.wordsLine.boxed) {
      parts.push(
        `#block(inset: (left: 7pt, top: 3pt, bottom: 3pt), stroke: (left: 2.5pt + rgb("#111111")))[${content}]`,
      );
    } else {
      parts.push(`#text[${content}]`);
    }
    parts.push("#v(5pt)");
  }

  if (spec.italicNote) {
    parts.push(`#emph[${escapeTypst(spec.italicNote)}]`);
    parts.push("#v(5pt)");
  }

  if (spec.workshopSteps) {
    const cols = spec.workshopSteps.steps.map(() => "1fr").join(", ");
    const headers = spec.workshopSteps.steps
      .map((step) => `[#strong[${escapeTypst(step)}]]`)
      .join(", ");
    const boxes = spec.workshopSteps.steps
      .map(
        () =>
          '[#box(width: 8pt, height: 8pt, stroke: 0.75pt + rgb("#222222"))]',
      )
      .join(", ");
    parts.push("#block(breakable: false)[");
    parts.push(`  #strong[${escapeTypst(spec.workshopSteps.heading)}]`);
    parts.push("  #v(3pt)");
    parts.push("  #table(");
    parts.push(`    columns: (${cols}),`);
    parts.push('    stroke: 0.6pt + rgb("#222222"),');
    parts.push("    inset: 5pt,");
    parts.push("    align: center,");
    parts.push(`    ${headers},`);
    parts.push(`    ${boxes},`);
    parts.push("  )");
    parts.push("]");
    parts.push("#v(5pt)");
  }

  for (const section of spec.sections ?? []) {
    parts.push(
      renderSectionBlock(
        section,
        typo.listSpacing,
        spec.justifySections === true,
      ),
    );
  }

  if (spec.debtSummary && spec.debtSummary.length > 0) {
    const cells = spec.debtSummary.flatMap((row) => [
      `[#strong[${escapeTypst(row.label)}]]`,
      `[${row.boldValue ? `#strong[${escapeTypst(row.value)}]` : escapeTypst(row.value)}${row.suffix ? ` ${escapeTypst(row.suffix)}` : ""}]`,
    ]);
    parts.push("#table(");
    parts.push("  columns: (auto, 1fr),");
    parts.push("  stroke: none,");
    parts.push("  inset: (x: 3pt, y: 3pt),");
    for (const cell of cells) parts.push(`  ${cell},`);
    parts.push(")");
    parts.push("#v(5pt)");
  }

  if (spec.bankBox) {
    if (spec.bankBox.compact === true) {
      const inline = spec.bankBox.lines
        .map(
          (line) =>
            `${escapeTypst(line.label)} ${escapeTypst(line.value)}${line.suffix ? escapeTypst(line.suffix) : ""}`,
        )
        .join(" · ");
      parts.push("#v(2pt)");
      parts.push(
        `#text(size: 9.5pt)[#strong[${escapeTypst(spec.bankBox.heading)}] ${inline}]`,
      );
      parts.push("#v(5pt)");
    } else {
      const listItems = spec.bankBox.lines.map(
        (line) =>
          `  [#strong[${escapeTypst(line.label)}] ${escapeTypst(line.value)}${line.suffix ? escapeTypst(line.suffix) : ""}],`,
      );
      parts.push("#block(breakable: false)[");
      parts.push(`  #underline[#strong[${escapeTypst(spec.bankBox.heading)}]]`);
      parts.push("  #v(3pt)");
      parts.push("  #list(");
      parts.push("    marker: [•],");
      parts.push("    spacing: 4pt,");
      for (const item of listItems) parts.push(item);
      parts.push("  )");
      parts.push("]");
      parts.push("#v(6pt)");
    }
  }

  if (spec.confirmStrip !== undefined && spec.confirmStrip.choices.length > 0) {
    parts.push(renderConfirmStrip(spec.confirmStrip));
  }

  if (spec.signatures) {
    parts.push(
      renderSignatures(
        spec.signatures,
        typo.hintSize,
        spec.compactChrome === true ? "6pt" : undefined,
      ),
    );
  }

  if (spec.appendix !== undefined && appendix !== null) {
    const isPdf = appendix.virtualPath.endsWith(".pdf");
    for (let page = 1; page <= appendix.pageCount; page += 1) {
      parts.push("#pagebreak()");
      parts.push(
        `#align(center, text(size: ${titleSize}, weight: "bold")[${escapeTypst(spec.appendix.title)}])`,
      );
      parts.push("#v(2pt)");
      const pageSuffix =
        appendix.pageCount > 1
          ? ` — Trang ${String(page)}/${String(appendix.pageCount)}`
          : "";
      parts.push(
        `#align(center, text(size: ${metaSize}, fill: rgb("#555555"))[${renderRichSpans(spec.appendix.captionSpans)}${escapeTypst(pageSuffix)}])`,
      );
      parts.push("#v(3pt)");
      parts.push('#line(length: 100%, stroke: 1.5pt + rgb("#111111"))');
      parts.push("#v(6pt)");
      if (isPdf) {
        parts.push(
          `#align(center, image("${appendix.virtualPath}", page: ${String(page)}, width: 100%, height: ${geometry.appendixMaxHeight}, fit: "contain"))`,
        );
      } else {
        parts.push(
          `#align(center, image("${appendix.virtualPath}", width: 100%, height: ${geometry.appendixMaxHeight}, fit: "contain"))`,
        );
      }
    }
  }

  if (spec.productAppendices !== undefined && extraByUrl !== undefined) {
    const total = spec.productAppendices.length;
    spec.productAppendices.forEach((item, index) => {
      const asset = extraByUrl.get(item.imageUrl);
      if (asset === undefined) return;
      const isPdf = asset.virtualPath.endsWith(".pdf");
      for (let page = 1; page <= asset.pageCount; page += 1) {
        parts.push("#pagebreak()");
        parts.push(
          `#align(center, text(size: ${titleSize}, weight: "bold")[${escapeTypst("PHỤ LỤC: HÌNH ẢNH SẢN PHẨM")}])`,
        );
        parts.push("#v(3pt)");
        const positionSuffix =
          total > 1 ? ` — Sản phẩm ${String(index + 1)}/${String(total)}` : "";
        parts.push(
          `#align(center, text(size: ${metaSize}, fill: rgb("#555555"))[${renderRichSpans(spec.subtitleSpans ?? [])}${escapeTypst(positionSuffix)}])`,
        );
        parts.push("#v(3pt)");
        parts.push(
          `#align(left, text(size: ${baseSize})[#strong[Tên sản phẩm:] ${renderLines(item.name)}${item.code !== undefined ? ` #linebreak() #strong[Mã hàng:] ${renderLines(item.code)}` : ""}${item.detail !== undefined ? ` #linebreak() #strong[Quy cách:] ${renderLines(item.detail)}` : ""}])`,
        );
        parts.push("#v(3pt)");
        parts.push('#line(length: 100%, stroke: 1.5pt + rgb("#111111"))');
        parts.push("#v(6pt)");
        if (isPdf) {
          parts.push(
            `#align(center, image("${asset.virtualPath}", page: ${String(page)}, width: 100%, height: ${geometry.appendixMaxHeight}, fit: "contain"))`,
          );
        } else {
          parts.push(
            `#align(center, image("${asset.virtualPath}", width: 100%, height: ${geometry.appendixMaxHeight}, fit: "contain"))`,
          );
        }
      }
    });
  }

  return parts.join("\n");
}

export function compilePdfSheet(
  spec: PdfSheetSpec,
  overrides?: TypstRuntimeOverrides,
): Promise<CompiledTypstDocument> {
  return compileTypstDocument(
    {
      appendixUrl: spec.appendix?.imageUrl,
      extraAppendixUrls: (spec.productAppendices ?? []).map(
        (item) => item.imageUrl,
      ),
      buildSource: (appendix, extraByUrl) =>
        buildTypstDocument(spec, appendix, extraByUrl),
    },
    overrides,
  );
}

let lastObjectUrl: string | null = null;
let downloadPageHideWired = false;

/** Trigger a browser download of compiled PDF bytes using a managed Blob URL. */
export function downloadPdfBytes(bytes: Uint8Array, filename: string): void {
  if (typeof document === "undefined") return;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: "application/pdf" });
  if (lastObjectUrl !== null) URL.revokeObjectURL(lastObjectUrl);
  const url = URL.createObjectURL(blob);
  lastObjectUrl = url;

  if (!downloadPageHideWired && typeof window !== "undefined") {
    downloadPageHideWired = true;
    window.addEventListener("pagehide", () => {
      if (lastObjectUrl !== null) {
        URL.revokeObjectURL(lastObjectUrl);
        lastObjectUrl = null;
      }
    });
  }

  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

let activePrintIframe: HTMLIFrameElement | null = null;
let printPageHideWired = false;

function cleanupPrintIframe(): void {
  if (activePrintIframe !== null) {
    activePrintIframe.remove();
    activePrintIframe = null;
  }
}

function pageSizeRule(pageSetup: PdfPageSetup): string {
  if (pageSetup === "a5-landscape") return "A5 landscape";
  if (pageSetup === "a5-portrait") return "A5 portrait";
  return "A4 portrait";
}

/** Print compiled Typst SVG pages through a same-origin hidden iframe cleaned up on afterprint/pagehide. */
export function printSvgPages(
  svgPages: string[],
  pageSetup: PdfPageSetup,
): void {
  if (typeof document === "undefined" || svgPages.length === 0) return;

  cleanupPrintIframe();
  if (!printPageHideWired && typeof window !== "undefined") {
    printPageHideWired = true;
    window.addEventListener("pagehide", cleanupPrintIframe);
  }

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.visibility = "hidden";
  activePrintIframe = iframe;
  document.body.appendChild(iframe);

  const cleanupThis = (): void => {
    if (activePrintIframe === iframe) activePrintIframe = null;
    iframe.remove();
  };

  try {
    const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
    const win = iframe.contentWindow;
    if (!doc || !win) {
      cleanupThis();
      window.print();
      return;
    }

    let triggered = false;
    const trigger = (): void => {
      if (triggered) return;
      triggered = true;
      win.focus();
      win.print();
    };

    win.addEventListener("afterprint", cleanupThis, { once: true });
    iframe.addEventListener("load", trigger, { once: true });

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>@page { size: ${pageSizeRule(pageSetup)}; margin: 0; } html, body { margin: 0; padding: 0; background: #fff; } .typst-print-page { width: 100%; page-break-after: always; break-after: page; } .typst-print-page:last-child { page-break-after: avoid; break-after: avoid; } .typst-print-page > svg { display: block; width: 100%; height: auto; }</style></head><body>${svgPages.map((svg) => `<div class="typst-print-page">${svg}</div>`).join("")}</body></html>`;
    doc.open();
    doc.write(html);
    doc.close();
    if (doc.readyState === "complete") trigger();
  } catch {
    cleanupThis();
    window.print();
  }
}
