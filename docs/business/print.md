# Print specification (paper documents)

Owns the printable paper documents wired into `baobivanphat-v3` drawers: which
templates exist, what data each one renders, and where every printed number
and sentence comes from. Golden rule: export ONLY external-facing documents sent to
customers or suppliers. Internal-only sheets stay unexposed.

## 1. Template inventory (9 sheets, single-source Typst engine)

All nine sheets below are rendered from one shared Typst WASM (`0.7.0`)
specification so the in-app preview, browser print dialog, and downloaded
`.pdf` share identical layout and numbers. The engine and preview modal live
in `src/modules/platform/views/print/` (`pdf-export.ts`, `typst-runtime.ts`,
`PdfPreviewModal.tsx`, `print-model.ts`); sales, quotation and `PX` specs live
in `src/modules/sales/views/sales-pdf-model.ts`; purchase, silk-job and `PN`
specs live in `src/modules/purchase/views/purchase-pdf-model.ts`; the
partner-level statement spec lives in
`src/modules/money/views/partner-debt-pdf-model.ts`.

| #   | Sheet                                       | Paper        | v3 home                                                                     | Money source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| :-- | :------------------------------------------ | :----------- | :-------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Báo giá                                     | A4 portrait  | Xin giá view drawer (`Xuất / In PDF`, priced/converted only)                | Quotation rows (`lineGoodsFromMicros(quantityMicros, unit_price)`) + `toolAmount`, fixed 8% VAT; single artwork appendix when the request carries a design file                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2   | Đơn đặt hàng                                | A4 portrait  | Đơn hàng view drawer (default `Xuất / In PDF`)                              | Server `orderTotal`; rows = booked lines (`lineGoodsFromMicros`) + tool rows, VAT derived; one appendix page per pictured line                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 3   | Hợp đồng mua bán                            | A4 portrait  | Đơn hàng view drawer (`Mẫu in` picker + `Xuất / In PDF`)                    | Same booked totals as Đơn đặt hàng; one appendix page per pictured line                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 4   | Thông báo thanh toán                        | A4 portrait  | Đơn hàng view drawer (`Mẫu in` picker + `Xuất / In PDF`)                    | Server `settlementTotal`; 5-column rows (unit merged into `Số lượng`, e.g. `2.100 túi`) with domain `lineAmount` (settled) + tool rows, VAT derived; the table tfoot carries the full deduction chain with plain intermediate rows down to bold red `SỐ TIỀN CẦN THANH TOÁN` (`orderReceivable`) with boxed `Bằng chữ`; no standalone debt block, no product appendix                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 5   | Đơn mua hàng                                | A4 portrait  | Mua hàng — PO view drawer (`Xuất / In PDF`)                                 | Stored `subtotal` / `vat` / `amount` in the table tfoot (`TỔNG GIÁ TRỊ ĐƠN MUA`, plain intermediate rows) with boxed `Bằng chữ`; 5-column lines (unit merged into `Số lượng`, headers carry `(VNĐ)` so cells carry no `đ`); delivery to the Vạn Phát factory (top block only); film-supply orders (`Mua theo đơn`) append one appendix page per pictured line, stock-supply orders (`Mua vật tư kho`) append none                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 6   | Phiếu giao hàng gia công                    | A5 landscape | Mua hàng — Gia công in lụa view drawer (`Xuất / In PDF`)                    | `IN` code, supplier, order code, product + `materialSpec`, `túi` / `kg`, `sent` quantity only; zero money ([supply.md §3.1](supply.md#31-lifecycle-mixed-dispatch--product-catalog-silk-pricing)); artwork appendix when sales-line artwork exists                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 7   | Phiếu xuất kho                              | A5 landscape | Giao hàng — `PX` note drawer (`Xuất / In PDF`)                              | `PX` actual delivered lines and quantities; no money                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 8   | Phiếu nhập kho                              | A5 landscape | Mua hàng — PO drawer, one `In phiếu nhập` button per posted `PN` receipt    | `PN` actual received lines and quantities; no money                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 9   | Biên bản đối soát công nợ (theo khách hàng) | A4 portrait  | Tài chính — `Phải thu` per-customer `In` button (`Tải PDF` / `In` / `Đóng`) | One section per open order (`state === 'sale' && orderReceivable > 0`, oldest-first) inside ONE goods table: light order divider rows (`Đơn hàng <code>`, per-order VAT-inclusive total), settled product lines (settled quantity + unit, unit price, domain `lineAmount`), approved order/tool charges (draft excluded), one 3-row grand footer (pre-VAT sum, VAT 8% derived as `totalBilled − subtotal`, neutral bold `Tổng phát sinh` = server `totalBilled`); ONE compact payment table (posted `receive` / `customer_refund` installments, refunds signed negative; omitted when empty) with neutral `Tổng đã thanh toán` = server `totalPaid`; ONE settlement strip (`Tổng phát sinh` / `Đã thu` / red bold `CÒN PHẢI THU` = server `receivable`, the only red number); boxed `Bằng chữ`, unallocated-receipt / overpayment note box (never deducted), compact Sacombank line, `ĐẠI DIỆN BÊN BÁN` / `ĐẠI DIỆN BÊN MUA` signatures |

Internal-only sheets are not exported from any drawer: `Lệnh sản xuất`
kept in code for workshop use but removed from the order picker,
per-order `Biên bản đối soát công nợ` kept in code but out of scope for the
export buttons, and `Phiếu thu` / `Phiếu chi` have no paper form (§4).

No sheet recomputes money from displayed floats: booked and settled sheets
take the grand from the server-owned view field (`orderTotal` /
`settlementTotal`) and derive VAT as `grand − subtotal`, where the subtotal is
the exact sum of the printed rows (per-line micros amounts and tool rows).
Quotation sheets compute from the same micros arithmetic as the domain
(`lineGoodsFromMicros`); the cylinder fee prints as its own
"Trục in ống đồng N màu" row (v1 parity) so rows always sum to the subtotal.
Sheet 6 (`Phiếu giao hàng gia công`) is strictly a dispatch slip on A5 landscape
and never prints unit prices, line amounts, or payables. Sheets 7 and 8
(`Phiếu xuất kho`, `Phiếu nhập kho`) print only the note's actual
delivered/received lines and quantities, never prices or payables.
Covered by `src/modules/sales/views/sales-pdf-model.test.ts`,
`src/modules/purchase/views/purchase-pdf-model.test.ts`,
`src/modules/platform/views/print/pdf-export.test.ts`,
`src/modules/money/service/partner-statement.test.ts`,
`src/modules/money/views/partner-debt-pdf-model.test.ts`,
`tests/e2e/print-sheets.spec.ts`, and
`tests/e2e/partner-debt-statement.spec.ts`.

## 2. Business-rule reconciliation

`docs/business/` defines the VAT rate, the payment gates and the debt model;
the paper wording itself comes from v1 owner-approved copy.

- VAT is the fixed statutory 8% ([money.md §1.1](money.md),
  [supply.md §1.1](supply.md), `vatRate: 8` on every order view). The printed
  `VAT 8%` label follows it; the rate is not an input on any sheet.
- Payment schedules follow [flow.md §1–§2](flow.md): custom groups
  (`laminated_pouch`, `laminated_roll`) print the 50% + 100% trục schedule,
  bulk groups (`tui_ngcs`, `single_film_pouch`) the 50/50 schedule.
- Debt blocks (`Đã thu` / `Còn phải thu`) read the receivable model in
  [money.md §1.5](money.md) and [flow.md §2.4](flow.md); the partner-level
  statement (sheet 9) prints every open order of one customer in one goods
  table with divider rows, one payment history table, and one settlement
  strip whose red `CÒN PHẢI THU` is the only red number, stating unallocated
  receipts / overpayments in a separate note instead of deducting them
  ([money.md §1.6](money.md)). The Thông báo
  thanh toán carries the same deduction inside its table tfoot
  (`Đã thanh toán / đặt cọc` → `SỐ TIỀN CẦN THANH TOÁN`, no standalone block).
- Silk-print dispatch slip follows [supply.md §3.1](supply.md#31-lifecycle-mixed-dispatch--product-catalog-silk-pricing):
  one `IN` job prints on A5 landscape with order code, customer name, product
  name + `materialSpec`, unit (`túi` / `kg`), `sent` quantity, and deliverer /
  supplier signature columns, omitting all prices and payable amounts.

## 3. Fields v1 prints that v3 does not carry (Sếp to verify)

These values are owner-approved v1 copy, NOT rules in `docs/business/`.
The port omits what v3 cannot supply and never invents it.

- Company block: `CÔNG TY TNHH SẢN XUẤT THƯƠNG MẠI BAO BÌ VẠN PHÁT`,
  MST `0314587660`, hotline `0941.201.949`, `baobivanphat.com`,
  factory `336 Đoàn Nguyễn Tuấn, Xã Hưng Long, TP. Hồ Chí Minh`,
  representative `DOÃN THỊ TƯỜNG LAM – Giám Đốc`.
- Bank: Sacombank `060158384267`, CN Bình Chánh, owner as above.
- Customer tax code, phone and delivery address: Đơn đặt hàng and Hợp đồng
  mua bán print them from the order view (`customer.taxCode` /
  `contactPhone` / `shippingAddress`, carried from the catalog partner, "—"
  when empty), matching v1. The Báo giá sheet prints the customer name only,
  matching v1 (its template has no tax/phone/address block).
- Hợp đồng mua bán renders the parties stacked full-width (BÊN A (BÊN BÁN)
  above BÊN B (BÊN MUA), 4 balanced rows each); the bank account appears only
  once, in the payment terms, not in Bên A. Table VAT row reads
  `Thuế GTGT (8%):`; signatures read `ĐẠI DIỆN BÊN A` / `ĐẠI DIỆN BÊN B`.
- The five A4 external sheets (Báo giá, Đơn đặt hàng, Hợp đồng mua bán,
  Thông báo thanh toán, Đơn mua hàng) share the Hướng A reading size
  (`HUONG_A_A4_TYPOGRAPHY`): `Be Vietnam Pro` 11pt body / 10pt table / 16pt
  bold title / 8.5pt footer and signature hints, margins top 12mm / bottom
  12mm / left 25mm (binding) / right 15mm, 4.5pt leading with 7pt gaps,
  justified clause text, compact letterhead/footer chrome, and 28mm stamp
  space. Tolerance reads `±20%` (cho phép thiếu hoặc vượt) with settlement by
  actual completed quantity via Thông báo thanh toán; working days read
  `trừ Thứ 7, Chủ nhật, ngày lễ`. The bank block reads
  `Tài khoản nhận thanh toán: 060158384267 – Sacombank CN Bình Chánh, TP.HCM`
  with `Chủ tài khoản: CÔNG TY TNHH TM SX BAO BÌ VẠN PHÁT`; the
  `Tài khoản thụ hưởng` / `Tên người thụ hưởng` and `STK` / `Chủ TK`
  variants are gone.
- The three A5 landscape slips (Phiếu giao hàng gia công, Phiếu xuất kho,
  Phiếu nhập kho) share `HUONG_A_A5_TYPOGRAPHY`: 9.5pt body / 9pt table /
  13.5pt title / 8pt footer and signature hints with compact chrome, so each
  slip stays on exactly one A5 landscape page. Signature headings are
  uppercase (`NGƯỜI GIAO HÀNG` / `NHÀ CUNG CẤP` on the silk-job slip) with
  `(Ký, ghi rõ họ tên)` hints; the silk-job subtitle reads `Mã phiếu:` /
  `Ngày giao:` to match the sheet title. Phiếu xuất kho drops the hardcoded
  `Đủ chuẩn` filler column (note lines carry no per-line note) and prints
  four columns: STT / name / ĐVT / actual delivered quantity.
- Warehouse line on Phiếu xuất kho (`Kho Bình Chánh — 336 …`) is v1 copy.
- Phiếu xuất kho prints the customer name joined from its sales order and the
  `PX` actual delivered lines; Phiếu nhập kho prints the supplier name from its
  purchase order and the `PN` actual received lines.

## 4. Known gaps (not ported, no v3 data or no matching module yet)

- Phiếu thu / Phiếu chi (`PT` / `PC` per Thông tư 99/2025/TT-BTC): v3 money
  vouchers have no paper form yet.
- Production work-order (`SX`) level sheets: v1 station sheets are
  order-level; v3 `SX` documents have no paper form yet, and the owner
  confirmed the two production orders need no printout.
- Design appendix rides on `design-file-*` keys and legacy `design/` paths
  only; other image keys print no appendix page.

## 5. Unified preview, print & PDF export (Typst WASM 0.7.0)

Every printable drawer exposes a single `Xuất / In PDF` button
(`data-testid="drawer-print-preview"`, shortcut `Ctrl+P` / `Cmd+P`), which opens
the full-screen in-app `PdfPreviewModal` (`data-testid="pdf-preview-modal"`):

- **In-app vector preview:** Typst compiles the `PdfSheetSpec` once in the
  browser into both vector PDF bytes and standalone per-page `<svg>` frames
  (`data-testid="pdf-preview-page"`). Pressing `Escape` closes the preview modal
  and leaves the underlying drawer open.
- **Tải PDF (`data-testid="pdf-preview-download"`):** Saves the compiled vector
  `.pdf` (`%PDF-1.7`) with coded ASCII filenames:
  `BG-<…>-bao-gia.pdf`, `DH-<…>-don-dat-hang.pdf`,
  `DH-<…>-don-dat-hang.pdf`,
  `DH-<…>-hop-dong-mua-ban.pdf`, `DH-<…>-thong-bao-thanh-toan.pdf`,
  `PO-<…>-don-mua-hang.pdf`, `IN-<…>-phieu-giao-hang-gia-cong.pdf`,
  `PX-<…>-phieu-xuat-kho.pdf`, `PN-<…>-phieu-nhap-kho.pdf`,
  `DT-<…>-doi-soat-cong-no.pdf`.
- **In (`data-testid="pdf-preview-print"`, shortcut `Ctrl+P`):** Prints the
  compiled SVG pages through an isolated same-origin hidden iframe with explicit
  `@page { size: A4 portrait | A5 landscape; margin: 0; }` rules.
- **Typography, vector art & appendices:** Embeds regular, true italic, and bold
  `Be Vietnam Pro` TTF fonts (`public/fonts/be-vietnam-pro-{400,400-italic,700}.ttf`),
  renders the letterhead logo and watermark directly from vector SVG
  (`public/brand/logo-vanphat-mark.svg`), and appends design artwork pages for
  `PNG`, `JPG`, `WebP` (transcoded in-browser to PNG), and multi-page `PDF`
  files (up to 10 pages).

All WASM binaries, fonts, and JS wrappers lazy-load on the first preview open,
keeping the initial SPA entry chunk small, `0 ms` Worker CPU, and `$0` runtime
cost. Covered by `src/modules/platform/views/print/pdf-export.test.ts`,
`src/modules/sales/views/sales-pdf-model.test.ts`,
`src/modules/purchase/views/purchase-pdf-model.test.ts`,
`src/modules/money/views/partner-debt-pdf-model.test.ts`,
`tests/e2e/print-sheets.spec.ts` (incl. the `PX`/`PN` steps),
`tests/e2e/partner-debt-statement.spec.ts`,
`tests/e2e/pdf-download.spec.ts`, `tests/e2e/purchase.spec.ts`, and
`tests/e2e/order-pdf-polish-proof.spec.ts` (appendix title visibility).
