# V3 glossary

One concept, one English code, one Vietnamese label. Backend and agent text use the code. The UI shows the label.

A row is the only place a name is decided.
Every label row follows §0, which is what makes this file the machine-readable source of the UI text.

Read this file before naming anything. Do not invent a second label for a concept that already has a row.

`Status` means:

| Status    | Meaning                                        |
| :-------- | :--------------------------------------------- |
| `settled` | decided and usable                             |
| `pending` | needs an operator decision before code uses it |

## 0. How a label is declared

A label row is the only place a printed Vietnamese string is decided. A row in a table whose header
carries a `Code` cell and a `Label` cell declares one label.

- The code cell is `namespace/code`, lower snake case on both sides. A bare code is never a key,
  because `sales` is a role, a screen, and a work order origin at once.
- The label cell is the exact text the UI prints, with no leading or trailing space. `—` means the
  concept has no printed text and produces no label.
- The label cell carries a unit inside the text, as in `Bước cắt (mm)`. No view appends a unit.
- One code, one row. One text, one spelling. Two keys share one text only when the share is obvious
  in this file; a second spelling of the same concept is a defect.

The UI text lives in plain TypeScript in `src/labels/labels.ts`, and a view reads it through
`src/labels/index.ts`. `scripts/gen-labels.mjs` generates that file from this one, `pnpm labels`
writes it, and `pnpm check` fails when the two differ. No view holds a Vietnamese label of its own,
and no service sends one.

### 0.1 Namespaces

One row per namespace. `shipped` means the app renders it today; `planned` means the vocabulary is
settled for an upcoming screen.

| Namespace              | Names                                   | Why it is its own namespace                                  | Status  |
| :--------------------- | :-------------------------------------- | :----------------------------------------------------------- | :------ |
| `account`              | bank and cash accounts                  | §10                                                          | shipped |
| `accounting_unit`      | accounting units and their results      | §22                                                          | shipped |
| `action`               | buttons and links                       | §10, §18, §19, §20, §23, §28                                 | shipped |
| `cash_category`        | voucher categories                      | §10                                                          | shipped |
| `cash_kind`            | receipt and payment voucher kinds       | §10                                                          | shipped |
| `cash_voucher_state`   | cash voucher states                     | §2.3                                                         | shipped |
| `closure`              | pouch closure values                    | §6                                                           | shipped |
| `code_pattern`         | document and master code patterns       | §15                                                          | planned |
| `colour`               | stocked colours                         | §3                                                           | shipped |
| `delivery_state`       | delivery states                         | §2.3                                                         | shipped |
| `delivery_block`       | delivery readiness values               | §4.1 of [flow.md](flow.md); a candidate chip, not a refusal  | shipped |
| `empty`                | the empty state of a list screen        | §13; one sentence serves every list screen                   | shipped |
| `employee_status`      | employee statuses                       | §28                                                          | shipped |
| `entity`               | documents, masters, and their lines     | A document label is `Đơn                                     | Phiếu   | Lệnh` plus its object (§2.4) | shipped |
| `error`                | system refusal codes                    | §25                                                          | shipped |
| `feature`              | pouch feature values                    | §6                                                           | shipped |
| `field`                | form field labels                       | §2.1, §3, §7, §8, §10, §13, §20, §21, §24, §27               | shipped |
| `handle_type`          | pouch handle values                     | §6                                                           | shipped |
| `job_card_state`       | job card states                         | §2.3                                                         | shipped |
| `invoice`              | issued and received invoice status      | §10                                                          | shipped |
| `location`             | cylinder locations                      | §12                                                          | shipped |
| `mobile`               | mobile shell and floor labels           | §32; phone-only shell, Director approval, and floor actions  | shipped |
| `material_group`       | material groups                         | §24                                                          | shipped |
| `money`                | computed order amounts                  | §10                                                          | shipped |
| `order_type`           | order types                             | §8                                                           | shipped |
| `partner_role`         | a partner that holds both roles         | §20                                                          | shipped |
| `partner_status`       | partner statuses                        | §20                                                          | shipped |
| `payment_mode`         | prepaid, postpaid, and credit           | §11                                                          | shipped |
| `chemical_kind`        | chemical material kinds                 | §24                                                          | shipped |
| `accessory_kind`       | accessory material kinds                | §24                                                          | shipped |
| `packaging_kind`       | packaging material kinds                | §24                                                          | shipped |
| `scrap_kind`           | scrap material kinds                    | §24                                                          | shipped |
| `pouch_style`          | pouch styles                            | §5                                                           | shipped |
| `print_job_state`      | print job states                        | §2.3                                                         | shipped |
| `print_type`           | print types                             | §7                                                           | shipped |
| `product_group`        | the four product groups                 | §3                                                           | shipped |
| `product_group_unit`   | the counting unit of each product group | §3; the printed word differs per group                       | shipped |
| `production_badge`     | stage card badges and row titles        | §29; the board's cards, not a document state                 | shipped |
| `purchase_order_state` | purchase order states                   | §2.3                                                         | shipped |
| `quotation_state`      | quotation states                        | §2.1                                                         | shipped |
| `quote_exception`      | quotation quick-exception chips         | §30                                                          | shipped |
| `receipt_state`        | receipt states                          | §2.3                                                         | shipped |
| `refusal`              | refusal and status messages             | §18, §23, §28                                                | shipped |
| `return_reason`        | return reasons                          | §2.5                                                         | shipped |
| `role`                 | employee roles                          | §13                                                          | shipped |
| `route`                | laminated pouch routes                  | §3                                                           | shipped |
| `sales_order_state`    | order states                            | §2.2, prefixed because `draft` and `cancel` are shared words | shipped |
| `sales_face`           | sales order faces                       | §2.2b                                                        | shipped |
| `sales_tab`            | sales order list tabs                   | §2.2b                                                        | shipped |
| `screen`               | screens                                 | §13; `sales` is a role and a screen                          | shipped |
| `seal_type`            | pouch seal values                       | §6                                                           | shipped |
| `size_class`           | bulk pouch size classes                 | §27                                                          | shipped |
| `spout`                | spout sizes                             | §6                                                           | shipped |
| `stock_group`          | stock groups                            | §14                                                          | shipped |
| `stock_move`           | ledger movement kinds                   | §14                                                          | shipped |
| `stock_status`         | stock balance states                    | §14                                                          | shipped |
| `supplier_kind`        | material and silk suppliers             | §11                                                          | shipped |
| `time_span`            | ledger time filters                     | §10                                                          | shipped |
| `tool_charge_state`    | post-sale tool charge states            | §2.2                                                         | shipped |
| `unit`                 | measurement units                       | §3, shared by BOM and material                               | shipped |
| `work_order_origin`    | work order origins                      | §4                                                           | shipped |
| `work_order_state`     | work order states                       | §2.3                                                         | shipped |
| `work_step`            | workshop steps                          | §9                                                           | shipped |
| `work_tool`            | cylinder and plate fees                 | §7                                                           | shipped |

## 1. Core entities

| Code                        | Label              | Meaning                                                                                                                                                                                                                                                             | Status  |
| :-------------------------- | :----------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------ |
| `entity/quotation`          | Phiếu xin giá      | Request for price on uncataloged or unpriced products (UI screen: `Xin giá`, code `BG-YYMM-NNN`). Converts via `make_sales_order` into catalog `product` row(s) and a `sales_order`.                                                                                | settled |
| `entity/quotation_line`     | Dòng xin giá       | One product spec requested on a `quotation` before catalog SKU creation.                                                                                                                                                                                            | settled |
| `entity/sales_order`        | Đơn hàng           | The root commercial order for already-cataloged, priced products. One `DH` code from creation. Holds commercial terms and owns child documents. Carries `quotation_id` when converted from `Xin giá` and `amended_from` when replacing a cancelled order.           | settled |
| `entity/sales_order_line`   | Dòng hàng          | One catalog product on one order. Carries the spec snapshot, unit price, and the quantity ledger.                                                                                                                                                                   | settled |
| `entity/purchase_order`     | Đơn mua hàng       | Material bought from one supplier. Origin is `order` or `stock`.                                                                                                                                                                                                    | settled |
| `entity/receipt`            | Phiếu nhận hàng    | Goods arriving from a supplier. **Never money.** Money direction is `cash_voucher` with kind `receive`.                                                                                                                                                             | settled |
| `entity/delivery`           | Phiếu giao hàng    | Goods leaving to the customer. Needs a proof photo.                                                                                                                                                                                                                 | settled |
| `entity/work_order`         | Lệnh sản xuất      | Work performed at the workshop. Origin is `sales` or `stock`. See §4.                                                                                                                                                                                               | settled |
| `entity/job_card`           | Bước làm           | One stage card on one work order, reported on Desktop `/production`.                                                                                                                                                                                                | settled |
| `entity/print_job_line`     | Dòng in            | One order line sent on one `print_job`.                                                                                                                                                                                                                             | settled |
| `entity/print_job`          | Phiếu gửi in       | Silk-screen dispatch to one silk shop. Covers many orders. Not a purchase order.                                                                                                                                                                                    | settled |
| `entity/cash_voucher`       | Phiếu thu / chi    | Money in or out (ERPNext `Payment Entry` shape). `kind` is `receive` or `pay`. Links directly to a `sales_order` or supplier document (`purchase_order` / `receipt` / `print_job`).                                                                                 | settled |
| `entity/stock_ledger_entry` | —                  | One signed stock movement. The only source of truth for quantity.                                                                                                                                                                                                   | settled |
| `entity/stock_balance`      | Tồn kho            | Cached balance derived from the ledger. Never written by hand.                                                                                                                                                                                                      | settled |
| `entity/stock_adjustment`   | Phiếu kiểm kê      | One direct count correction on one item x warehouse, carrying the `KK-YYMM-NNN` code.                                                                                                                                                                               | settled |
| `entity/partner`            | Đối tác            | One party. Holds the `customer` role, the `supplier` role, or both, and carries one `DT` code.                                                                                                                                                                      | settled |
| `entity/customer`           | Khách hàng         | The customer role of a partner. The buyer of an order. Holds its own salesperson and shares the partner's single payment mode.                                                                                                                                      | settled |
| `entity/supplier`           | Nhà cung cấp       | The supplier role of a partner. Buyer of nothing; sells material or silk work. Holds its own kind and shares the partner's single payment mode. The cylinder maker is not a v3 supplier.                                                                            | settled |
| `entity/product`            | Sản phẩm           | Something sold to a customer. Owns spec, `selling_price`, and BOM. Custom groups (`laminated_pouch`, `laminated_roll`) belong to one owning `customer` (`customer_id`); stocked/bulk groups (`tui_ngcs`, `single_film_pouch`) remain shared (`customer_id = null`). | settled |
| `entity/bom`                | Định mức vật tư    | Material consumption per unit of one product, one layer per row. Lists layers; reserves no stock.                                                                                                                                                                   | settled |
| `entity/product_component`  | Dòng định mức      | One material row on the product's current BOM. Links a `material` row and stores the quantity per unit. The unit comes from the product group and is not stored on the row.                                                                                         | settled |
| `entity/material`           | Vật tư             | Something bought and consumed. Film, accessories, packaging.                                                                                                                                                                                                        | settled |
| `entity/blowing_output`     | Sản lượng thổi     | One accountant-entered daily film output record in kilograms.                                                                                                                                                                                                       | settled |
| `entity/blowing_film_sale`  | Phiếu bán màng     | One posted film sale from Máy thổi: stock-in for Vạn Phát with no partner, or a resell to a catalog partner attributed to Vạn Phát or Tuệ Nhi, carrying 8% VAT.                                                                                                     | settled |
| `entity/film_purchase`      | Phiếu mua màng     | One Vạn Phát film purchase from Máy thổi (a live copy of its film sale) or from Tuệ Nhi (recorded directly); the only film trade that enters Vạn Phát stock.                                                                                                        | shipped |
| `entity/print_tool`         | Trục in            | The customer's rotogravure cylinder, bought outside the app. Keeps its last location only. Applied only on `rotogravure` (`new_print` / no existing cylinder). An offset `plate` (`Khuôn in`) is never a row here.                                                  | settled |
| `entity/sales_tool_charge`  | Phí trục phát sinh | A cylinder needed after `Chốt đơn`, stored on its own `TC` document and linked to one `print_tool`. Only `approved` charges add to the order base; a `draft` is not money.                                                                                          | settled |
| `entity/brand`              | Thương hiệu        | Single brand attribute on bulk stocked orders (`tui_ngcs`, `single_film_pouch`). One order/quotation carries one brand; `partner.brands_json` stores suggestions only. Never call it `nhãn hàng` or `nhãn hiệu`.                                                    | settled |
| `entity/employee`           | Nhân viên          | One person, at most one role. A floor helper has none.                                                                                                                                                                                                              | settled |

## 2. Document states

States are prefixed by document where the same word would otherwise mean two things.

### 2.1 Quotation (`Xin giá`)

| Code                            | Label         | Meaning                                                                                                                                      |
| :------------------------------ | :------------ | :------------------------------------------------------------------------------------------------------------------------------------------- |
| `quotation_state/pending_price` | Chờ tính giá  | Sales, Accountant, or Director submitted product specs; awaiting QLSX (`workshop_manager`) or Director pricing, MOQ, and cylinder/plate fee. |
| `quotation_state/priced`        | Đã có giá     | Prices, MOQ, and first-order cylinder/plate charges entered; ready for customer review and conversion to `Product` + `Đơn hàng`.             |
| `quotation_state/converted`     | Đã chuyển đơn | Terminal. Converted via `make_sales_order` into catalog product(s) (`SP-NNNNN`) and a draft `Đơn hàng` (`DH-YYMM-NNN`).                      |
| `quotation_state/rejected`      | Từ chối       | Terminal. Rejected during pricing or declined by customer; remains on `Xin giá`.                                                             |
| `quotation_state/expired`       | Hết hạn       | Terminal 15 days after pricing if unconverted; remains on `Xin giá`.                                                                         |
| `quotation_state/cancel`        | Đã hủy        | Terminal manual close; remains on `Xin giá`.                                                                                                 |

A rejected quotation carries one reason:

| Code                     | Label         | Meaning                                                       |
| :----------------------- | :------------ | :------------------------------------------------------------ |
| `field/rejection_reason` | Lý do từ chối | The free-text reason a quotation carries when it is rejected. |

### 2.2 Sales order (`Đơn hàng`)

| Code                          | Label        | Meaning                                                                                                                                                                                                                                |
| :---------------------------- | :----------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sales_order_state/draft`     | Chờ cọc      | Commercial order (ERPNext `Draft`, docstatus 0) for already-cataloged, priced products awaiting Gate 1 deposit / `Chốt đơn`. Never used as an unpriced inquiry or quotation.                                                           |
| `sales_order_state/sale`      | Đã chốt      | Customer ordered and Gate 1 passed (ERPNext `To Deliver`, docstatus 1). Receivable ledger opens; child `PO`/`IN`/`SX` unlocked.                                                                                                        |
| `sales_order_state/full`      | Đã giao đủ   | **Computed, never stored.** Delivered quantity reached the settled quantity (`produced > 0 ? produced : ordered`). Order remains open in `Đã giao — Chờ thu` while money is still owed (`order_receivable > 0`), including `postpaid`. |
| `sales_order_state/not_full`  | Chưa giao đủ | **Computed, never stored.** The opposite of `full`: delivered quantity is still below the settled quantity, including an order that delivered part of it.                                                                              |
| `sales_order_state/completed` | Hoàn thành   | **Computed, never stored.** The order is `full` **and** `order_receivable === 0`, including `credit`. Only this closes it.                                                                                                             |
| `sales_order_state/cancel`    | Đã hủy       | Terminal.                                                                                                                                                                                                                              |

### 2.2b Sales order list tabs

The `Đơn hàng` list splits into four work tabs plus `Đã hủy`. A `draft` (faces `Chờ cọc` / `Sẵn sàng chốt`) waits in `Chờ chốt`; a confirmed order still in procurement, production, or partial delivery works in `Đang thực hiện`; a `full` order with `order_receivable > 0` waits for money in `Đã giao — Chờ thu`; a `full` order with `order_receivable === 0` rests in `Hoàn thành`. The `Đơn hàng` board opens on `Đang thực hiện`.

| Code                       | Label             | Meaning                                                                                            |
| :------------------------- | :---------------- | :------------------------------------------------------------------------------------------------- |
| `sales_tab/pending`        | Chờ chốt          | `draft` orders: new drafts and prepaid orders awaiting deposit.                                    |
| `sales_tab/active`         | Đang thực hiện    | Confirmed orders not yet delivered in full. The board's default tab.                               |
| `sales_tab/collect`        | Chờ thu tiền      | `full` orders that still carry `order_receivable > 0`.                                             |
| `sales_face/ready_confirm` | Sẵn sàng chốt     | The face of a `pending`-tab `draft` order ready to confirm (`postpaid`/`credit` or Gate 1 met).    |
| `sales_face/pending_route` | Chờ chọn tuyến    | The face of an `active`-tab `laminated_pouch` order whose route is still unset (`route === null`). |
| `sales_face/delivered`     | Đã giao · Chờ thu | The face of a `collect`-tab order: delivered in full, money still owed.                            |

### 2.2a Post-sale tool charge (`Phí trục sau chốt đơn`)

| Code                         | Label     | Meaning                                                                                                                        |
| :--------------------------- | :-------- | :----------------------------------------------------------------------------------------------------------------------------- |
| `tool_charge_state/draft`    | Chờ duyệt | Created by an accountant or the director; carries the amount but never changes an order total.                                 |
| `tool_charge_state/approved` | Đã duyệt  | Approved by a different accountant or the director; the pre-VAT amount joins the order base once, and the charge is immutable. |
| `tool_charge_state/cancel`   | Đã hủy    | Terminal. Only a `draft` charge is cancelled, with a reason.                                                                   |

A rejected or unconverted customer inquiry stays on `Xin giá` (`quotation`) and never creates a `sales_order`.

The added-lines table shows one more status word before a line is priced:

| Code                                | Label     | Meaning                                                                                                                                         |
| :---------------------------------- | :-------- | :---------------------------------------------------------------------------------------------------------------------------------------------- |
| `quotation_state/line_awaits_price` | Chờ duyệt | The price chip on an added quotation line whose price is not known yet. The drawer contract keeps the column header `Đơn giá (25%, Chờ duyệt)`. |

### 2.3 Document states (`purchase_order`, `receipt`, `delivery`, `print_job`, `work_order`, `cash_voucher`, `job_card`)

| Code                                   | Label         |
| :------------------------------------- | :------------ |
| `purchase_order_state/ordered`         | Đã đặt        |
| `purchase_order_state/partial_receipt` | Nhận một phần |
| `purchase_order_state/received`        | Đã nhận đủ    |
| `purchase_order_state/cancel`          | Đã hủy        |
| `receipt_state/receipt_draft`          | Nháp          |
| `receipt_state/receipt_done`           | Đã nhập       |
| `receipt_state/cancel`                 | Đã hủy        |
| `delivery_state/delivery_draft`        | Nháp          |
| `delivery_state/delivery_done`         | Đã giao       |
| `delivery_state/cancel`                | Đã hủy        |
| `print_job_state/job_draft`            | Nháp          |
| `print_job_state/sent`                 | Đã gửi        |
| `print_job_state/partial`              | Nhận một phần |
| `print_job_state/closed`               | Đã đóng       |
| `print_job_state/cancel`               | Đã hủy        |
| `work_order_state/draft`               | Nháp          |
| `work_order_state/ready`               | Sẵn sàng      |
| `work_order_state/in_progress`         | Đang làm      |
| `work_order_state/done`                | Xong          |
| `work_order_state/cancel`              | Đã hủy        |
| `cash_voucher_state/draft`             | Nháp          |
| `cash_voucher_state/unapproved`        | Chờ duyệt     |
| `cash_voucher_state/posted`            | Đã ghi sổ     |
| `cash_voucher_state/cancel`            | Đã hủy        |
| `job_card_state/open`                  | Chờ nhận      |
| `job_card_state/claimed`               | Đã nhận       |
| `job_card_state/paused`                | Tạm dừng      |
| `job_card_state/running`               | Đang làm      |
| `job_card_state/finished`              | Xong          |
| `job_card_state/cancel`                | Đã hủy        |
| `job_card_state/priority`              | —             |

`full`, `done`, `closed`, `received`, and `completed` are five different words and are never interchangeable.
`full` means the goods went out. `completed` means the goods went out and the money came in.

`priority` is a flag on a job card, not a state. It puts the card at the front of its step queue; only the
workshop manager and the Director may set it ([flow.md §3.2](flow.md)).

Work-order states replace v2's `mo_draft / confirmed / progress`.

A supplier return is not a separate document: it is a `receipt` with `is_return` and `return_against`, so it
uses the receipt states ([supply.md §1.2](supply.md)).

### 2.4 Document label rule

Every document label is `Đơn | Phiếu | Lệnh` plus its object (screen menu labels stay concise, e.g., `Xin giá`, `Đơn hàng`). Never a bare object, never two labels for one document.

| Code                    | Label          | Never call it      |
| :---------------------- | :------------- | :----------------- |
| `cash_kind/receive`     | Phiếu thu      | Phiếu thu tiền mặt |
| `cash_kind/pay`         | Phiếu chi      | Phiếu chi tiền mặt |
| `entity/receipt_return` | Phiếu trả hàng | Phiếu trả NCC      |

Every other document in this table takes its label from its `entity/*` row in §1, and this table only
adds the wording to avoid. A cash voucher is one document with a `kind`; there is no separate "phiếu
thu tiền mặt" and "phiếu thu chuyển khoản", the account is a note on the voucher.

### 2.5 Return reasons

A return carries one reason and one photo, whichever side it comes from
([supply.md §1.2](supply.md), [flow.md §4.2](flow.md)).

| Code                        | Label        | Meaning                                 |
| :-------------------------- | :----------- | :-------------------------------------- |
| `return_reason/wrong_spec`  | Sai quy cách | The goods do not match the agreed spec. |
| `return_reason/damaged`     | Hư hỏng      | The goods arrived damaged.              |
| `return_reason/print_error` | Lỗi in       | A print defect on the goods.            |

## 3. Product groups, units, routes

| Code                              | Label          | Unit    | Precision (`quantity_micros` scale `1_000_000`) | Customer Scope                      | Workshop                                  |
| :-------------------------------- | :------------- | :------ | :---------------------------------------------- | :---------------------------------- | :---------------------------------------- |
| `product_group/laminated_pouch`   | Túi màng ghép  | `piece` | Integer (`micros % 1_000_000 === 0`)            | 1 owning `customer` (`customer_id`) | Depends on `Tuyến` (`route`)              |
| `product_group/laminated_roll`    | Cuộn màng ghép | `meter` | Decimals `> 0` (up to 6 decimal places)         | 1 owning `customer` (`customer_id`) | Laminate, slitting inside `laminate` step |
| `product_group/single_film_pouch` | Túi màng đơn   | `kg`    | Decimals `> 0` (up to 6 decimal places)         | Shared (`customer_id = null`)       | None                                      |
| `product_group/tui_ngcs`          | Túi NGCS       | `piece` | Integer (`micros % 1_000_000 === 0`)            | Shared (`customer_id = null`)       | Accessory only, or stock replenishment    |

Multi-line rule: both `Xin giá` and `Đơn hàng` allow **multiple product lines** strictly sharing **one `product_group`** and **one `print_type`** (on `Đơn hàng`, also one cohesive `route` when `laminated_pouch` is routed, and pickers filter to items owned by the selected `customer` plus shared bulk items). On the UI, once the first line is added, other group chips lock until lines are cleared.

`tui_ngcs` is a stocked bulk product: a blank laundry-detergent stand-up spout pouch held in inventory across three sizes and nine colours (one SKU per size-colour pair). Customer order flow: issue from stock, send to Thanh Tùng for the customer's silk print, receive, fit spout, fit handle if the spec has one, deliver. It has no order-driven purchase order; the print job is its lock. When stock runs out, QLSX issues a **stock** work order whose output posts `production_in` back to stock.

The difference from a custom pouch, in one line: `tui_ngcs` is a standard factory blank pouch held in stock awaiting customer silk print; a custom `laminated_pouch` or `laminated_roll` is printed with one **customer's** artwork, belongs strictly to that customer (`customer_id`), carries that customer brand inside its product name, and is never shared or stocked. That is why bulk orders (`tui_ngcs`, `single_film_pouch`) require `Thương hiệu`, while custom product orders leave `Thương hiệu` empty.

| Unit code    | Label | Used for                                                                      | Quantity Precision                                                |
| :----------- | :---- | :---------------------------------------------------------------------------- | :---------------------------------------------------------------- |
| `unit/piece` | cái   | counted pieces                                                                | Positive whole integer only (`quantity_micros % 1_000_000 === 0`) |
| `unit/meter` | m     | purchased film and rolls (`laminated_roll`, `printed_film`, `laminate` cards) | Positive number (up to 6 decimals via `quantity_micros`)          |
| `unit/kg`    | kg    | `single_film_pouch`, `scrap`, blown film output, and film sales               | Positive number (up to 6 decimals via `quantity_micros`)          |

`cái` is banned as a code. It survives only as a label word. No product group uses a roll unit.

A product line prints the counting word of its own group, which is not the same as its measurement unit:

| Code                                   | Label | Meaning                             |
| :------------------------------------- | :---- | :---------------------------------- |
| `product_group_unit/laminated_pouch`   | túi   | A counted pouch line reads `túi`.   |
| `product_group_unit/laminated_roll`    | m     | A roll line reads metres.           |
| `product_group_unit/single_film_pouch` | kg    | A single-film line reads kilograms. |
| `product_group_unit/tui_ngcs`          | túi   | A stock pouch line reads `túi`.     |

| Route code       | Label       | Meaning                                                                             |
| :--------------- | :---------- | :---------------------------------------------------------------------------------- |
| `route/in_house` | Tự sản xuất | Buy printed film for this order, take plain film from stock, run laminate then cut. |
| `route/combine`  | Kết hợp     | Buy semi-finished printed pouches, accessory steps only.                            |
| `route/trading`  | Thương mại  | Buy finished pouches. Only a tag puts it through the workshop.                      |

### Run widths & cut pitch

| Code                      | Label                | Meaning                                                                                                          |
| :------------------------ | :------------------- | :--------------------------------------------------------------------------------------------------------------- |
| `field/web_width_mm`      | Khổ nguyên liệu (mm) | Width of the film the machine takes in; the parent roll.                                                         |
| `field/finished_width_mm` | Khổ thành phẩm (mm)  | Width the customer receives, fixed by the product spec.                                                          |
| `field/lanes`             | Số làn               | Derived, never typed: `Math.floor(web_width_mm / finished_width_mm) >= 1`.                                       |
| `field/cut_pitch_mm`      | Bước cắt (mm)        | Cut repeat length per bag in millimetres (`PO`/`SX` theoretical yield = `finished_meter * 1000 / cut_pitch_mm`). |

`Khổ nguyên liệu` and `Khổ thành phẩm` are printed as adjacent rows on Vietnamese slitting-machine
specifications, and converters use "chia khổ thành phẩm" for the slitting output. The roll pair is **cuộn
mẹ** and **cuộn con**. The app uses **Số làn** because the same field also counts bag lanes across a web.

Stocked colours, for `tui_ngcs` only (`catalog.md §3`):

| Code              | Label      |
| :---------------- | :--------- |
| `colour/red`      | Đỏ         |
| `colour/black`    | Đen        |
| `colour/yellow`   | Vàng       |
| `colour/pink`     | Hồng       |
| `colour/purple`   | Tím        |
| `colour/blue`     | Xanh Dương |
| `colour/sea_blue` | Xanh Biển  |
| `colour/white`    | Trắng      |
| `colour/silver`   | Bạc        |

Only `laminated_pouch` has a selectable `Tuyến` (`route`, defaulting `null` at `Chốt đơn`). QLSX (`workshop_manager`) or `director` selects/switches it after `Gate 1` and before any `PO` or `SX` starts, at which point it locks. Every other group has a fixed branch: `laminated_roll` buys printed film, `single_film_pouch` buys plain pouches against the order, `tui_ngcs` issues stock from Vạn Phát and buys nothing per order.

## 4. Work order origins

| Origin                    | Label       | Belongs to                         | Input                                       | Output                     | Trigger                                                                          |
| :------------------------ | :---------- | :--------------------------------- | :------------------------------------------ | :------------------------- | :------------------------------------------------------------------------------- |
| `work_order_origin/sales` | Theo đơn    | One `sales_order_line`             | Material issued for that order              | Delivered to the customer  | QLSX creates it when material is in stock                                        |
| `work_order_origin/stock` | Bổ sung tồn | Floor stock report, no sales order | Material bought by a `stock` purchase order | Returns to `stock_balance` | Stock hits its floor; the floor reports; accountant buys; QLSX creates the order |

`stock` origin exists because `tui_ngcs` is manufactured for inventory, not for one customer. The service refuses a `stock` work order for any other product group.

A `sales`-origin work order carries its `accessories` stage once Gate 2 (`order_receivable = 0` for `prepaid`/`postpaid`, or `credit` bypass) is satisfied. A `stock`-origin order carries its `accessories` stage with no money gate because it has no sales order.

QLSX decides the quantity of a `stock` work order. v3 has no automatic reorder point and no suggested quantity: the floor reports a shortage, and QLSX sets the run size.

A `stock` work order builds the `tui_ngcs` product itself and puts it in stock. There is no separate half-finished SKU: the bag before the silk print is the same product, held in stock before printing.

A work order does **not** reserve material. Submitting it issues what it needs and stock drops at once. If stock cannot cover the issue, the submit is refused and the work order stays `draft`. There is no `waiting_materials` state.

## 5. Pouch styles

The pouch is five fields, not one. Full matrix and compatibility rules: `docs/business/catalog.md`.

| Code                            | Label         | Status  |
| :------------------------------ | :------------ | :------ |
| `pouch_style/stand_up_pouch`    | Đáy đứng      | settled |
| `pouch_style/three_side_seal`   | 3 biên        | settled |
| `pouch_style/side_gusset`       | Xếp hông lưng | settled |
| `pouch_style/flat_bottom_pouch` | 8 cạnh        | settled |
| `pouch_style/quad_seal`         | 4 cạnh        | settled |
| `pouch_style/pillow_bag`        | Lưng giữa     | settled |
| `pouch_style/t_shirt_bag`       | Quai thỏ      | settled |
| `pouch_style/die_cut_handle`    | Hột xoài      | settled |
| `pouch_style/adhesive_tape_bag` | Dán miệng     | settled |
| `pouch_style/flat_open_bag`     | Miệng bằng    | settled |

`tui_ngcs` is fixed to `stand_up_pouch`. A pouch is five fields: style, seal, closure, features, and group. See `catalog.md`.

## 6. Seal, closure, features

Three dimensions, deliberately separate from the style, plus the handle.

| Code                    | Label         |
| :---------------------- | :------------ |
| `seal_type/back_center` | Hàn lưng giữa |
| `seal_type/back_offset` | Hàn lưng lệch |
| `seal_type/none`        | Không hàn dọc |

| Code                    | Label      |
| :---------------------- | :--------- |
| `closure/open`          | Miệng hở   |
| `closure/zipper`        | Zipper     |
| `closure/zipper_slider` | Zipper kéo |
| `closure/adhesive_tape` | Dán keo    |
| `closure/spout`         | Vòi        |

| Code                       | Label      |
| :------------------------- | :--------- |
| `feature/tear_notch`       | Rãnh xé    |
| `feature/hang_hole`        | Lỗ treo    |
| `feature/fold_over_header` | Ép đầu gập |
| `feature/tag`              | Tem        |

| Code                     | Label    |
| :----------------------- | :------- |
| `handle_type/none`       | Không    |
| `handle_type/fit_handle` | Dập quai |

Spouts are inner diameter. `spout_16_corner` is a corner spout set at 45 degrees in the top edge, not a
45-degree cone, and its flange is 52 mm.

| Code                    | Label     | Note                                                   |
| :---------------------- | :-------- | :----------------------------------------------------- |
| `spout/spout_10_center` | Vòi 10 mm | 10 mm ID, centre                                       |
| `spout/spout_16_corner` | Vòi 16 mm | 16 mm ID, 18 mm OD, 52 mm flange, corner at 45 degrees |
| `spout/spout_22`        | Vòi 22 mm | 22 mm ID                                               |

`tui_ngcs` requires a spout. A missing spout is a validation error, never a silent skip.

`fold_over_header` was a style in v2. It is a feature, like `tear_notch`, and applies to `single_film_pouch` only.

## 7. Print types and purchase line kinds

Vạn Phát owns no rotogravure or offset press.

| Code                     | Label     | Where it happens                                                                        |
| :----------------------- | :-------- | :-------------------------------------------------------------------------------------- |
| `print_type/no_print`    | Không in  | Plain goods.                                                                            |
| `print_type/silk_screen` | In lụa    | Cơ sở in Thanh Tùng, outside the factory; tracked by a `print_job`. Goods stay on hand. |
| `print_type/rotogravure` | In trục   | Supplier prints; inside the purchase order.                                             |
| `print_type/offset`      | In offset | Supplier prints; inside the purchase order.                                             |

A rotogravure cylinder is the `entity/print_tool` row in §1 and gets no second label here. The lump-sum
offset fee is the only other tool:

| Code                     | Label        | Meaning                                                                                                                                                                                  |
| :----------------------- | :----------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `work_tool/plate`        | Khuôn in     | The lump-sum offset fee charged once on the first `offset` order converted from `Xin giá -> Đơn hàng` (`0` on subsequent direct reorders). Not a `print_tool` and not a stored location. |
| `field/print_tool_price` | Đơn giá trục | The cylinder's unit price on a tool row: `Số trục × Đơn giá trục` (`entity/print_tool`).                                                                                                 |
| `field/plate_fee`        | Phí khuôn in | The lump-sum offset fee entered on the first converted `offset` order (`work_tool/plate`).                                                                                               |
| `field/unit_price`       | Đơn giá      | The unit price on a purchase, sales, or quotation line, shown as a column and an input.                                                                                                  |

A `rotogravure` `new_print` order (or `Chưa có trục` quotation) uses a `cylinder`. A first converted `offset` order carries a `plate` fee and no `print_tool`. The choice follows the print type automatically and is never made manually. `silk_screen` and `no_print` hide and skip both.

| Purchase line kind | Label     | Used by                                                                                      |
| :----------------- | :-------- | :------------------------------------------------------------------------------------------- |
| `printed_film`     | Màng in   | `laminated_pouch` in_house, `laminated_roll`, a `tui_ngcs` stock run. Unique to one product. |
| `plain_film`       | Màng trơn | Shared stock; `stock` origin only.                                                           |
| `pouch`            | Túi       | `combine`, `trading`, `single_film_pouch`. `order` origin only.                              |
| `accessory`        | Phụ kiện  | `stock` origin only.                                                                         |

| Code                           | Label            | Meaning                                                                                                                                                                            |
| :----------------------------- | :--------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `field/silk_print_price`       | Giá in lụa       | The Thanh Tùng silk-printing cost per piece on a `tui_ngcs` product (`product.silk_print_price`), edited beside `Giá bán`; a new `IN` line reads it ([supply.md §3.1](supply.md)). |
| `field/return_reason`          | Lý do trả        | The reason chip on a `Phiếu trả hàng`, one of the three `return_reason` values (§2.5).                                                                                             |
| `field/pending_qty`            | Còn phải nhận    | Remaining quantity to receive on a purchase order line.                                                                                                                            |
| `field/received_qty`           | Thực nhận        | Quantity actually received on a receipt line.                                                                                                                                      |
| `field/returned_qty`           | Nhận về          | Quantity the silk supplier returned on a print job line.                                                                                                                           |
| `action/create_purchase_order` | Tạo đơn mua      | Opens the `PO` create drawer on `/purchase` and in the `/sales` order drawer.                                                                                                      |
| `action/close_purchase_order`  | Chốt nhận đủ     | Closes a `partial_receipt` `PO` short: the unreceived remainder ceases to exist and the `PO` reads `received` ([supply.md §1.1](supply.md)).                                       |
| `action/create_print_job`      | Tạo phiếu gửi in | Creates one `IN` dispatch to Thanh Tùng from the selected silk-screen order lines ([supply.md §3.1](supply.md)).                                                                   |

## 8. Order types

| Code                      | Label                | Meaning                                                                                                                                                                                                 |
| :------------------------ | :------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `order_type/new_print`    | In mới               | New design, needs a new design file and (when `rotogravure` without existing cylinders) a cylinder set.                                                                                                 |
| `order_type/reprint`      | Tái bản              | Reprint with existing tools (`0` cylinder/plate fee), auto-reusing the latest design file of that customer/product (plus brand on bulk) or accepting direct design attachment if none exists yet in v3. |
| `order_type/reprint_edit` | Tái bản chỉnh sửa    | Revised design file (`0` cylinder/plate fee; to engrave a new cylinder set, request `Xin giá` `Chưa có trục`).                                                                                          |
| `field/design_file_empty` | Chưa có tệp thiết kế | Shown in place of a missing design file on an order or quotation.                                                                                                                                       |

The type (`order_type`) is required on every printed order (`rotogravure`, `offset`, `silk_screen`) and only those three exist. An order with `no_print` hides `Loại đơn`, requires no design file, and adds no tool charge. A new cylinder set may be recorded at any time, with no reason and no approval.

## 9. Work steps

| Code                    | Label     | Unit of report              | Consumes                             |
| :---------------------- | :-------- | :-------------------------- | :----------------------------------- |
| `work_step/laminate`    | Ghép màng | meter at the finished width | Printed film + plain film            |
| `work_step/cut`         | Cắt túi   | piece                       | Laminated film at the finished width |
| `work_step/fit_spout`   | Đóng vòi  | piece                       | Cut bags                             |
| `work_step/fit_handle`  | Dập quai  | piece                       | Cut bags                             |
| `work_step/fit_tag`     | Dán tem   | piece                       | Cut bags                             |
| `work_step/accessories` | Phụ kiện  | piece                       | Cut bags                             |

A plastic handle is `fit_handle`. There is no separate `quai_nhua` code and no `gan_quai_nhua` step.

The last four rows name the accessory work. `fit_spout`, `fit_handle`, and `fit_tag` keep their product meaning,
but `/production` reports them as one merged `accessories` stage: one running total, one completion tick, and one
scrap weigh, because the three run over the same cut bags. `tui_ngcs` takes a spout always, a handle only when the spec has one, and never
a tag.

On Desktop `/production` the four rows above become three stage columns: the three accessory steps are one merged `Phụ kiện` stage. The accountant enters each stage's day-end number into one running total, and the director or workshop manager takes the completion tick with its one scrap weigh ([flow.md §3.3](flow.md)).

## 10. Money

| Code                      | Label               | Meaning                                                                                                                                                                                                        |
| :------------------------ | :------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `money/amount_to_collect` | Tổng cần thanh toán | `settlement_total` computed on `settled_qty` per line (`order_total` before production settles). Includes goods, the applicable tool row, and VAT; `money/vat_amount` carries the rate.                        |
| `money/order_paid`        | Đã thu              | Net money received strictly on **`state === 'posted'`** `PT` vouchers linked to this order (minus any posted `PC` customer refund linked to this order). Unapproved `draft` `PT`s never count.                 |
| `money/order_receivable`  | Còn phải thu        | `amount_to_collect - order_paid`, never below zero. Open for every `sale` order, including `credit`, until settled to `0`.                                                                                     |
| `money/line_amount`       | Thành tiền          | `Math.round(quantity * unit_price)` per line (whole đồng per line so displayed line amounts sum strictly to `Tổng tiền`).                                                                                      |
| `money/grand_total`       | Tổng cộng           | The document total including VAT (`subtotal + vat`). The row above it carries `money/goods_amount`.                                                                                                            |
| `money/goods_amount`      | Tổng tiền           | Sum of product `Thành tiền` plus tool row (`Trục in` / `Khuôn in`) before VAT.                                                                                                                                 |
| `money/vat_amount`        | VAT 8%              | Document VAT. The rate is the fixed statutory rate, currently 8%. The label shows that rate. It is not an input on the order.                                                                                  |
| `money/order_total`       | —                   | Booked goods (`ordered * unit_price`) plus tool (`Trục in` or `Khuôn in`), plus VAT.                                                                                                                           |
| `money/settlement_total`  | —                   | Recomputed automatically from `produced > 0 ? produced : ordered` on each line.                                                                                                                                |
| `money/invoiced`          | Đã xuất hóa đơn     | A flag plus its required invoice number note (`invoice/invoice_number`): invoiced always carries a non-empty number. No date, no file; invoices stay outside the app.                                          |
| `money/receivable`        | Phải thu            | The money screen tab and drawer title for open customer debt.                                                                                                                                                  |
| `money/payable`           | Còn phải trả        | What Vạn Phát owes suppliers: the `/money` KPI card, the payable table column, and the payable row in the `PO` and `IN` drawers. One row per open `PO` or `IN`, grouped by supplier ([money.md §5](money.md)). |
| `money/paid_amount`       | Đã trả              | Supplier-side paid amount: the payable table column and the paid row in the `PO` and `IN` drawers.                                                                                                             |
| `money/cashbook`          | Sổ quỹ              | The money screen card that lists `PT` and `PC` together.                                                                                                                                                       |

Cash kinds are `cash_kind/receive` (Phiếu thu) and `cash_kind/pay` (Phiếu chi), declared in §2.4. Never
`receipt` and never `payment`: those two words belong to goods and to nothing else in v3.

Voucher prefixes: `PT` for money in, `PC` for money out.

| Cash category                         | Label         |
| :------------------------------------ | :------------ |
| `cash_category/customer_receipt`      | Thu khách     |
| `cash_category/film_sale_receipt`     | Thu tiền màng |
| `cash_category/supplier_payment`      | Trả tiền NCC  |
| `cash_category/customer_refund`       | Hoàn khách    |
| `cash_category/scrap_sale`            | Bán phế liệu  |
| `cash_category/advance_return`        | Hoàn ứng      |
| `cash_category/bank_interest`         | Lãi ngân hàng |
| `cash_category/salary`                | Lương         |
| `cash_category/staff_advance`         | Tạm ứng       |
| `cash_category/raw_material_purchase` | Mua NVL       |
| `cash_category/tools_purchase`        | Mua CCDC      |
| `cash_category/machinery_purchase`    | Mua máy       |
| `cash_category/tax_payment`           | Nộp thuế      |
| `cash_category/social_insurance`      | Nộp BHXH      |
| `cash_category/operations`            | Chi phí xưởng |
| `cash_category/loan_interest`         | Lãi vay       |
| `cash_category/logistics`             | Vận chuyển    |
| `cash_category/office_expense`        | Văn phòng     |
| `cash_category/supplier_refund`       | NCC hoàn tiền |
| `cash_category/receive_other`         | Thu khác      |
| `cash_category/pay_other`             | Chi khác      |

A receipt and a payment each carry their own `other`, so one code never prints two texts. The closed
list per kind, the reference account each one notes, and which categories take a partner, an employee, or an
allocation, is [money.md](money.md) §1.4.

Invoice status, read from the stored invoice flag plus its required invoice number. A sales order says whether Vạn Phát issued its invoice; a supplier document says whether the supplier's invoice is in hand. `invoiced = true` strictly requires a non-empty `invoice_number` (whitespace-only counts as empty); entering a number auto-marks invoiced, and clearing the number reverts to uninvoiced. The `đủ` texts summarise a partner whose every open document carries a number.

| Code                     | Label      | Meaning                                                                                                                                                                                           |
| :----------------------- | :--------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `invoice/issued`         | Đã xuất    | The order's `invoiced` flag is set with a non-empty invoice number.                                                                                                                               |
| `invoice/not_issued`     | Chưa xuất  | The order's `invoiced` flag is clear and no invoice number is stored.                                                                                                                             |
| `invoice/invoice_number` | Số hóa đơn | The invoice number stored alongside the `invoiced` flag. Required whenever invoiced, cleared back to uninvoiced when emptied. Invoices stay outside the app: there is no date, document, or file. |
| `invoice/all_issued`     | Đã xuất đủ | Every open order of the partner is invoiced with a number.                                                                                                                                        |
| `invoice/received`       | Đã có      | The supplier invoice for the document is in hand, with its number stored. Planned with `Còn phải trả`.                                                                                            |
| `invoice/not_received`   | Chưa có    | The supplier invoice for the document is not in hand yet. Planned with `Còn phải trả`.                                                                                                            |
| `invoice/all_received`   | Đã có đủ   | Every open document of the supplier has its invoice in hand with a number. Planned with `Còn phải trả`.                                                                                           |

Ledger time filters:

| Code                   | Label       |
| :--------------------- | :---------- |
| `time_span/today`      | Hôm nay     |
| `time_span/week`       | 7 ngày      |
| `time_span/month`      | Tháng này   |
| `time_span/last_month` | Tháng trước |
| `time_span/all`        | Tất cả      |

The account is a note on the voucher and never an amount.

| Account           | Label       |
| :---------------- | :---------- |
| `account/sacom`   | Sacombank   |
| `account/acb`     | ACB         |
| `account/vietcom` | Vietcombank |
| `account/cash`    | Tiền mặt    |

Ledger and voucher field labels. The grid's `Đơn vị` field takes its label from `accounting_unit/unit`.

| Code                                     | Label                                                            | Meaning                                                                                                                                                             |
| :--------------------------------------- | :--------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `field/cash_kind`                        | Loại phiếu                                                       | The voucher kind field, one of the two `cash_kind` values.                                                                                                          |
| `field/cash_category`                    | Phân loại                                                        | The voucher category field, one of the `cash_category` values.                                                                                                      |
| `field/account`                          | Tài khoản                                                        | The account field, one of the four `account` values.                                                                                                                |
| `field/counter_account`                  | Tài khoản nhận                                                   | The account money arrives in: `paid_to` on a receipt and the target account of an internal transfer.                                                                |
| `field/amount`                           | Số tiền                                                          | The voucher amount field.                                                                                                                                           |
| `field/unallocated_amount`               | Chưa phân bổ                                                     | The part of a posted `PT` not yet allocated to a document.                                                                                                          |
| `field/opening_balance`                  | Số dư đầu kỳ                                                     | The stored opening balance of one cash or bank account; the account balance is the opening balance plus the recorded net ([money.md §1.4](money.md)).               |
| `field/opening_balance_amount`           | Số dư mới                                                        | The new opening-balance amount entered in the inline editor on the accounts tab ([money.md §1.4](money.md)).                                                        |
| `cash_category/unspecified`              | Khác                                                             | The neutral category text when a category is printed with no kind. A receipt and a payment still each carry their own `other`.                                      |
| `action/create_receive_voucher`          | Lập phiếu thu                                                    | The button that opens the compose drawer for a `PT` receipt voucher.                                                                                                |
| `action/create_pay_voucher`              | Tạo phiếu chi                                                    | The button that opens the compose drawer for a `PC` payment voucher.                                                                                                |
| `action/create_voucher`                  | Lập phiếu                                                        | The single button on `/money` that opens the compose drawer, where `Loại phiếu` picks receipt, payment, or transfer.                                                |
| `action/transfer_voucher`                | Chuyển quỹ                                                       | The chip, title, and submit label of the internal transfer drawer (`cash_transfer` in [money.md §1.2](money.md)).                                                   |
| `action/set_opening_balance`             | Lưu số dư                                                        | The button that stores an account's opening balance on the `/money` accounts tab ([money.md §1.4](money.md)).                                                       |
| `refusal/ask_accountant_release_deposit` | Nhờ Kế toán hoặc Giám đốc gỡ phân bổ phiếu thu trước khi hủy đơn | Shown on a draft order that carries a posted `PT` when the signed-in role may not unlink it; sales sees this instead of an unlink action ([money.md §4](money.md)). |

### 10.1 Number display rule

Every quantity, unit price, and monetary amount on screen uses Vietnamese thousand separators (`.`
grouping, `,` decimals, e.g. `1.200,5 kg`, `9.720.000 đ`). Editable inputs format while typing and
parse back to the canonical wire value (`.` decimals, no grouping), so business math, rounding, and
API payloads never change. Codes, phone numbers, invoice numbers, dates, and dimensions in mm/mic
(where separators do not apply) stay unformatted.

## 11. Parties

| Code                         | Label        | Meaning                                                                                                                                                                                                                                                   |
| :--------------------------- | :----------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `payment_mode/prepaid`       | Trả trước    | One term per partner, applied uniformly to buying and selling. Customer side: Gate 1 deposit (50% goods + 100% cylinder) and 100% paid before delivery. Supplier side: payable term only (Vạn Phát pays before or at receipt). A new partner starts here. |
| `payment_mode/postpaid`      | Trả sau      | Customer side: no Gate 1 deposit; Gate 2 still applies; 100% paid before delivery. Supplier side: payable term only (goods first, pay later). Only the Director moves a partner here or to `credit`.                                                      |
| `payment_mode/credit`        | Công nợ      | Customer side: skips Gate 1, Gate 2, and the delivery payment block (deliver first, pay later). Supplier side: payable term only; a `silk` partner is always `credit`. A dual-role partner that becomes `silk` turns `credit` as a whole.                 |
| `supplier_kind/printed_film` | NCC màng in  | Sells printed film bought per order. The `Mua theo đơn` tab lists every active `printed_film` supplier, so a new printed-film supplier works with no code change.                                                                                         |
| `supplier_kind/material`     | NCC vật tư   | Sells film, accessories, packaging.                                                                                                                                                                                                                       |
| `supplier_kind/silk`         | Cơ sở in lụa | The only silk shop is cơ sở in Thanh Tùng. Receives goods for silk printing. Payment is always `credit`.                                                                                                                                                  |

Brand (`Thương hiệu`) is a JSON list on the partner, not a table: `partner.brands_json`. That list is only a suggestion
when typing a quotation or order. Always use `Thương hiệu` in Vietnamese labels; never use `nhãn hàng` or `nhãn hiệu`.

One document carries **one** `Thương hiệu`. Different brands mean different orders, never two brands on one order.

- Stock goods sold in bulk (`tui_ngcs`, `single_film_pouch`): `Thương hiệu` is required, so orders for different customers can be told apart. Confirming such an order without `Thương hiệu` is refused.
- Custom products made for one customer (`laminated_pouch`, `laminated_roll`): owned by one customer (`customer_id`), the brand is already inside the product name, and the `Thương hiệu` field stays empty.

A partner that stopped using the app is imported inactive and keeps its balance. No partner with money owed or owing is dropped.

## 12. Locations

Cylinder locations, last known only, no stock document. An offset plate has no location.

| Code                 | Label     |
| :------------------- | :-------- |
| `location/vanphat`   | Vạn Phát  |
| `location/trang_tin` | Trang Tín |
| `location/kien_tam`  | Kiến Tâm  |
| `location/tue_nhi`   | Tuệ Nhi   |

Cylinder sets held by customers are customer property and are not tracked.

## 13. Roles and screens

| Code                    | Label         |
| :---------------------- | :------------ |
| `role/director`         | Giám đốc      |
| `role/workshop_manager` | Quản lý xưởng |
| `role/accountant`       | Kế toán       |
| `role/sales`            | Kinh doanh    |
| `role/technician`       | Kỹ thuật      |
| `role/worker`           | Công nhân     |

Rank, scope, device and the no-Admin rule are owned by [roles.md §1](roles.md).

| Screen code                | Label             |
| :------------------------- | :---------------- |
| `screen/catalog`           | Danh mục          |
| `screen/quotations`        | Xin giá           |
| `screen/sales`             | Đơn hàng          |
| `screen/purchase`          | Mua hàng          |
| `screen/production`        | Sản xuất          |
| `screen/inventory`         | Kho               |
| `screen/delivery`          | Giao hàng         |
| `screen/money`             | Tài chính         |
| `screen/blowing`           | Máy thổi          |
| `screen/blowing_cashbook`  | Sổ quỹ Máy thổi   |
| `screen/blowing_documents` | Chứng từ Máy thổi |
| `screen/blowing_inventory` | Kho Máy thổi      |

The `blowing` screen carries the name of the accounting unit it shows, `Máy thổi` ([§22](#22-accounting-unit)), so the screen and the unit read one word. Its destinations each carry their own page title drawn from this table: `/blowing` reads `Sổ quỹ Máy thổi`, `/blowing-documents` reads `Chứng từ Máy thổi`, and `/blowing-inventory` reads `Kho Máy thổi`, matching what each sidebar entry promises.

A list screen's search box uses one placeholder, so neither list carries its own copy:

| Code                | Label                                     | Meaning                                                                                |
| :------------------ | :---------------------------------------- | :------------------------------------------------------------------------------------- |
| `field/search_hint` | Tìm khách hàng, thương hiệu, sản phẩm, mã | The placeholder of a list screen's search box; it names the four things a row carries. |
| `field/date`        | Ngày                                      | The date column on a list screen, also used as a drawer date label.                    |
| `empty/list`        | Chưa có dữ liệu                           | The one sentence a list screen shows when it has no rows.                              |

Which role opens which screen is owned by [roles.md §3](roles.md#3-screen-access).

## 14. Stock movement kinds

| Code                         | Label            | Triggered by                                                                                       |
| :--------------------------- | :--------------- | :------------------------------------------------------------------------------------------------- |
| `stock_move/receipt`         | Nhập hàng        | Goods receipt posted                                                                               |
| `stock_move/production_in`   | Nhập từ sản xuất | Finished converting output from `SX`, or accountant-entered blown film output in `blowing_machine` |
| `stock_move/issue`           | Xuất kho         | Material consumed by a work order                                                                  |
| `stock_move/issue_return`    | Nhập lại         | Unused material returned from a work order                                                         |
| `stock_move/scrap_in`        | Nhập phế liệu    | Scrap weighed at the end of a run                                                                  |
| `stock_move/delivery`        | Xuất giao        | A delivery posted with goods leaving; a return posts no movement                                   |
| `stock_move/supplier_return` | Trả hàng NCC     | Supplier return posted                                                                             |
| `stock_move/adjustment`      | Điều chỉnh       | Manual count correction                                                                            |
| `stock_move/print_writeoff`  | Hủy khi in       | Print job write-off                                                                                |

Stock is tracked in one append-only workshop ledger (`stock_ledger_entry`). Every row carries one item and one warehouse. The item is `material_id`, `product_id`, or the printed-film pair of both; the warehouse is `van_phat` or `blowing_machine`, the same enum as `purchase_order.unit`, so the two warehouses hold independent stock and a balance never mixes them. Waste creates no movement; scrap does: one `scrap_in` row in kilograms per stage completion, keyed by a scrap material and reporting in the group of the warehouse that produced it, never a stock of its own.

The `/inventory` reporting group is derived, not stored, and has six values: `printed_film`,
`plain_film`, `supplies`, and `scrap` split the Vạn Phát stock, `pouch_ngcs` holds a `tui_ngcs`
product with no material, finished film-based products with no material (laminated/single-film
pouches and rolls) read as `printed_film`, and `blowing_machine` holds the whole
`blowing_machine` warehouse.
The Kho view shows five tabs in operations order: `Màng in`, `Màng NVL`, `Vật tư tiêu hao`,
`Túi NGCS`, `Phế liệu` (the last tab shows the scrap balance to every role and the scrap-sale
panel to roles with the scrap-sale right).
The four Vạn Phát material groups cover every stocked material row:

| Code                       | Label           | Holds                                                                                                                                                                                                                                                               |
| :------------------------- | :-------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `stock_group/printed_film` | Màng in         | Printed film tied to one customer product or order: a ledger row carrying both `material_id` and `product_id` (the `printed_film` purchase line kind in §7); finished film-based products with no material link also read as `printed_film` (converted film stock). |
| `stock_group/plain_film`   | Màng NVL        | Plain bulk film bought for production: a `film`-group material row with no product.                                                                                                                                                                                 |
| `stock_group/supplies`     | Vật tư tiêu hao | Glue, chemicals, accessories, and packaging: a `chemical`-, `accessory`-, or `packaging`-group material row with no product.                                                                                                                                        |
| `stock_group/scrap`        | Phế liệu        | Scrap weighed in the Vạn Phát warehouse: a `scrap`-group material row (existing row below).                                                                                                                                                                         |

A `film`-group material row with no product reads as `plain_film` even when its artwork was printed
outside the app: without a stored product link the ledger cannot tell it from bulk film. Every
material row carries a usage group (`field/material_group` is mandatory since 0069 backfilled
legacy rows to `accessory`); waste has no
group, because waste never enters stock. v2 named the pouch group `tui_ngcs`; v3 names it by what it
holds.

`group=material` is refused (`400 invalid_group`): the catch-all alias was removed with the
mandatory group, so callers name one of the six explicit groups and the response `group` always
carries the fine-grained value.

Two material-group labels use the legacy `stock_group` namespace because `/catalog` already carried them:

| Code                    | Label    |
| :---------------------- | :------- |
| `stock_group/accessory` | Phụ kiện |
| `stock_group/scrap`     | Phế liệu |

Stock balance states:

| Code                        | Label    |
| :-------------------------- | :------- |
| `stock_status/in_stock`     | Đủ hàng  |
| `stock_status/low_stock`    | Sắp hết  |
| `stock_status/out_of_stock` | Hết hàng |

`in_stock` means a positive closing quantity above any threshold, `low_stock` means at or below the
`stock_min_stock` row stored for that item x warehouse, and `out_of_stock` means a zero or negative
closing quantity. No threshold row means no low-stock state.

Stock screen labels:

| Code                       | Label                |
| :------------------------- | :------------------- |
| `field/stock_item`         | Hàng hoá             |
| `field/stock_period`       | Kỳ xem               |
| `field/stock_search`       | Tìm tên hoặc mã hàng |
| `field/opening_quantity`   | Tồn đầu              |
| `field/in_quantity`        | Nhập                 |
| `field/out_quantity`       | Xuất                 |
| `field/closing_quantity`   | Tồn cuối             |
| `field/incoming_quantity`  | Đang về              |
| `field/closing_value`      | Giá trị tồn          |
| `field/stock_move`         | Loại                 |
| `field/running_balance`    | Tồn sau              |
| `field/book_quantity`      | Số sổ sách           |
| `field/actual_quantity`    | Số thực tế           |
| `field/delta`              | Chênh lệch           |
| `field/note`               | Ghi chú kiểm kê      |
| `field/warehouse`          | Kho                  | The warehouse a stock row or scrap sale belongs to (`van_phat` or `blowing_machine`)        |
| `field/scrap_sale`         | Bán phế liệu         | The scrap sale section and button on `/inventory`                                           |
| `field/scrap_stock_code`   | Mã KK                | The paired stock-adjustment code (KK-…) on a scrap sale row                                 |
| `field/scrap_voucher_code` | Mã PT                | The paired receipt voucher code (PT-…) on a scrap sale row                                  |
| `field/cancel_reason`      | Lý do hủy            | The required reason for cancelling a posted document                                        |
| `field/change_reason`      | Lý do thực hiện      | The optional reason recorded with an intentional change, such as setting an opening balance |
| `action/record_scrap_sale` | Bán phế liệu         | Records a paired scrap sale (stock deduction plus posted `PT`) on `/inventory`              |
| `action/stock_count`       | Kiểm kê              |

## 15. Codes and change log

| Code                         | Label       | Pattern           | Reset                              |
| :--------------------------- | :---------- | :---------------- | :--------------------------------- |
| `code_pattern/master_code`   | Mã danh mục | `PREFIX-NNNNN`    | never                              |
| `code_pattern/document_code` | Mã chứng từ | `PREFIX-YYMM-NNN` | monthly (`00:00 Asia/Ho_Chi_Minh`) |

Master prefixes:

| Master prefix | Entity     |
| :------------ | :--------- |
| `SP`          | `product`  |
| `DT`          | `partner`  |
| `NV`          | `employee` |
| `NVL`         | `material` |

Document prefixes:

| Document prefix | Document                                           |
| :-------------- | :------------------------------------------------- |
| `BG`            | `quotation`                                        |
| `DH`            | `sales_order`                                      |
| `PO`            | `purchase_order`                                   |
| `PN`            | `receipt`                                          |
| `PX`            | `delivery`                                         |
| `SX`            | `work_order`                                       |
| `IN`            | `print_job`                                        |
| `PT`            | `cash_voucher` kind `receive`                      |
| `PC`            | `cash_voucher` kind `pay`                          |
| `TR`            | `cash_transfer` (moving cash between two accounts) |
| `KK`            | `stock_adjustment`                                 |
| `BM`            | `blowing_film_sale`                                |
| `SL`            | `blowing_output`                                   |
| `TC`            | `sales_tool_charge`                                |

Never parse a code to infer an attribute. Read the stored field.

### 15.1 Code allocation (`code_allocation`)

A code is issued by `allocateCode` in the `platform` module immediately before the write that stores the record (after all validations pass):

- `code_allocation` holds one append-only row per issued code (`series`, `value`, `request_id`). Within a series, values are sequential (`1, 2, 3...`, up to `999` per month for documents and `99,999` for masters).
- A stored row is never updated or deleted, so a cancelled document never returns its number.
- A repeated call with the same `request_id` returns the stored code without spending a new number; a failed validation before `allocateCode` spends nothing.

### 15.2 Change log (`change_log`)

`change_log` records intentional human edits: one append-only row per changed field (`entity`, `entity_id`, `field`, `before`, `after`, optional `reason`, `actor_id`, `time`). Automatic or derived changes write no row, and a save where `before === after` writes no row.

`Lịch sử thao tác` renders the stored row display-only: the field code becomes its `field/` label below and each stored value becomes the matching namespace label (`sales_order_state`, `role`, `payment_mode`, …). Stored keys never change; old and new rows share the same rendering.

| Code                      | Label             | Meaning                                                         | Status  |
| :------------------------ | :---------------- | :-------------------------------------------------------------- | :------ |
| `field/state`             | Trạng thái        | The lifecycle state of the logged document or line.             | settled |
| `field/order_type`        | Loại đơn          | New print, reprint, or reprint with edits.                      | settled |
| `field/route`             | Tuyến hàng        | In-house, combined, or trading fulfilment route.                | settled |
| `field/name`              | Tên               | Short display name of a master, partner, or purchase line.      | settled |
| `field/history_note`      | Ghi chú           | Free note shown on a history row (orders, vouchers, purchases). | settled |
| `field/cylinder_quantity` | Số trục           | Cylinder count for the order line tool charge.                  | settled |
| `field/delivery_date`     | Ngày giao         | Promised delivery date of the order line.                       | settled |
| `field/design_file_key`   | Tệp thiết kế      | Artwork file attached to the order line.                        | settled |
| `field/allocation`        | Phân bổ           | Voucher amount allocated to a document.                         | settled |
| `field/allocation_unlink` | Gỡ phân bổ        | A removed voucher allocation.                                   | settled |
| `field/added`             | Thêm dòng         | A purchase line added during an edit.                           | settled |
| `field/removed`           | Gỡ dòng           | A purchase line removed during an edit.                         | settled |
| `field/edit`              | Sửa dòng          | Marker that the document lines were edited.                     | settled |
| `field/spec_lines`        | Dòng quy cách     | Count of spec lines on the quotation.                           | settled |
| `field/moq_micros`        | MOQ               | Minimum order quantity priced for the quotation line.           | settled |
| `field/spout_mm`          | Vòi (mm)          | Spout size in millimetres.                                      | settled |
| `field/lockout`           | Khóa tài khoản    | Sign-in lock placed on or lifted from an employee.              | settled |
| `field/pending_plate_fee` | Phí khuôn chờ thu | Plate fee on the product awaiting collection.                   | settled |

## 16. Banned

These words never appear in v3 code, docs, or UI:

| Banned                                                       | Use instead                                                                                           |
| :----------------------------------------------------------- | :---------------------------------------------------------------------------------------------------- |
| `cho_coc`, `giao_hang`, `da_giao` as states                  | `draft` (`Chờ cọc`), `sale`, `delivery_done`                                                          |
| `nhãn hàng`, `nhãn hiệu`                                     | `Thương hiệu`                                                                                         |
| `Báo giá nháp` for `sales_order.draft`                       | `Chờ cọc` (`sales_order.draft`) or `Xin giá` (`quotation`)                                            |
| `cái` as a unit code                                         | `piece`                                                                                               |
| `immediate` as a payment term                                | `prepaid`, `postpaid`, or `credit`                                                                    |
| `KH`, `NCC` as master prefixes                               | `DT`                                                                                                  |
| "Còn lại", "Số dư nợ", "Đã thanh toán", "Credit khả dụng"    | "Còn phải thu"                                                                                        |
| `TD` voucher prefix                                          | `PT`                                                                                                  |
| `waiting_price`, `priced`, `editing` as `sales_order` states | none exist (`quotation` uses `pending_price`, `priced`, `converted`, `rejected`, `expired`, `cancel`) |
| `waiting_materials` as a work order state                    | no such state; the order stays `draft`                                                                |
| `payment` for money                                          | `cash_voucher` with kind `receive` or `pay`                                                           |
| `orders`, `finance` as screen codes                          | `sales`, `money`                                                                                      |
| `quai_nhua`, `gan_quai_nhua`                                 | `fit_handle`                                                                                          |
| `mang_nvl`, `tui_btp`, `tui_tp`, `tui_tron`                  | deleted in v2; keep deleted                                                                           |
| `doypack` as a code                                          | alias only                                                                                            |

## 17. ERPNext alignment

v3 borrows ERPNext names for documents and none of its framework. This table is the contract between the
two vocabularies: a term that does not map is either ours or a mistake.

| v3                                    | ERPNext                              | Difference                                                                                                    |
| :------------------------------------ | :----------------------------------- | :------------------------------------------------------------------------------------------------------------ |
| `quotation` / `quotation_line`        | Quotation / Quotation Item           | standalone inquiry before catalog SKU creation; `make_sales_order` creates `Product` + `Sales Order`          |
| `product.customer_id`                 | Party Specific Item / Customer Item  | stored directly as nullable `customer_id` on custom `laminated_pouch` & `laminated_roll` products             |
| `sales_order` / `sales_order_line`    | Sales Order / Sales Order Item       | same role                                                                                                     |
| `piece` vs `kg`/`meter` quantity rule | UOM `must_be_whole_number`           | `piece` requires whole integers; `kg` & `meter` allow positive decimals                                       |
| `purchase_order`                      | Purchase Order                       | same role                                                                                                     |
| `receipt`                             | Purchase Receipt                     | same role, goods only                                                                                         |
| `receipt` with `is_return`            | Purchase Receipt with `is_return`    | same document, negative movement                                                                              |
| `delivery`                            | Delivery Note                        | same role                                                                                                     |
| `work_order`                          | Work Order                           | same role                                                                                                     |
| `job_card`                            | Job Card                             | same role                                                                                                     |
| `print_job`                           | Subcontracting Order                 | ours is lighter: goods never leave stock                                                                      |
| `cash_voucher`                        | Payment Entry                        | links directly to `sales_order` (`draft` or `sale`) or supplier documents; posts no general-ledger entry      |
| `stock_ledger_entry`                  | Stock Ledger Entry                   | same role                                                                                                     |
| `stock_balance`                       | Bin                                  | same role, derived                                                                                            |
| `print_tool`                          | Asset                                | ours keeps the last location of a cylinder only                                                               |
| `scrap`                               | Item, with its own Item Group        | one item in kilograms; sold via paired `PT` (`scrap_sale` category) + stock adjustment, cancellable as a pair |
| `projected_qty`                       | Projected Qty                        | same formula, derived and never stored                                                                        |
| —                                     | no sales backorder document          | an undelivered remainder is the open order at `To Deliver`, tracked by delivered percentage                   |
| zero stock                            | Allow Negative Stock, off by default | v3 never allows it: the delivery is refused, the order is not                                                 |

| v3 state                                  | ERPNext status                          |
| :---------------------------------------- | :-------------------------------------- |
| `pending_price`, `priced`                 | Draft / Open Quotation                  |
| `draft` (`Chờ cọc`)                       | Draft, docstatus 0                      |
| `sale` (`Đã chốt`)                        | To Deliver, docstatus 1                 |
| `ready`                                   | Ready                                   |
| `in_progress`                             | In Process                              |
| `done`, `closed`, `received`, `converted` | Completed, Closed, Ordered              |
| `full`                                    | Delivered                               |
| `completed`                               | Completed and paid                      |
| `cancel`, `rejected`, `expired`           | Cancelled / Lost / Expired, docstatus 2 |

v3 does **not** adopt ERPNext's `docstatus` integers. The two columns above are a translation aid for
reading ERPNext source, not a field in the v3 schema.

Projected quantity is `actual + planned + requested + ordered − reserved − reserved for production`, where
planned is work ordered but not yet made and ordered is purchased but not yet received
([ERPNext: Projected Quantity](https://docs.frappe.io/erpnext/projected-quantity), read 2026-11-02). That
is where a shortage meets its incoming supply; v3 adds no shortage state and no backorder document of its
own.

## 18. Sign-in labels

The sign-in screen is the first screen, so its wording is named here. The code is English and the label is
Vietnamese, like every other screen label.

| Code                             | Label                                    |
| :------------------------------- | :--------------------------------------- |
| `action/sign_in`                 | Đăng nhập                                |
| `action/sign_out`                | Đăng xuất                                |
| `field/phone_number`             | Số điện thoại                            |
| `field/password`                 | Mật khẩu                                 |
| `field/temp_password`            | Mật khẩu tạm                             |
| `refusal/wrong_credentials`      | Sai số điện thoại hoặc mật khẩu          |
| `refusal/account_locked`         | Tài khoản đã bị khoá                     |
| `refusal/no_permission`          | Không có quyền                           |
| `refusal/not_found`              | Không tìm thấy                           |
| `action/change_password`         | Đổi mật khẩu                             |
| `field/current_password`         | Mật khẩu hiện tại                        |
| `field/new_password`             | Mật khẩu mới                             |
| `field/confirm_password`         | Nhập lại MK                              |
| `refusal/must_change_password`   | Bạn phải đổi mật khẩu trước khi tiếp tục |
| `refusal/password_mismatch`      | Mật khẩu xác nhận không khớp             |
| `refusal/current_password_wrong` | Mật khẩu hiện tại không đúng             |
| `refusal/change_password_failed` | Không đổi được mật khẩu                  |

## 19. Desktop confirm labels

The accountant saves strictly drafts (`Nháp phiếu nhận`, `Phiếu trả hàng` draft, `Nháp phiếu giao`); `accountant` and `director` confirm `Nhập kho` and `Xác nhận giao` on Desktop.

| Code                              | Label         |
| :-------------------------------- | :------------ |
| `action/desktop_receipt_post`     | Nhập kho      |
| `action/desktop_delivery_confirm` | Xác nhận giao |

## 20. Partner master labels

| Code                        | Label         | Meaning                                                                                                                                                                                              |
| :-------------------------- | :------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `field/partner_name`        | Tên đối tác   | The party's short name on the partner master, mandatory and shown on every internal UI surface and CSV export.                                                                                       |
| `field/full_name`           | Tên pháp lý   | The party's mandatory legal full name for external PDF sheets, official documents, contracts, and e-invoices; defensive fallback to `name` only for unmigrated legacy rows.                          |
| `field/tax_code`            | Mã số thuế    | The party's tax code. Optional shared identity on the partner; an empty value is valid.                                                                                                              |
| `field/role`                | Vai trò       | The `customer` or `supplier` role of the partner. The checkboxes reuse the `customer` and `supplier` rows.                                                                                           |
| `field/partner_kind`        | Loại NCC      | The supplier role's `material` or `silk` kind.                                                                                                                                                       |
| `action/create_partner`     | Thêm đối tác  | The button that stores a new partner.                                                                                                                                                                |
| `action/deactivate_partner` | Ngưng dùng    | The button that removes a partner from the active list.                                                                                                                                              |
| `field/payment_mode`        | Hình thức trả | One payment mode, stored once on the partner and shared by every role it holds. Old history rows may still carry `customer_payment_mode` / `supplier_payment_mode`; they render with the same label. |
| `field/salesperson_id`      | NV phụ trách  | The employee who owns the customer role.                                                                                                                                                             |
| `action/save`               | Lưu           | The button that stores an edit.                                                                                                                                                                      |
| `partner_status/active`     | Đang dùng     | A partner that appears in the active list.                                                                                                                                                           |
| `partner_status/inactive`   | Đã ngưng      | A partner that left the active list.                                                                                                                                                                 |
| `partner_role/both`         | KH & NCC      | One partner that holds both roles, as the money ledger's partner filter prints it.                                                                                                                   |

## 21. Material labels

| Code                     | Label       | Meaning                                     |
| :----------------------- | :---------- | :------------------------------------------ |
| `field/material_name`    | Tên vật tư  | The material's name on the material master. |
| `action/create_material` | Thêm vật tư | The button that stores a new material.      |

## 22. Accounting unit

Rules live in [money.md §6](money.md). The rows below carry the operator approved labels (`Tuệ Nhi` is the 50/50 operating partner on `Máy thổi`; statutory inter-unit debt accounts `TK 136/336` are excluded).

| Code                              | Label            | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Status  |
| :-------------------------------- | :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------ |
| `accounting_unit/unit`            | Đơn vị           | The accounting unit dimension (ERPNext Accounting Dimension). Every `stock_ledger_entry`, every `cash_voucher`, and every document carries exactly one. Two values: `van_phat` and `blowing_machine`. The two units are fully independent for stock: resin and additive purchases book to `blowing_machine`, film, pouch, accessory and packaging purchases book to `van_phat`, the blowing machine turns resin into film with `production_in` and sells that film, and no ledger move transfers stock between the units. | settled |
| `accounting_unit/van_phat`        | Vạn Phát         | Vạn Phát as a unit value: the host. Holds the bank and cash accounts. The split is in [money.md §6](money.md).                                                                                                                                                                                                                                                                                                                                                                                                            | settled |
| `accounting_unit/blowing_machine` | Máy thổi         | Independent operating unit sharing Vạn Phát bank/cash accounts; handles blowing-machine resin `PO`/`PN` and `PT`/`PC` operating flows. (`Đơn hàng` orders fulfill under `van_phat`.)                                                                                                                                                                                                                                                                                                                                      | settled |
| `accounting_unit/unit_result`     | Kết quả tháng    | Monthly accrual result: invoiced film sales to `Vạn Phát` and `Tuệ Nhi` minus invoiced resin, power, water, wages, and other costs, locked by a close row. Cash collected or paid does not change it and closing creates no voucher. [money.md §6](money.md) owns the split.                                                                                                                                                                                                                                              | settled |
| `accounting_unit/blowing_fund`    | Quỹ Máy thổi     | The running balance of `posted` `blowing_machine` `PT` minus `PC`, including payouts and contributions. It is a fund balance, not a bank balance, it can be negative while `Vạn Phát` has advanced costs, and it does not have to reach zero.                                                                                                                                                                                                                                                                             | settled |
| `accounting_unit/blowing_close`   | Chốt sổ Máy thổi | The month lock that stores revenue, cost, result, and each owner's share, then blocks every `blowing_machine` document dated in that month. It creates no cash voucher and changes no fund.                                                                                                                                                                                                                                                                                                                               | shipped |
| `accounting_unit/blowing_payout`  | Rút lãi Máy thổi | A real cash event after the close: `PC` (`other`) tagged `blowing_machine` and `settlement_month`, one per owner, never above the remaining share. `Vạn Phát`'s part is an internal reallocation; `Tuệ Nhi`'s part is real cash.                                                                                                                                                                                                                                                                                          | shipped |

| Code                       | Label    | Meaning                                                                                                     |
| :------------------------- | :------- | :---------------------------------------------------------------------------------------------------------- |
| `film_sale_buyer/van_phat` | Vạn Phát | Seller Vạn Phát: stock-in with the internal customer, or a resell to a catalog partner. API alias `seller`. |
| `film_sale_buyer/tue_nhi`  | Tuệ Nhi  | Seller Tuệ Nhi: a resell to a catalog partner. API alias `seller`.                                          |

| Code                                   | Label    | Meaning                                                               |
| :------------------------------------- | :------- | :-------------------------------------------------------------------- |
| `film_purchase_seller/blowing_machine` | Máy thổi | A Vạn Phát film purchase copied from the blowing machine's film sale. |
| `film_purchase_seller/tue_nhi`         | Tuệ Nhi  | A Vạn Phát film purchase recorded directly from Tuệ Nhi.              |

| Code                   | Label               | Meaning                                                                                                          |
| :--------------------- | :------------------ | :--------------------------------------------------------------------------------------------------------------- |
| `field/document`       | Chứng từ            | The stored document code on a blowing document row.                                                              |
| `field/vat_amount`     | VAT 8%              | The VAT amount stored on a film sale document.                                                                   |
| `field/blowing_output` | Sản lượng màng (kg) | The accountant's daily blowing film output in kilograms.                                                         |
| `field/film_buyer`     | Người mua           | Vạn Phát or Tuệ Nhi as the attributed channel on a film sale (old API name; new name `Người bán`).               |
| `field/film_seller`    | Người bán           | Vạn Phát or Tuệ Nhi as the seller on a film sale; Máy thổi or Tuệ Nhi as the seller on a Vạn Phát film purchase. |

| Code                           | Label          | Meaning                                                               |
| :----------------------------- | :------------- | :-------------------------------------------------------------------- |
| `action/record_blowing_output` | Nhập sản lượng | Records one daily blowing film output entry on `/blowing`.            |
| `action/create_film_sale`      | Bán màng       | Opens the film sale drawer on `/blowing`.                             |
| `action/view_history`          | Lịch sử        | Opens the list of completed and cancelled production orders.          |
| `action/close_blowing_month`   | Chốt tháng     | Opens the derived blowing month close drawer.                         |
| `action/cancel_film_sale`      | Hủy phiếu bán  | Cancels a posted film sale with a required reason.                    |
| `action/record_film_purchase`  | Mua màng       | Opens the direct Vạn Phát film purchase drawer on `/blowing`.         |
| `action/cancel_film_purchase`  | Hủy phiếu mua  | Cancels a posted film purchase, reversing its Vạn Phát stock receipt. |

## 23. Screen refusal and unlock labels

| Code                                   | Label                                                           | Meaning                                                                                                                                                                                                         |
| :------------------------------------- | :-------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `action/back_to_home`                  | Về trang chủ                                                    | The link on a refusal page that returns to the employee's own screens.                                                                                                                                          |
| `action/unlock_locked_account`         | Mở khoá tài khoản                                               | The Director's one-click action on the locked row of the `employee` tab of the `catalog` screen. It unlocks that employee's phone.                                                                              |
| `refusal/unlock_done`                  | Đã mở khoá                                                      | The result shown after the unlock row is written.                                                                                                                                                               |
| `refusal/unlock_not_locked`            | Tài khoản không bị khoá                                         | The result when the row holds no lock by the time the unlock lands, so nothing is written.                                                                                                                      |
| `action/reset_password`                | Đặt lại mật khẩu                                                | The Director's one-click action on an employee row when that employee forgot or lost their password. It issues a new temporary password, revokes that employee's sessions and forces a change at first sign-in. |
| `action/copy_password`                 | Sao chép                                                        | The button beside a freshly issued temporary password; it copies that password once for the Director to hand over.                                                                                              |
| `refusal/password_reset_done`          | Đã đặt lại mật khẩu                                             | The result shown after a Director password reset lands, beside the one-time temporary password.                                                                                                                 |
| `refusal/password_reset_first_sign_in` | Nhân viên phải đổi mật khẩu tạm này ngay lần đăng nhập đầu tiên | The note shown with the one-time temporary password after a reset. The employee cannot use any other screen until it is changed.                                                                                |

The screen refusal is owned by [roles.md §3](roles.md#3-screen-access) and the unlock action by [roles.md §1–§2](roles.md).

## 24. Material groups and units

Optional descriptive fields on the `material` master. Screen behaviour is owned by
the catalog module and its browser spec. Every structured
attribute accepts an empty value, stored as no value. Validators refuse attributes that do not
belong to the material's group. `name` is the short UI name (width before thickness; never a
roll-length phrase such as `6000m/roll`). Legacy `material_spec` stays in the database and DTO.

| Code                           | Label               | Meaning                                                                                                                                                                        |
| :----------------------------- | :------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `field/material_group`         | Nhóm                | The usage group of a material, mandatory since 0069. One of the five group codes below. Process loss is never a group: waste is computed on the run and enters no stock (§14). |
| `field/material_spec`          | Quy cách            | Legacy free-text spec, trimmed, at most 200 characters. Kept when structured fields are filled from a parse.                                                                   |
| `field/material_full_name`     | Tên đầy đủ          | Mandatory full name for external PDF sheets; defensive fallback to `name` only for unmigrated legacy rows; distinct from partner `field/full_name`.                            |
| `field/material_width_mm`      | Khổ (mm)            | Film or packaging width in millimetres. Distinct from product `field/width_mm`.                                                                                                |
| `field/material_thickness_mic` | Độ dày (mic)        | Film thickness in micrometres. Distinct from product `field/thickness_um`.                                                                                                     |
| `field/material_kind`          | Loại vật tư         | Group-scoped kind; values live in `chemical_kind`, `accessory_kind`, `packaging_kind`, or `scrap_kind`.                                                                        |
| `field/pack_kg`                | Quy cách (kg)       | Chemical pack weight in kilograms.                                                                                                                                             |
| `field/mix_note`               | Tỷ lệ / ghi chú     | Optional chemical mix ratio or note.                                                                                                                                           |
| `field/size_mm`                | Kích thước (mm)     | Accessory size in millimetres.                                                                                                                                                 |
| `field/material_colour`        | Màu vật tư          | Accessory colour text. Distinct from product `field/colour`.                                                                                                                   |
| `field/material_length_mm`     | Dài (mm)            | Packaging length in millimetres. Distinct from product `field/length_mm`.                                                                                                      |
| `field/material_height_mm`     | Cao (mm)            | Packaging height in millimetres.                                                                                                                                               |
| `field/ply`                    | Lớp                 | Packaging ply, 3 or 5.                                                                                                                                                         |
| `field/unit`                   | Đơn vị tính         | The measurement unit a material or a BOM line is counted in (`m/kg/cái/cuộn`), disambiguated from accounting unit `Đơn vị` (`accounting_unit/unit` in §22).                    |
| `material_group/film`          | Màng                | Film and sheet goods. Attributes: `material_width_mm`, then `material_thickness_mic`.                                                                                          |
| `material_group/chemical`      | Keo và hóa chất     | Glue and chemicals. Attributes: kind, `pack_kg`, optional `mix_note`.                                                                                                          |
| `material_group/packaging`     | Bao bì đóng gói     | Packing goods. Attributes: kind, length/width/height mm, optional ply.                                                                                                         |
| `unit/roll`                    | cuộn                | A roll of material. A `material_unit` value alongside `meter`, `kg`, and `piece` from §3. Never a product group unit.                                                          |
| `chemical_kind/adhesive`       | Keo ghép            | Chemical kind.                                                                                                                                                                 |
| `chemical_kind/hardener`       | Chất đóng rắn       | Chemical kind.                                                                                                                                                                 |
| `chemical_kind/solvent`        | Dung môi            | Chemical kind.                                                                                                                                                                 |
| `chemical_kind/resin`          | Hạt nhựa            | Chemical kind.                                                                                                                                                                 |
| `chemical_kind/additive`       | Phụ gia             | Chemical kind. The plastics industry term for a compounding additive, including masterbatch and filler.                                                                        |
| `accessory_kind/spout`         | Vòi                 | Accessory kind.                                                                                                                                                                |
| `accessory_kind/zipper`        | Zipper              | Accessory kind.                                                                                                                                                                |
| `accessory_kind/fit_handle`    | Quai nhựa           | Accessory kind.                                                                                                                                                                |
| `accessory_kind/tape`          | Băng keo            | Accessory kind.                                                                                                                                                                |
| `accessory_kind/valve`         | Van                 | Accessory kind.                                                                                                                                                                |
| `accessory_kind/label`         | Tem                 | Accessory kind.                                                                                                                                                                |
| `packaging_kind/carton`        | Thùng carton        | Packaging kind.                                                                                                                                                                |
| `packaging_kind/core`          | Lõi giấy            | Packaging kind.                                                                                                                                                                |
| `packaging_kind/pp_sack`       | Bao tải PP          | Packaging kind.                                                                                                                                                                |
| `packaging_kind/carton_tape`   | Băng keo đóng thùng | Packaging kind.                                                                                                                                                                |
| `scrap_kind/laminated_film`    | Màng ghép           | Scrap kind.                                                                                                                                                                    |
| `scrap_kind/mono_film`         | Màng đơn PE/PP      | Scrap kind.                                                                                                                                                                    |
| `scrap_kind/blown_plastic`     | Nhựa thổi           | Scrap kind.                                                                                                                                                                    |

`accessory` (Phụ kiện) and `scrap` (Phế liệu) are `material_group` values through their existing
rows in §7 and §17; `meter` (m), `kg` (kg), and `piece` (cái) are `material_unit` values through
their existing rows in §3.

## 25. System refusal codes and vietnamese UI messages

Every business rejection maps one English code to one Vietnamese refusal message shown in UI `AlertStrip`/banner.

| Code                                 | Vietnamese UI Label / Error Message                                                              | Meaning                                                                                                                       |
| :----------------------------------- | :----------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------- |
| `error/quotation_not_found`          | Không tìm thấy phiếu xin giá                                                                     | Quotation ID does not exist                                                                                                   |
| `error/invalid_quotation_state`      | Trạng thái phiếu xin giá không cho phép thao tác                                                 | Action disallowed in current quotation state                                                                                  |
| `error/quotation_not_convertible`    | Phiếu xin giá chưa có giá, đã hết hạn hoặc đã chuyển đơn                                         | Quotation cannot convert outside `priced` or past expiry                                                                      |
| `error/invalid_moq`                  | Số lượng tối thiểu (MOQ) không hợp lệ                                                            | MOQ must be positive (and integer for `piece`)                                                                                |
| `error/below_moq`                    | Số lượng đặt nhỏ hơn số lượng tối thiểu (MOQ) đã có giá                                          | Order/conversion quantity is below quoted MOQ                                                                                 |
| `error/invalid_customer`             | Khách hàng không hợp lệ hoặc đã ngừng hoạt động                                                  | Customer does not exist or status is inactive                                                                                 |
| `error/invalid_customer_product`     | Sản phẩm thiết kế riêng thuộc về khách hàng khác                                                 | Custom `laminated_pouch`/`laminated_roll` product belongs to another customer                                                 |
| `error/empty_order`                  | Đơn hàng hoặc phiếu xin giá phải có ít nhất 1 dòng sản phẩm                                      | Order or quotation has no lines                                                                                               |
| `error/line_missing_price`           | Dòng hàng chưa có đơn giá                                                                        | Order/quotation line lacks unit price                                                                                         |
| `error/invalid_quantity`             | Số lượng phải lớn hơn 0 (túi phải là số nguyên)                                                  | Quantity `<= 0` or fractional on integer `piece` group                                                                        |
| `error/invalid_unit_price`           | Đơn giá phải là số nguyên lớn hơn 0 và không thấp hơn giá niêm yết (với Túi NGCS của Kinh doanh) | Invalid unit price or `tui_ngcs` below `selling_price`                                                                        |
| `error/invalid_tool_charge`          | Phí trục hoặc khuôn in không hợp lệ cho loại đơn này                                             | Cylinder/plate fee invalid for current `print_type` / `order_type`                                                            |
| `error/self_approval`                | Người tạo phiếu phí trục không được tự duyệt                                                     | The approver is the same employee who created the draft                                                                       |
| `error/invalid_tool_charge_state`    | Trạng thái phí trục không cho phép thao tác này                                                  | A tool charge outside `draft` cannot be edited, approved, or cancelled                                                        |
| `error/tool_charge_not_found`        | Không tìm thấy phiếu phí trục                                                                    | A tool charge ID names no charge on the order                                                                                 |
| `error/mixed_product_group`          | Một đơn hàng hoặc phiếu xin giá chỉ gồm sản phẩm cùng nhóm                                       | Lines mix incompatible `product_group` values                                                                                 |
| `error/mixed_print_type`             | Một đơn hàng hoặc phiếu xin giá chỉ dùng duy nhất một kiểu in                                    | Lines mix incompatible `print_type` values                                                                                    |
| `error/mixed_spec`                   | Hàng đặt riêng trong cùng phiếu phải cùng một quy cách (chỉ khác mẫu in)                         | Custom `laminated_pouch`/`laminated_roll` lines mix incompatible physical specs                                               |
| `error/product_not_saleable`         | Sản phẩm sản xuất chưa có định mức BOM                                                           | Manufactured product lacks active BOM (at confirm for `tui_ngcs` or `/route`/`PO`/`SX` for custom items)                      |
| `error/missing_brand`                | Thiếu thông tin thương hiệu in ấn                                                                | Stock bulk line requires `Thương hiệu`                                                                                        |
| `error/missing_route`                | Thiếu tuyến gia công cho túi ghép                                                                | Laminated pouch missing `Tuyến` before `PO`/`SX`, or invalid `combine`/`trading` rule                                         |
| `error/missing_design_file`          | Đơn hàng có in cần có file thiết kế                                                              | Printed order missing `design_file_key` at Confirm (including `reprint` when no prior history exists)                         |
| `error/design_file_too_large`        | File thiết kế vượt quá 10 MiB                                                                    | A design file upload is larger than 10 MiB                                                                                    |
| `error/invalid_design_file`          | File thiết kế không hợp lệ                                                                       | A design file upload is empty, forged, or not PNG/JPG/WebP/PDF, or a `design-file-*` key is malformed or missing from storage |
| `error/missing_reason`               | Vui lòng nhập lý do thực hiện                                                                    | Missing required reason on confirmed edit, reject, or cancel                                                                  |
| `error/amount_below_paid`            | Tổng cần thanh toán không được thấp hơn số tiền đã thu                                           | Edit attempts to drop order value below collected `order_paid`                                                                |
| `error/print_tool_unpaid`            | Bắt buộc thanh toán 100% tiền trục in trước khi làm trục                                         | 100% cylinder cost must be paid before Gate 1 passes                                                                          |
| `error/gate1_prepaid_unpaid`         | Khách trả trước chưa thanh toán đủ tiền cọc Gate 1                                               | Gate 1 deposit required before Submit (`draft -> sale`) / `PO` / `SX`                                                         |
| `error/gate2_receivable_unpaid`      | Khách trả trước còn công nợ chưa thanh toán                                                      | Gate 2 requires 0 receivable before accessory steps                                                                           |
| `error/line_locked_by_child`         | Dòng đơn hàng đã phát sinh lệnh SX, PO, gửi in hoặc giao hàng                                    | Line/design locked because live child documents exist                                                                         |
| `error/price_locked_after_sale`      | Giá đã chốt, không sửa được                                                                      | A `sale` order refuses a change to a line `unit_price` or the tooling charge                                                  |
| `error/live_children`                | Cần hủy các chứng từ con đang hoạt động trước khi hủy đơn                                        | Confirmed `sale` order cannot cancel while live children exist                                                                |
| `error/negative_stock`               | Tồn kho không đủ để xuất                                                                         | Stock balance cannot go negative                                                                                              |
| `error/stock_item_not_found`         | Không tìm thấy hàng trong kho                                                                    | A stock card names no material and no product                                                                                 |
| `error/item_inactive`                | Mặt hàng đã ngừng dùng, không kiểm kê được                                                       | A count names an item whose catalog row left the active list; its history stays readable                                      |
| `error/invalid_warehouse`            | Kho không hợp lệ                                                                                 | Warehouse is not `van_phat` or `blowing_machine`                                                                              |
| `error/invalid_group`                | Nhóm kho không hợp lệ                                                                            | A stock balance group is not one of the six explicit groups (`group=material` alias removed)                                  |
| `error/invalid_stock_window`         | Thời gian xem thẻ kho không hợp lệ                                                               | A stock card bound is not an instant                                                                                          |
| `error/no_stock_change`              | Số thực tế trùng với số sổ sách                                                                  | A count matches the ledger balance, so it posts no zero row                                                                   |
| `error/item_unit_missing`            | Hàng này chưa có đơn vị tính                                                                     | The item has no material unit, no ledger unit, and is not a product                                                           |
| `error/negative_book_balance`        | Tồn sổ sách đang âm, cần xử lý trước khi kiểm kê                                                 | A count cannot correct a ledger balance already below zero                                                                    |
| `error/invalid_count_quantity`       | Số lượng kiểm kê không hợp lệ (túi và cuộn phải là số nguyên)                                    | A count is unparsable or fractional on `piece` or `roll`                                                                      |
| `error/invalid_lanes`                | Khổ màng vào nhỏ hơn khổ thành phẩm                                                              | Input web width narrower than finished width                                                                                  |
| `error/invalid_return_qty`           | Số lượng trả/hủy vượt quá số lượng cho phép                                                      | Return/damage quantity exceeds received, delivered, or sent allowance                                                         |
| `error/insufficient_raw_material`    | Không đủ vật tư trong kho để khởi động lệnh                                                      | BOM materials missing in warehouse                                                                                            |
| `error/duplicate_name`               | Tên đã tồn tại trong hệ thống                                                                    | Name folded key clashes                                                                                                       |
| `error/delivery_unpaid`              | Phải thu đủ trước khi giao hàng                                                                  | `prepaid`/`postpaid` delivery refused while `order_paid < amount_to_collect`                                                  |
| `error/silk_job_pending`             | Hàng in lụa chưa về hết, chưa được giao                                                          | A delivery note is refused while any silk print job line of the order is unreturned                                           |
| `error/product_structure_immutable`  | Đổi cấu trúc sản phẩm cần tạo sản phẩm mới                                                       | Product update refused a change to group, print, style, seal, closure, handle, features, or owning customer                   |
| `error/invalid_material_attr`        | Thuộc tính không thuộc nhóm vật tư này                                                           | Material attribute does not belong to the material's group                                                                    |
| `error/invalid_contact_phone`        | Số điện thoại liên hệ không hợp lệ                                                               | Partner contact phone fails digit/`+`/space/`.`/`-` length rules                                                              |
| `error/supplier_silk_needs_credit`   | Nhà in lụa phải là công nợ                                                                       | Silk supplier payment mode must be `credit`                                                                                   |
| `error/no_permission`                | Bạn không có quyền thực hiện hành động này                                                       | User lacks action permission                                                                                                  |
| `error/second_role`                  | Mỗi nhân viên chỉ được giữ đúng 1 vai trò                                                        | User cannot hold multiple roles                                                                                               |
| `error/duplicate_phone`              | Số điện thoại đã được đăng ký                                                                    | Phone number taken                                                                                                            |
| `error/director_not_assignable`      | Không thể gán vai trò Giám đốc từ màn hình                                                       | Director chair cannot be assigned                                                                                             |
| `error/invalid_voucher_amount`       | Số tiền chứng từ phải lớn hơn 0                                                                  | Voucher amount must be positive                                                                                               |
| `error/invalid_opening_balance`      | Số dư đầu kỳ phải là số nguyên không âm                                                          | An opening balance is negative, fractional, or missing                                                                        |
| `error/allocation_exceeds_amount`    | Tổng tiền phân bổ vượt quá số tiền của phiếu                                                     | Sum of allocations exceeds voucher amount                                                                                     |
| `error/over_refund_exceeds_credit`   | Số tiền hoàn vượt quá số thu dư hoặc chưa phân bổ                                                | Refund exceeds available unallocated/overpaid balance                                                                         |
| `error/no_permission_refund`         | Chỉ Giám đốc mới được duyệt phiếu chi hoàn cọc                                                   | Only Director approves refund PC                                                                                              |
| `error/voucher_self_approval`        | Người tạo phiếu chi không được tự duyệt                                                          | The approver is the same employee who created the voucher                                                                     |
| `error/voucher_not_editable`         | Chỉ sửa được phiếu nháp                                                                          | Edit attempted on a non-draft voucher                                                                                         |
| `error/invalid_voucher_state`        | Trạng thái phiếu không cho phép thao tác này                                                     | Voucher state does not allow the action                                                                                       |
| `error/settled_month_locked`         | Kỳ Máy thổi đã kết sổ, không thể thêm/sửa/hủy chứng từ hoặc kết chuyển lại                       | Settled `blowing_machine` month and settlement vouchers are permanently locked                                                |
| `error/invalid_month`                | Tháng kết sổ không hợp lệ hoặc không trước tháng hiện tại                                        | `month` is not `YYYY-MM`, or not earlier than the current ICT month                                                           |
| `error/already_settled`              | Tháng này đã kết sổ                                                                              | A close row already exists for the month                                                                                      |
| `error/draft_voucher_exists`         | Còn phiếu nháp Máy thổi trong tháng, hãy xử lý trước khi kết sổ                                  | A `draft` `blowing_machine` voucher exists in the month being closed                                                          |
| `error/month_not_closed`             | Tháng này chưa kết sổ                                                                            | A close read or a payout names a month with no close row                                                                      |
| `error/invalid_film_sale`            | Phiếu bán màng không hợp lệ                                                                      | Buyer, material, quantity, price, or sale subtotal is invalid                                                                 |
| `error/film_sale_not_found`          | Không tìm thấy phiếu bán màng                                                                    | Film sale ID does not exist                                                                                                   |
| `error/invalid_film_sale_state`      | Trạng thái phiếu bán màng không cho phép thao tác                                                | Film sale is cancelled or otherwise not editable                                                                              |
| `error/invalid_blowing_output`       | Sản lượng Máy thổi không hợp lệ                                                                  | Output must name an active film material in kilograms and a positive quantity                                                 |
| `error/payout_exceeds_share`         | Số tiền vượt quá phần còn lại của chủ sở hữu                                                     | Payout or contribution is above the owner's remaining share                                                                   |
| `error/invalid_owner`                | Chủ sở hữu không hợp lệ                                                                          | Owner is not `van_phat` or `tue_nhi`                                                                                          |
| `error/invalid_account`              | Tài khoản không hợp lệ                                                                           | Account is not one of cash, sacom, acb, vietcom                                                                               |
| `error/invalid_unit`                 | Đơn vị không hợp lệ                                                                              | Accounting unit is not van_phat or blowing_machine                                                                            |
| `error/invalid_category`             | Phân loại phiếu không hợp lệ cho loại phiếu này                                                  | Category is not in the registry for this kind                                                                                 |
| `error/invalid_kind`                 | Loại phiếu không hợp lệ                                                                          | Ledger filter kind is not receive or pay                                                                                      |
| `error/invalid_page`                 | Số trang hoặc số dòng không hợp lệ                                                               | Page or limit is outside the accepted range                                                                                   |
| `error/invalid_span`                 | Khoảng thời gian không hợp lệ                                                                    | Ledger time span is not today, week, month, or all                                                                            |
| `error/invalid_reference`            | Chứng từ tham chiếu không hợp lệ                                                                 | Allocation reference type cannot be resolved                                                                                  |
| `error/invalid_allocation`           | Phân bổ không hợp lệ                                                                             | Allocation is malformed or names another partner                                                                              |
| `error/invalid_partner`              | Đối tác không hợp lệ                                                                             | Partner is missing, inactive, or the wrong role                                                                               |
| `error/invalid_employee`             | Nhân viên không hợp lệ                                                                           | Salary voucher names no employee                                                                                              |
| `error/refund_target_missing`        | Vui lòng chọn đơn hàng hoặc phiếu thu cần hoàn                                                   | Refund names neither an order nor a receipt                                                                                   |
| `error/invalid_counter_account`      | Tài khoản nhận phải khác tài khoản xuất                                                          | Transfer names the same account twice                                                                                         |
| `error/order_not_found`              | Không tìm thấy đơn hàng                                                                          | Sales order does not exist                                                                                                    |
| `error/invalid_order_state`          | Đơn hàng không cho phép thao tác này                                                             | Order is cancelled for this action                                                                                            |
| `error/voucher_not_found`            | Không tìm thấy phiếu                                                                             | Voucher does not exist                                                                                                        |
| `error/unauthorized`                 | Phiên đăng nhập đã hết hạn                                                                       | No signed-in session                                                                                                          |
| `error/offline`                      | Mất kết nối. Cần có mạng để lưu.                                                                 | Offline mutation refused with no background queue ([roles.md §3.2](roles.md))                                                 |
| `error/cross_origin_forbidden`       | Yêu cầu ghi bị chặn vì khác nguồn                                                                | Cross-origin write blocked without a matching Origin/Referer                                                                  |
| `error/invalid_body`                 | Nội dung gửi lên không phải đối tượng JSON hợp lệ                                                | Request body is malformed JSON or not a JSON object                                                                           |
| `error/invalid_text`                 | Trường chữ nhận giá trị không phải chữ                                                           | A text field carries a non-string runtime value                                                                               |
| `error/invalid_id`                   | Mã định danh trên đường dẫn không hợp lệ                                                         | A route parameter is empty, overlong, or carries control or path characters                                                   |
| `error/po_has_posted_receipts`       | Cần lập Phiếu trả hàng cho số đã nhập trước khi hủy đơn mua hàng                                 | `PO` cannot cancel while `receipt_done` `PN` exists                                                                           |
| `error/work_order_has_output`        | Lệnh sản xuất đã có sản lượng báo cáo, không thể hủy lệnh                                        | Ready/running `SX` cannot cancel after step output is recorded                                                                |
| `error/purchase_order_not_found`     | Không tìm thấy đơn mua hàng                                                                      | `PO` id does not exist                                                                                                        |
| `error/receipt_not_found`            | Không tìm thấy phiếu nhận                                                                        | `PN` id does not exist on that `PO`                                                                                           |
| `error/print_job_not_found`          | Không tìm thấy phiếu gửi in                                                                      | `IN` id does not exist                                                                                                        |
| `error/invalid_origin`               | Nguồn đơn mua phải là theo đơn hoặc mua kho                                                      | `origin` is not `order` or `stock`, or the sales order link does not match it                                                 |
| `error/invalid_purchase_line`        | Dòng mua hàng không hợp lệ                                                                       | Line kind not allowed for the origin, or its material, product, name, or unit is missing                                      |
| `error/supplier_required`            | Vui lòng chọn nhà cung cấp                                                                       | Purchase order submitted without a supplier                                                                                   |
| `error/purchase_lines_required`      | Đơn mua cần có ít nhất một dòng hàng                                                             | Purchase order submitted with no lines                                                                                        |
| `error/purchase_order_locked`        | Đơn mua đã có phiếu nhập, không thể sửa                                                          | `PO` edit attempted after a `receipt_done` `PN` posted                                                                        |
| `error/invalid_purchase_order_state` | Trạng thái đơn mua không cho phép thao tác này                                                   | Receipt, short close, edit, or cancel on a `PO` in the wrong state                                                            |
| `error/po_has_payments`              | Đơn mua đã có phiếu chi, cần gỡ phân bổ trước khi hủy                                            | `PO` cannot cancel while posted `PC` allocations remain linked                                                                |
| `error/invalid_receipt_state`        | Trạng thái phiếu nhận không cho phép thao tác này                                                | Post or cancel attempted on a `PN` that is not `receipt_draft`                                                                |
| `error/invalid_return_reason`        | Lý do trả không hợp lệ                                                                           | Return reason is not `wrong_spec`, `damaged`, or `print_error`                                                                |
| `error/missing_proof_photo`          | Phiếu trả hàng cần ảnh chứng minh                                                                | `Phiếu trả hàng` carries no uploaded proof photo                                                                              |
| `error/quantity_required`            | Số lượng phải lớn hơn 0                                                                          | Receive or return line quantity is zero or negative                                                                           |
| `error/photo_required`               | Vui lòng tải ảnh chụp bằng chứng lỗi                                                             | Return submitted without the proof photo                                                                                      |
| `error/photo_upload_failed`          | Tải ảnh thất bại                                                                                 | The proof photo upload request failed                                                                                         |
| `error/invalid_photo`                | Ảnh phải là JPEG, PNG hoặc WebP                                                                  | Upload is not a JPEG, PNG, or WebP image                                                                                      |
| `error/photo_too_large`              | Ảnh vượt quá 5 MiB                                                                               | Upload is larger than 5 MiB                                                                                                   |
| `error/invalid_print_job_state`      | Trạng thái phiếu gửi in không cho phép thao tác này                                              | Send, return, or cancel on an `IN` in the wrong state                                                                         |
| `error/print_qty_exceeds_order`      | Số lượng gửi in vượt quá số lượng đơn hàng                                                       | Live `IN` lines would send more than the order line holds                                                                     |
| `error/missing_print_price`          | Dòng gửi in chưa có đơn giá                                                                      | Good returns posted on an `IN` line with no unit price                                                                        |
| `error/silk_supplier_missing`        | Chưa có nhà in lụa đang hoạt động                                                                | No active Thanh Tùng `silk` supplier exists, or the named counterparty is not that shop                                       |
| `error/allocation_exceeds_payable`   | Số tiền phân bổ vượt quá số còn phải trả                                                         | Supplier payment allocation exceeds the open payable of that `PO` or `IN`                                                     |
| `error/print_job_has_returns`        | Phiếu gửi in đã ghi nhận trả/hư hỏng, không thể hủy phiếu                                        | Sent `IN` cannot cancel after returns or write-offs are recorded                                                              |
| `error/invalid_color_count`          | Số màu trục in phải là số nguyên lớn hơn 0                                                       | Cylinder colour count is not a positive integer                                                                               |
| `error/invalid_spec`                 | Thông số quy cách sản phẩm không hợp lệ                                                          | The product spec is incomplete or internally contradictory                                                                    |
| `error/invalid_route`                | Tuyến hàng phải là Tự sản xuất, Kết hợp hoặc Thương mại                                          | Route is not one of the three §3 values                                                                                       |
| `error/invalid_order_type`           | Loại đơn không hợp lệ cho kiểu in hiện tại                                                       | `order_type` is not allowed for the line's `print_type`                                                                       |
| `error/product_not_found`            | Không tìm thấy sản phẩm                                                                          | Product does not exist or belongs to another customer                                                                         |
| `error/line_not_found`               | Không tìm thấy dòng hàng                                                                         | The named order or quotation line does not exist                                                                              |
| `error/unknown_intent`               | Thao tác không xác định                                                                          | The request names no known action                                                                                             |
| `error/not_scrap_material`           | Mặt hàng không phải phế liệu                                                                     | A scrap sale names an item whose catalog group is not `scrap` or whose unit is not `kg`                                       |
| `error/scrap_sale_not_found`         | Không tìm thấy nghiệp vụ bán phế liệu                                                            | A scrap sale id names no paired stock adjustment and `PT` voucher                                                             |
| `error/scrap_sale_linked`            | Phiếu này thuộc nghiệp vụ bán phế liệu, chỉ hủy từ Kho                                           | A scrap-sale `PT` cannot be cancelled directly from money; cancel its scrap sale on `/inventory` instead                      |
| `refusal/concurrent_edit`            | Dữ liệu đã có người khác cập nhật, vui lòng tải lại rồi thử lại                                  | A PATCH edit names a stale `updatedAt` token, so the newer saved version is kept                                              |
| `refusal/too_many_requests`          | Quá nhiều yêu cầu trong thời gian ngắn, vui lòng thử lại sau                                     | A client exceeds the API rate limit and must wait for the `Retry-After` window                                                |

## 26. Name fields

| Field       | Meaning      | Where it appears                                                                                                                      |
| :---------- | :----------- | :------------------------------------------------------------------------------------------------------------------------------------ |
| `name`      | Short name   | List rows, drawer titles, sidebar, search, every UI surface                                                                           |
| `full_name` | Legal name   | Printed vouchers, contracts, e-invoices; falls back to `name` when empty                                                              |
| `code`      | Machine code | Backend links and joins; hidden on UI except the `DH`, `PT`, `PN`, `TR` labels the money drawer and `Phải thu` subtable already allow |

No table keeps a second short-name column. The employee table drops `short_name`: its old `name` becomes `full_name`, its old `short_name` becomes `name`, and the seed and sidebar read `name`. Adding a `short_name` column to a new table is a regression. All three catalog entities — Partner, Product (`field/product_full_name`, §27), and Material — follow the same global rule: both `name` and `full_name` are mandatory on create/edit (neither may be blank; no auto-fill of `name` from `full_name`); every internal UI layout and every CSV export strictly uses the live short `name`; every external PDF sheet uses `full_name` (defensive fallback to `name` only for unmigrated legacy rows). Read paths keep `name || full_name` defensively so legacy rows with blank `name` never render blank; blank legacy `full_name` normalizes to null until data backfill is discussed with the owner.

## 27. Catalog form labels

The product, print tool, and BOM forms. Field order follows the drawer.

| Code                              | Label                                                       | Meaning                                                                                                                                                                                                                                                                                                                                                                                                              |
| :-------------------------------- | :---------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `field/product_name`              | Tên nội bộ                                                  | The product's short name on the product master, shown across internal UI lists, pickers, tables, and detail headers.                                                                                                                                                                                                                                                                                                 |
| `field/product_full_name`         | Tên chứng từ                                                | The product's mandatory external full name for all external PDF sheets (quotation, order, contract, payment notice, delivery note, purchase order, receipt, silk dispatch, partner debt statement); defensive fallback to short name only for unmigrated legacy rows. Bulk `tui_ngcs` names keep both identical; custom `laminated_pouch`/`laminated_roll` names carry the customer brand naturally inside the name. |
| `action/create_product`           | Thêm sản phẩm                                               | The button that opens the product drawer.                                                                                                                                                                                                                                                                                                                                                                            |
| `field/product_group`             | Nhóm sản phẩm                                               | The product group, one of the four §3 values.                                                                                                                                                                                                                                                                                                                                                                        |
| `field/print_type`                | Kiểu in                                                     | The line's print type, one of the four §7 values.                                                                                                                                                                                                                                                                                                                                                                    |
| `field/pouch_style`               | Kiểu túi                                                    | The pouch style, one of the ten §5 values.                                                                                                                                                                                                                                                                                                                                                                           |
| `field/seal_type`                 | Hàn dọc                                                     | The seal dimension, one of the three §6 values.                                                                                                                                                                                                                                                                                                                                                                      |
| `field/closure`                   | Kiểu miệng                                                  | The closure dimension, one of the five §6 values.                                                                                                                                                                                                                                                                                                                                                                    |
| `field/exception_chips`           | Chip ngoại lệ                                               | The context-sensitive quick-exception chips above `Ghi chú` on `Xin giá`, one of the §30 values.                                                                                                                                                                                                                                                                                                                     |
| `field/features`                  | Tính năng                                                   | The feature dimension, one of the four §6 values.                                                                                                                                                                                                                                                                                                                                                                    |
| `field/handle_type`               | Quai                                                        | The handle dimension, one of the two §6 values.                                                                                                                                                                                                                                                                                                                                                                      |
| `field/length_mm`                 | Chiều dài (mm)                                              | Pouch length in millimetres.                                                                                                                                                                                                                                                                                                                                                                                         |
| `field/width_mm`                  | Chiều rộng (mm)                                             | Pouch width in millimetres.                                                                                                                                                                                                                                                                                                                                                                                          |
| `field/thickness_um`              | Độ dày (µm)                                                 | Film thickness in micrometres.                                                                                                                                                                                                                                                                                                                                                                                       |
| `field/bottom_gusset_mm`          | Đáy (mm)                                                    | Bottom gusset in millimetres.                                                                                                                                                                                                                                                                                                                                                                                        |
| `field/side_gusset_mm`            | Hông (mm)                                                   | Side gusset in millimetres.                                                                                                                                                                                                                                                                                                                                                                                          |
| `field/size_class`                | Cỡ                                                          | The bulk pouch size class, one of the three values below.                                                                                                                                                                                                                                                                                                                                                            |
| `field/colour`                    | Màu                                                         | The stocked colour, one of the eight §3 values.                                                                                                                                                                                                                                                                                                                                                                      |
| `field/material_spec_product_ref` | Chất liệu                                                   | The read-only structure copied from the quotation until BOM rows exist.                                                                                                                                                                                                                                                                                                                                              |
| `field/selling_price`             | Giá bán                                                     | The product's catalogue price.                                                                                                                                                                                                                                                                                                                                                                                       |
| `field/quantity`                  | Số lượng                                                    | A quantity: the material quantity per unit on a BOM row, or the quantity on an order line.                                                                                                                                                                                                                                                                                                                           |
| `field/partner_class`             | Phân loại                                                   | The partner's classification column, distinct from the voucher category that also prints `Phân loại`.                                                                                                                                                                                                                                                                                                                |
| `field/colour_count_suffix`       | màu                                                         | The lowercase counting word printed after the colour-count input, as in `4 màu`.                                                                                                                                                                                                                                                                                                                                     |
| `field/bom_empty`                 | Chưa có định mức                                            | Shown in place of an empty BOM.                                                                                                                                                                                                                                                                                                                                                                                      |
| `action/bom_add_line`             | Thêm dòng                                                   | Adds one BOM row.                                                                                                                                                                                                                                                                                                                                                                                                    |
| `action/bom_remove_line`          | Xoá dòng                                                    | Removes one BOM row.                                                                                                                                                                                                                                                                                                                                                                                                 |
| `action/bom_save`                 | Lưu định mức                                                | Stores the whole BOM.                                                                                                                                                                                                                                                                                                                                                                                                |
| `refusal/price_refused`           | Giá bán bị từ chối; chỉ Giám đốc hoặc Kế toán được đặt giá. | Shown when a role without pricing rights edits the price.                                                                                                                                                                                                                                                                                                                                                            |
| `field/print_tool_code`           | Mã trục                                                     | The cylinder's code on the print tool master.                                                                                                                                                                                                                                                                                                                                                                        |
| `field/print_tool_location`       | Vị trí                                                      | The cylinder's last known location, one of the four §12 values.                                                                                                                                                                                                                                                                                                                                                      |
| `field/contact_name`              | Người liên hệ                                               | Optional partner contact person.                                                                                                                                                                                                                                                                                                                                                                                     |
| `field/contact_phone`             | SĐT liên hệ                                                 | Optional partner contact phone.                                                                                                                                                                                                                                                                                                                                                                                      |
| `field/shipping_address`          | Địa chỉ giao                                                | Customer-role shipping address; refused on non-customer partners.                                                                                                                                                                                                                                                                                                                                                    |
| `action/create_print_tool`        | Thêm trục in                                                | The button that opens the print tool drawer.                                                                                                                                                                                                                                                                                                                                                                         |

| Code                | Label |
| :------------------ | :---- |
| `size_class/large`  | Lớn   |
| `size_class/medium` | Vừa   |
| `size_class/small`  | Nhỏ   |

## 28. Employee master and shared actions

The employee's legal name reuses `field/full_name` in §20, so one concept keeps one label.

| Code                         | Label                            | Meaning                                                                                                                                                                   |
| :--------------------------- | :------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `field/employee_name`        | Tên ngắn                         | The employee's short name, the one the UI shows.                                                                                                                          |
| `field/status`               | Trạng thái                       | The status column of a master table.                                                                                                                                      |
| `field/action`               | Hành động                        | The action column of a master table.                                                                                                                                      |
| `field/new_role`             | Vai mới                          | The role a `Đổi vai` action assigns.                                                                                                                                      |
| `employee_status/active`     | Hoạt động                        | An employee who can sign in.                                                                                                                                              |
| `employee_status/locked`     | Bị khóa                          | An employee whose phone is locked by failed sign-ins.                                                                                                                     |
| `employee_status/inactive`   | Đã ngưng                         | An employee who has left.                                                                                                                                                 |
| `action/create_employee`     | Thêm nhân viên                   | The button that creates an employee.                                                                                                                                      |
| `action/change_role`         | Đổi vai                          | The action that changes one employee's role.                                                                                                                              |
| `action/deactivate_employee` | Cho nghỉ                         | The action that takes an employee out of service.                                                                                                                         |
| `action/unlock`              | Mở khóa                          | The row action that clears a phone lock.                                                                                                                                  |
| `action/cancel`              | Hủy                              | The button that closes a drawer without saving. It is never a state; every document state is `Đã hủy`.                                                                    |
| `action/cancel_voucher`      | Hủy phiếu                        | The button that cancels a posted document with a reason, on the money drawer and on the `Xin giá` drawer. It is not `action/cancel` and not a state.                      |
| `action/submit_quotation`    | Gửi tính giá                     | The submit button of the quotation create drawer. Stores the draft as `quotation_state/pending_price` (`Chờ tính giá`). No arrow suffix: the label prints plain.          |
| `action/close`               | Đóng                             | The button that closes a drawer, a zoom frame, or an inline panel without changing anything.                                                                              |
| `action/export_csv`          | Xuất CSV                         | The button on a list table that downloads every currently filtered row as a UTF-8 BOM `.csv` file that opens cleanly in Excel. Whoever can view the screen can export it. |
| `action/print_preview`       | Xuất / In PDF                    | The button on a printable document detail that opens the in-app Typst PDF preview sheet.                                                                                  |
| `action/download_pdf`        | Tải PDF                          | The button in the PDF preview sheet that downloads the vector `.pdf` file.                                                                                                |
| `action/print`               | In                               | The button in the PDF preview sheet that prints the document via the browser print dialog.                                                                                |
| `refusal/inactive_employee`  | Tài khoản đã ngưng hoạt động     | Shown at sign-in for an employee who has left.                                                                                                                            |
| `refusal/unknown_error`      | Đã xảy ra lỗi. Vui lòng thử lại. | A failed request that carried no `error/*` code, and a refusal code that has no `error/*` row.                                                                            |
| `refusal/stock_count_saved`  | Đã ghi kiểm kê                   | The status strip after one direct count correction is stored.                                                                                                             |

## 29. Production labels

The `/production` board and its drawer. Work-order states, origins, steps, and stock moves keep the
rows of §2.3, §4, §9, and §14; this table adds only what the board and the drawer need.

| Code                                   | Label                                            | Meaning                                                                                                             |
| :------------------------------------- | :----------------------------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| `action/pick_sales_line`               | Chọn dòng đơn…                                   | The empty first option of the sales line select on the create drawer.                                               |
| `action/pick_product`                  | Chọn sản phẩm…                                   | The empty first option of the product select for a stock work order.                                                |
| `action/pick_material`                 | Chọn vật tư xuất…                                | The empty first option of the supplementary material select.                                                        |
| `action/rework`                        | Lên bù                                           | The button on a done work order that opens a rework order on the same sales line.                                   |
| `action/create_work_order`             | Tạo lệnh                                         | The button that opens the create drawer for one work order.                                                         |
| `action/approve_work_order`            | Duyệt xuất VT                                    | The button that moves a draft work order to `ready` and posts its material issue.                                   |
| `action/close_work_order`              | Đóng lệnh                                        | The button that closes a work order whose every step reported, returns the unused material, and moves it to `done`. |
| `action/cancel_work_order`             | Hủy lệnh                                         | The button that cancels a draft work order, or a ready one before any step reports output.                          |
| `action/correct_step`                  | Sửa báo cáo                                      | The button that lowers a stage's running output.                                                                    |
| `action/mark_priority`                 | Đánh dấu ưu tiên                                 | The button that puts one order's card ahead in its column waiting queue.                                            |
| `action/clear_priority`                | Bỏ ưu tiên                                       | The button that removes the priority tag from every card of one order.                                              |
| `action/pause_work_order`              | Tạm dừng lệnh                                    | The button that pauses the whole order and moves its card to the top of its waiting queue with the reason.          |
| `action/resume_work_order`             | Tiếp tục lệnh                                    | The button that clears the pause and returns every card to its own row.                                             |
| `action/issue_work_order`              | Phát                                             | The board button that issues BOM materials and moves a draft card to its first stage waiting queue.                 |
| `action/claim_stage`                   | Nhận                                             | The board button that claims a waiting card and turns it active.                                                    |
| `action/continue_stage`                | Tiếp tục                                         | The board button that re-claims a paused card and turns it active.                                                  |
| `action/report_stage_output`           | Báo SL                                           | The board button that opens the output modal on an active card.                                                     |
| `action/pause_stage`                   | Dừng                                             | The board button that pauses an active card with a required reason.                                                 |
| `action/save_partial_output`           | Lưu tạm                                          | The modal button that adds the day's number and keeps the card active.                                              |
| `action/complete_stage_output`         | Hoàn tất                                         | The modal button that closes the stage and moves the card to the next stage waiting queue.                          |
| `action/complete_and_close`            | Đóng lệnh                                        | The modal button on the final step that closes the stage, closes the order, and removes the card.                   |
| `action/claim_locked`                  | Khóa                                             | The disabled board button on an accessory card held by Gate 2 `Chờ tất toán`.                                       |
| `action/save_materials`                | Lưu vật tư                                       | The button that stores the edited BOM issue quantities of a draft work order.                                       |
| `action/issue_material`                | Xuất bổ sung                                     | The button that posts one supplementary material issue on a ready or running work order.                            |
| `field/work_order_search`              | Tìm lệnh, sản phẩm, khách hàng                   | The search placeholder on the `/production` board.                                                                  |
| `field/progress`                       | Tiến độ                                          | The steps-done column on a work-order card.                                                                         |
| `field/planned_quantity`               | Định mức                                         | The BOM issue quantity of one material line.                                                                        |
| `field/issued_quantity`                | Đã xuất vật tư                                   | The quantity a work order has issued to date.                                                                       |
| `field/returned_quantity`              | Đã trả lại                                       | The unused quantity returned at close or cancel.                                                                    |
| `field/produced_quantity`              | Đã sản xuất                                      | The terminal step's good output.                                                                                    |
| `field/stage_output`                   | Số cuối ngày                                     | The day-end number the accountant adds to one stage's running total.                                                |
| `field/stage_total`                    | Lũy kế                                           | The one running total a stage card and its drawer row show.                                                         |
| `field/pause_reason`                   | Lý do tạm dừng                                   | The required reason a paused order carries, shown on every card of the order.                                       |
| `field/scrap_kg`                       | Phế liệu (kg)                                    | The one scrap weight a stage records at its completion tick.                                                        |
| `field/rework_reason`                  | Lý do lên bù                                     | The required reason note of a rework order.                                                                         |
| `field/work_order_note`                | Ghi chú lệnh                                     | The free note of a work order, and the required reason of a rework order.                                           |
| `field/laminate_target`                | SL ghép (m)                                      | The suggested laminate target in metres, editable at create and while the order is draft.                           |
| `field/created_date`                   | Ngày tạo                                         | The creation date column of a list screen.                                                                          |
| `error/invalid_work_order_state`       | Lệnh sản xuất không cho phép thao tác này        | The action does not fit the work order's state.                                                                     |
| `error/missing_scrap_weigh`            | Chưa cân phế liệu cho bước làm                   | A step reports without its scrap weigh, including an explicit zero.                                                 |
| `error/no_work_steps`                  | Sản phẩm này không có bước làm                   | The product and route produce no workshop step.                                                                     |
| `error/scrap_item_missing`             | Chưa có vật tư phế liệu cho loại này             | No active `scrap` material carries the weighed kind.                                                                |
| `error/invalid_material`               | Vật tư không hợp lệ                              | The named material does not exist or is inactive.                                                                   |
| `error/stage_not_found`                | Lệnh không có bước này                           | The named stage is not on this work order.                                                                          |
| `error/stage_done`                     | Bước này đã hoàn tất                             | A closed stage accepts no further output.                                                                           |
| `error/stage_has_no_output`            | Bước chưa có sản lượng để hoàn tất               | A stage with no running output cannot take the completion tick.                                                     |
| `error/pouch_body_not_ready`           | Chờ màng in và màng trơn sẵn sàng để ghép thân   | Offset pouch lamination waits for the two body film tracks.                                                         |
| `error/pouch_lamination_not_done`      | Hoàn tất ghép thân trước khi cắt túi             | Offset pouch cutting waits for lamination to finish.                                                                |
| `error/pouch_bottom_not_ready`         | Chờ màng đáy rời sẵn sàng để cắt túi             | Offset pouch cutting waits for the separate bottom film track.                                                      |
| `error/accessory_above_cut`            | Số lượng phụ kiện vượt quá số lượng đã cắt       | The accessory total never passes the cut total.                                                                     |
| `error/cut_below_accessories`          | Số lượng cắt không được thấp hơn phụ kiện đã báo | A cut correction never drops below the reported accessories.                                                        |
| `error/cut_not_entered`                | Chưa nhập sản lượng cắt túi                      | Accessories report only after cut has output.                                                                       |
| `error/order_paused`                   | Lệnh đang tạm dừng                               | A paused order accepts no stage report or completion.                                                               |
| `error/employee_not_found`             | Không tìm thấy nhân viên                         | Employee ID does not exist or is inactive                                                                           |
| `error/invalid_employee_name`          | Tên nhân viên không hợp lệ                       | Employee name is empty or longer than 200 characters                                                                |
| `error/invalid_employee_phone`         | Số điện thoại không hợp lệ                       | Employee phone fails the digit and length rules                                                                     |
| `error/invalid_role`                   | Vai trò không hợp lệ                             | Role is missing, unknown, or not assignable from the screen                                                         |
| `error/duplicate_stock_product`        | Mã sản phẩm tồn kho đã tồn tại                   | Stock product code clashes with an existing product                                                                 |
| `error/material_not_found`             | Không tìm thấy vật tư                            | Material ID does not exist                                                                                          |
| `error/partner_not_found`              | Không tìm thấy đối tác                           | Partner ID does not exist or is inactive                                                                            |
| `error/print_tool_not_found`           | Không tìm thấy trục in                           | Print tool ID does not exist                                                                                        |
| `error/weak_password`                  | Mật khẩu phải dài ít nhất 8 ký tự                | A new password shorter than 8 characters                                                                            |
| `production_badge/priority`            | Ưu tiên                                          | The tag on every card of an order the workshop manager marked ahead.                                                |
| `production_badge/awaiting_settlement` | Chờ tất toán                                     | The badge on an accessory card held by a `prepaid` or `postpaid` order with a receivable.                           |
| `production_badge/waiting`             | Chờ làm                                          | The row title over the cards that carry no output, and the stage status before its first number.                    |
| `production_badge/on`                  | Bật                                              | The priority history value after the tag is attached.                                                               |
| `production_badge/off`                 | Tắt                                              | The priority history value after the tag is removed.                                                                |
| `production_filter/all`                | Tất cả                                           | The board filter tab that shows every card.                                                                         |
| `production_filter/stock`              | Bù kho                                           | The board filter tab that shows stock replenishment orders.                                                         |
| `empty/work_orders`                    | Chưa có lệnh sản xuất                            | The sentence the board column shows when it holds no card.                                                          |

## 30. Quotation quick-exception chips

Option A chips on the `Xin giá` drawer, rendered right above `Ghi chú`. Each chip toggles one
standardized note text, and the chips that change the physical spec also update the underlying
spec flags (`zipper` closure on `flat_open_bag`, `tag` in `features`, handle overrides on spout
pouches). Free-text notes stay allowed; the drawer never invents a chip outside this table.

| Code                                     | Label             | Meaning                                                                            |
| :--------------------------------------- | :---------------- | :--------------------------------------------------------------------------------- |
| `quote_exception/no_handle`              | Không quai        | Drop the fitted handle on a 16 mm spout pouch; sets `handle_type` to `none`.       |
| `quote_exception/side_handle`            | Quai hông         | Punch the side handle hole instead of fitting a handle on a 16 mm spout pouch.     |
| `quote_exception/add_fit_handle`         | Thêm Dập quai     | Fit the plastic handle on a 10 mm spout pouch; sets `handle_type` to `fit_handle`. |
| `quote_exception/punch_side_handle`      | Đục Quai hông     | Punch the side handle hole on a plain stand-up pouch.                              |
| `quote_exception/hang_hole`              | Đục lỗ treo       | Punch the hanging hole for shelf display.                                          |
| `quote_exception/add_tag`                | Có Dán tem        | Add the dán tem workshop step; toggles `tag` in `features`.                        |
| `quote_exception/tear_notch`             | Rãnh xé           | Cut the tear notch opener.                                                         |
| `quote_exception/one_way_valve`          | Van 1 chiều       | Fit the one-way degassing valve for coffee.                                        |
| `quote_exception/offset_back_seal`       | Hàn lưng lệch     | Run the offset back seal instead of the centre seal.                               |
| `quote_exception/tin_tie`                | Nẹp thiếc         | Fold the tin-tie reclosure on the mouth.                                           |
| `quote_exception/deep_side_gusset`       | Xếp hông sâu      | Blow the deeper side gusset on a vest bag.                                         |
| `quote_exception/standing_bottom_gusset` | Xếp hông đáy đứng | Add the standing bottom gusset on a die-cut bag.                                   |
| `quote_exception/folded_header`          | Ép đầu gập        | Heat-seal the folded header on a taped bag.                                        |
| `quote_exception/vent_holes`             | Lỗ thông hơi      | Punch vent holes so stacked bags do not balloon.                                   |
| `quote_exception/zipper_mouth`           | Miệng zipper      | Close with a zipper on a flat open bag; sets `closure` to `zipper`.                |
| `quote_exception/tube_side_gusset`       | Xếp hông màng ống | Blow the tube-film side gusset on a flat open bag.                                 |

## 31. Delivery note labels

The `/delivery` screen, its candidate board, and its note drawer.
State labels stay in §2.3 and the refusal labels in §25.

| Code                              | Label           | Meaning                                                                                            |
| :-------------------------------- | :-------------- | :------------------------------------------------------------------------------------------------- |
| `field/delivery_candidates`       | Chờ giao        | The sub-tab that lists orders with a deliverable quantity.                                         |
| `field/order_code`                | Đơn hàng        | The order a delivery candidate or note belongs to.                                                 |
| `field/delivery_code`             | Mã phiếu giao   | The delivery note's `PX` code.                                                                     |
| `field/deliverable_quantity`      | Có thể giao     | The quantity the line can still deliver.                                                           |
| `field/delivered_quantity`        | Đã giao         | The quantity already posted on `delivery_done` notes.                                              |
| `field/proof_photo`               | Ảnh phiếu giao  | The photo of the signed paper slip.                                                                |
| `action/save_return_draft`        | Lưu nháp trả    | Stores a supplier return without its proof photo as a `receipt_draft`; posting it needs the photo. |
| `action/choose_photo`             | Chọn ảnh        | Opens the file picker for the signed-slip photo.                                                   |
| `action/deliver_order`            | Giao hàng       | Opens the delivery drawer for a ready order.                                                       |
| `action/confirm_draft_delivery`   | Chốt giao       | Opens the delivery drawer for an order with an active draft note.                                  |
| `action/print_delivery_before`    | In phiếu trước  | Saves a draft delivery note and opens its A5 print preview.                                        |
| `action/replace_photo`            | Đổi ảnh         | Replaces the signed-slip photo on a draft delivery note.                                           |
| `action/view_photo`               | Ảnh             | Opens the signed-slip photo preview.                                                               |
| `field/delivery_batch_qty`        | SL giao đợt này | Section heading for per-line delivery quantities in the drawer.                                    |
| `field/delivery_previous_batches` | Các đợt đã giao | Section heading for prior completed delivery notes of the same order.                              |
| `field/delivery_in_transit`       | Đang đi giao    | Status prefix for an order with a draft delivery note out for signature.                           |

| Code                                 | Label         | Meaning                                                                   |
| :----------------------------------- | :------------ | :------------------------------------------------------------------------ |
| `delivery_block/ready`               | Sẵn sàng giao | The candidate passes the payment, work-order, silk, and accessory checks. |
| `delivery_block/delivery_unpaid`     | Chưa thu đủ   | A `prepaid` or `postpaid` order still owes money.                         |
| `delivery_block/silk_job_pending`    | Chờ in lụa    | A silk print job line of the order is unreturned.                         |
| `delivery_block/accessories_pending` | Chờ phụ kiện  | An accessory step on the line is not done.                                |
| `delivery_block/work_order_open`     | Chờ lệnh SX   | A `prepaid` or `postpaid` line still has a work order that is not done.   |

## 32. Mobile Director-first shell

The phone-only shell (`<= 768px`): Overview, Director expense approval, and the streamlined production floor. Desktop (`> 768px`) keeps its existing screens and controls.

| Code                        | Label                                                                 | Meaning                                                                                  |
| :-------------------------- | :-------------------------------------------------------------------- | :--------------------------------------------------------------------------------------- |
| `mobile/overview`           | Tổng quan                                                             | The mobile bottom-nav first tab and Overview page title.                                 |
| `mobile/approve_expense`    | Duyệt chi                                                             | The mobile bottom-nav tab, page title, and approve button for Director expense approval. |
| `mobile/more`               | Xem thêm                                                              | The mobile bottom-nav tab and read-only screen directory.                                |
| `mobile/read_only_banner`   | Chỉ xem trên điện thoại — thao tác thay đổi dữ liệu làm trên máy tính | The subtle read-only notice on the mobile directory and locked screens.                  |
| `mobile/pending_expense`    | phiếu chi chờ duyệt                                                   | The pending `PC` count phrase on the Director Overview banner.                           |
| `mobile/no_pending_expense` | Không có phiếu chi chờ duyệt                                          | The green strip on Overview when no unapproved `PC` remains.                             |
| `mobile/total`              | Tổng                                                                  | The prefix before the pending `PC` amount total on Overview.                             |
| `mobile/money_debts`        | Tiền & Công nợ                                                        | The Overview 2×2 money and debt KPI section title.                                       |
| `mobile/workshop_today`     | Nhịp xưởng hôm nay                                                    | The Overview order and production count section title.                                   |
| `mobile/attention`          | Cần để ý                                                              | The Overview actionable-alert section title.                                             |
| `mobile/no_attention`       | Không có việc cần chú ý                                               | The Overview empty state when there is no paused job or delivered-unpaid order.          |
| `mobile/running`            | Đang chạy                                                             | The Overview production count for active stage cards.                                    |
| `mobile/claim_job`          | Nhận việc                                                             | The mobile production-floor claim button.                                                |
| `mobile/report_output`      | Báo sản lượng                                                         | The mobile production-floor button that opens the output sheet.                          |
| `mobile/admin_on_desktop`   | Thao tác quản lý làm trên máy tính                                    | The note on the mobile production floor explaining admin actions stay on Desktop.        |
| `mobile/reject_action`      | Từ chối                                                               | The mobile approval detail button that reveals the mandatory rejection reason.           |
| `mobile/confirm_reject`     | Xác nhận từ chối                                                      | The confirm button that cancels an unapproved `PC` with its rejection reason.            |
| `mobile/empty_approvals`    | Không còn phiếu chi chờ duyệt                                         | The empty state on the mobile approval queue once every pending `PC` is cleared.         |
| `mobile/back`               | ← Quay lại                                                            | The back control from an approval detail to the queue.                                   |
| `field/creator`             | Người tạo                                                             | The creator name field on the mobile approval detail.                                    |
| `field/recipient`           | Đối tượng                                                             | The recipient or subject field on the mobile approval detail.                            |
| `field/scrap_kind`          | Loại phế liệu                                                         | The scrap kind select label on the mobile production output sheet.                       |
| `field/general_note`        | Ghi chú                                                               | The generic note label on the mobile approval and order detail cards.                    |
| `action/slit_film`          | Chia cuộn                                                             | Slits a plain film roll into narrower cut rolls and an optional offcut roll.             |
| `field/offcut_roll`         | Cuộn dư                                                               | Marks a Type 2 leftover film roll created by slitting.                                   |
| `field/prefer_offcut`       | Ưu tiên dùng                                                          | Highlights an offcut roll that covers the requested width.                               |
| `mobile/nav_label`          | Điều hướng di động                                                    | The accessible label for the mobile bottom navigation bar.                               |
