# Order flow specification (quotation, sales, production & delivery)

Defines the domain model, state machines, invariants, and refusal conditions for Quotations (`quotation`: `BG`, screen `Xin giá`), Sales Orders (`sales_order`: `DH`, screen `Đơn hàng`), Work Orders (`work_order`: `SX`), and Delivery Notes (`delivery`: `PX`).

---

## 1. Quotation (`quotation`: `BG` / `Xin giá`)

Independent request-for-price workflow strictly for **uncataloged custom specs (not yet in `/catalog`) OR existing unpriced catalog SKUs (`selling_price === null`) across `single_film_pouch`, `laminated_pouch`, and `laminated_roll`**. Stocked `tui_ngcs` ALWAYS holds catalog inventory + price list and creates `Đơn hàng` directly (`tui_ngcs` is **refused** on `Xin giá` with `400 mixed_product_group`). Follows ERPNext `Quotation` -> `make_sales_order`.

### 1.1 Shape & rules

- **Code**: `BG-YYMM-NNN` (allocated via `allocateCode`, never reused).
- **Customer (`customer_id`)**: MUST be active and hold role `customer` (`400 invalid_customer`; `sales` restricted to `salesperson_id === me.id`).
- **Custom Spec Cohesion vs Bulk Brand Cohesion (`quotation_line`)**:
  - Every quote holds $\ge 1$ lines strictly sharing **one `product_group`** (`400 mixed_product_group`, excluding `tui_ngcs`) and **one `print_type`** (`400 mixed_print_type`). Once line 1 is added in UI, other group chips lock until lines are cleared.
  - **Custom groups (`laminated_pouch`, `laminated_roll`)**: A single quotation represents **one identical physical specification** (`pouch_style`, `seal_type`, `closure`, `handle_type`, dimensions, `features`, `material_spec`). Multiple lines exist strictly for print-design variants sharing that exact physical spec (`400 invalid_spec` if lines differ physically) and share **one uniform quoted `unit_price` and `MOQ`**. `Thương hiệu` is required at quotation creation and **every newly minted custom `product_name` must contain that `Thương hiệu` naturally inside the name** (`400 invalid_spec` / `missing_brand` otherwise); the name is typed as-is and never auto-suffixed into `Name - Brand` form. The short `name` drives internal UI while the external `full_name` (empty falls back to `name`) drives printouts and handover exports; converted `Product` rows bind `product.customer_id = quotation.customer_id`.
  - **Bulk group (`single_film_pouch`)**: Requires one quote-level `Thương hiệu` (`400 missing_brand`; different brands split into separate quotes). Lines under that shared brand **may carry different sizes/pouch specs**, each priced with its own `unit_price` and `MOQ`; converted `Product` rows keep `product.customer_id = null`.
- **Existing SKU vs New Product Line**:
  - Either selects an existing unpriced catalog `product_id` (`selling_price === null`, inheriting its name & spec; only for eligible `Xin giá` groups, never `tui_ngcs`),
  - OR captures new uncataloged `product_name` (`1..200` chars, unique folded `name_key` checked immediately on quote creation/update against existing `product` rows -> `409 duplicate_name`) plus full physical `spec_json` including `material_spec` (validated against `catalog.md §3`).
- **Print & Tool Capture**:
  - `rotogravure`: Header stores `has_cylinder` (`Đã có trục | Chưa có trục`) and `color_count` (`Số màu`, integer $\ge 1$ mandatory when `Chưa có trục`). On pricing, when `Chưa có trục`, QLSX/Director enters `cylinder_unit_price` and `cylinder_quantity` defaults from `color_count` (`Trục in = cylinder_quantity × cylinder_unit_price`). When `Đã có trục`, `cylinder_quantity = 0`.
  - `offset`: QLSX/Director enters optional one-time lump-sum `plate_fee` (`Khuôn in`).
  - `silk_screen` / `no_print`: Zero cylinder or plate fields (`cylinder_quantity = 0`, `plate_fee = 0`).
- **Quantity & Precision**: `quantity_micros` and quoted `moq_micros` follow the unit table in [glossary.md §3](glossary.md); a `piece` line is a whole integer and `kg` or `meter` allows decimals (`400 invalid_quantity`).

- Each quote line records `strictSize` (default `false`, “Khách chỉ định cứng kích thước”). Conversion copies it to the sales line spec. It can differ across print variants with the same physical dimensions.
- While pricing rotogravure quotes, the director and workshop manager see available shared film and its catalog width where known, for flexible lines only. Offset quotes skip width steering, since front and back can use separate rolls. See [supply.md §2](supply.md).

### 1.2 State machine & conversion

```
                 ┌───────────────┐  REJECT / CANCEL  ┌──────────────────────────┐
                 │ pending_price ├──────────────────>│ rejected / cancel         │ (Terminal)
                 └───────┬───────┘                   └──────────────────────────┘
       ENTER_QUOTE_PRICE │                            ▲
                         ▼                            │ DECLINE / CANCEL / EXPIRE
                 ┌───────────────┐                    │
                 │    priced     ├────────────────────┘
                 └───────┬───────┘
        CONVERT_TO_ORDER │ (Creates/prices Product SP-NNNNN + Draft DH-YYMM-NNN)
                         ▼
                 ┌───────────────┐
                 │   converted   │ (Terminal)
                 └───────────────┘
```

| State (`state`) | UI Label      | Semantic Meaning & Transition Authority                                                                                                                                                                                                                                                                                                                                                                         |
| :-------------- | :------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pending_price` | Chờ tính giá  | Submitted by `sales` (own), `accountant`, or `director`. Spec editable while `pending_price`. QLSX (`workshop_manager`) or `director` enters line `unit_price > 0`, `moq > 0`, and cylinder/plate quote (`POST /api/sales/quotations/:id/price` -> `priced`), or rejects with `rejection_reason` (`pending_price -> rejected`). Creator/`sales`/`accountant`/`director` may cancel (`pending_price -> cancel`). |
| `priced`        | Đã có giá     | Re-pricing/spec edits locked; stamps `priced_at` and `expires_at` = 15 calendar days in `Asia/Ho_Chi_Minh`. Unconverted quotes past `expires_at` evaluate & lazily persist as `expired` (`400 quotation_not_convertible`). Customer decline (`sales` own/`accountant`/`director`) marks `rejected` with reason; manual close marks `cancel`.                                                                    |
| `converted`     | Đã chuyển đơn | Terminal. Converted via `POST /api/sales/quotations/:id/convert`.                                                                                                                                                                                                                                                                                                                                               |
| `rejected`      | Từ chối       | Terminal. Rejected during pricing or declined by customer; stays in `Xin giá`.                                                                                                                                                                                                                                                                                                                                  |
| `expired`       | Hết hạn       | Terminal after 15 days without conversion; stays in `Xin giá`.                                                                                                                                                                                                                                                                                                                                                  |
| `cancel`        | Đã hủy        | Terminal manual cancellation; stays in `Xin giá`.                                                                                                                                                                                                                                                                                                                                                               |

- **Conversion (`CONVERT_TO_ORDER` / ERPNext `make_sales_order`)**:
  - Authorized for `director`, `accountant`, and `sales` (own customer).
  - Enforces `state === 'priced'` and `!isExpired` (`400 quotation_not_convertible`), active customer (`400 invalid_customer`), `brand` when bulk (`400 missing_brand`), and requested order quantity per line $\ge$ quoted `moq` (`400 below_moq`).
  - Atomically:
    1. If `line.product_id` is null, creates active catalog `Product` (`SP-NNNNN`, `selling_price = line.unit_price`, carrying `material_spec` solely as a pre-BOM read-only reference, `customer_id = quotation.customer_id` with customer `Thương hiệu` naturally inside the product name (short `name` + external `full_name`) for `laminated_pouch`/`laminated_roll` or `customer_id = null` for `single_film_pouch`, plus `pending_plate_fee = quotation.plate_fee` if `offset` and > 0). If `line.product_id` references an existing unpriced catalog row, sets its `selling_price = line.unit_price` (and `pending_plate_fee` if `offset`).
    2. Creates one `sales_order` (`DH-YYMM-NNN`) in `draft` linked via `quotation_id` (`sales_order.brand = null` on custom groups since brand sits in `product.name`; `sales_order.brand = quotation.brand` on `single_film_pouch`).
    3. Transfers tooling & initial `order_type`:
       - `rotogravure` + `Chưa có trục` -> `order_type = 'new_print'`, `cylinder_quantity`, `cylinder_unit_price`.
       - `rotogravure` + `Đã có trục` -> `order_type = 'reprint'`, `0` cylinder fee.
       - `offset` -> `order_type = 'new_print'`, carries quoted `plate_fee` once (`0` on later direct orders).
       - `silk_screen` -> `order_type = 'new_print'`, `0` tool charge.
       - `no_print` -> `order_type = null`, `0` tool charge.

---

## 2. Sales order (`sales_order`: `DH` / `Đơn hàng`)

Root commercial order exclusively for **already-cataloged, already-priced products** when the customer places a real order. Never holds unpriced inquiries or declined quotes. Owns receivable balances, child work orders (`SX`), purchase orders (`PO`), and silk print jobs (`IN`). **Creation ALWAYS lands in `draft`** (`state = 'draft'`; never auto-confirms straight to `sale`).

### 2.1 State machine

```
                  ┌───────────────┐
                  │     draft     │ (Chờ cọc / Chờ chốt, blocked from PO/IN/SX)
                  └───┬───────┬───┘
       CONFIRM_ORDER  │       │  CANCEL_DRAFT
  (passes Gate 1 +    ▼       ▼
   Confirm rules) ┌─────────┐ ┌─────────┐
                  │  sale   │ │ cancel  │ (Terminal)
                  └───┬─────┘ └─────────┘
          CANCEL_SALE │            ▲
                      └────────────┘
```

| State (`state`) | Semantic Meaning                                                                                                                                        | UI Label Logic                                                                                                                                                             |
| :-------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `draft`         | Created (or converted from `Xin giá`) with priced catalog products; accepts `PT` deposit allocations on `prepaid`, blocked from `Tuyến`/`PO`/`IN`/`SX`. | Shows `Chờ cọc` while `prepaid` Gate 1 deposit is unpaid; shows `Nháp` (ready for `Chốt đơn`) on `postpaid`, `credit`, or once Gate 1 deposit clears.                      |
| `sale`          | Confirm + Gate 1 passed (ERPNext `To Deliver`, docstatus 1). Receivable ledger opens and downstream fulfillment unlocks.                                | `Đã chốt` on `Đang thực hiện` (until `full`); `Đã giao (chờ thu)` on `Đã giao — Chờ thu` once `full` with `order_receivable > 0`; `Hoàn thành` once `full` and fully paid. |
| `cancel`        | Terminal state. Record cannot be revived or edited. `DH` code never reused.                                                                             | `Đã hủy`.                                                                                                                                                                  |

**State Transition Matrix**:

| From    | Action / Event  | To       | Required Preconditions                                                                                                                                                                                                                                                                          |
| :------ | :-------------- | :------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `draft` | `CONFIRM_ORDER` | `sale`   | Refreshes `payment_mode` from `partner` if changed while `draft`; passes all Confirm Gate checks AND **Gate 1** (`prepaid` deposit met, or `postpaid`/`credit` bypass); clears `product.pending_plate_fee` on carried `offset` SKUs once confirmed.                                             |
| `draft` | `CANCEL_DRAFT`  | `cancel` | Cancelled by creator, `sales` (own), `accountant`, or `director` (requires `order_paid === 0` after unlinking/cancelling `PT`; only `accountant` or `director` unlink a posted `PT`, [money.md §4](money.md)). Keeps `product.pending_plate_fee` intact because the order never reached `sale`. |
| `sale`  | `CANCEL_SALE`   | `cancel` | `director` authority only; refused with `409 live_children` listing live child documents newest-first (`IN`, `PO` and the `PN` under a `PO`, `SX`, and `PX`). Does not restore `product.pending_plate_fee` ([money.md §3.1](money.md) owns the plate rule).                                     |

The guard covers every kind in that list. A `PO` that is not `cancel`, an `IN` line of a job that is not `cancel`, an `SX` in `draft`, `ready`, or `in_progress`, and a `PX` in `delivery_draft` or `delivery_done` are live children now; a `PN` lives under its `PO`, so the `PO` carries it. `sales` builds the `SX` part of the guard from `work_order.sales_order_id` directly, because `production` depends on `sales` and a `production` import would close a cycle. A stock `SX` carries no `sales_order_id` and never blocks a cancel, and a `done` or `cancel` `SX` is not live.

### 2.2 Multi-line scope, tooling & confirm gate invariants

1. **Active Customer**: Partner holds role `customer` and `status === 'active'` (`400 invalid_customer`).
2. **Non-Empty & Priced Catalog Lines**: $\ge 1$ line (`400 empty_order`). Every product is `active`, priced (`unit_price > 0`, `400 line_missing_price`). On `draft`, `sales` inherits catalog `selling_price` and may only adjust `tui_ngcs` at or above list (`400 invalid_unit_price` below list); `accountant` and `director` preserve quoted/catalog prices cleanly unless explicitly overriding. There is one current `selling_price` per product, with no volume tier and no wholesale flag, so no wholesale branch exists. Every line follows one short-delivery rule: a customer never keeps part of a batch and then cancels, so no branch is built for that case.
3. **Single Group, Single Print Type, Spec/Brand Cohesion & Customer Scope**:
   - All lines MUST share **one `product_group`** (`400 mixed_product_group`) and **one `print_type`** (`400 mixed_print_type`). Enforced on `draft` save/update, on `CONFIRM_ORDER`, and on every confirmed `sale` edit (§2.3 item 2).
   - **Custom orders (`laminated_pouch`, `laminated_roll`)**: Belong exclusively to their owning customer (`400 invalid_customer_product` if `product.customer_id !== null && product.customer_id !== order.customer_id`). Multi-line custom orders MUST share **one identical physical spec** (`material_spec`, `pouch_style`, `seal_type`, `closure`, `handle_type`, dimensions, `features`), differing only across print-design SKUs (`400 mixed_spec` when different physical custom sizes/specs mix).
   - **Bulk orders (`tui_ngcs`, `single_film_pouch`)**: Lines may mix different sizes/colours under **one shared order-level `Thương hiệu`** (separate brand = separate order). Order views label `Sản phẩm · Thương hiệu` cleanly so customers' bulk orders remain distinguishable.
   - Order-level `route` (`Tuyến`): applies to `laminated_pouch` ONLY, stays `null` on `draft` and at `Chốt đơn`, and is set/switched after `Chốt đơn` via `POST /api/sales/orders/:id/route` before live `PO`/`SX` (`400 missing_route` if `PO`/`SX` attempted without `route`; `/route` enforces active BOM `400 product_not_saleable` for `in_house`/`combine`/`trading+tag`, `>= 1` accessory on `combine`, and forbids `spout`/`handle` on `trading`). Stocked `tui_ngcs` enforces active BOM at `Chốt đơn` (`400 product_not_saleable`); `laminated_roll` enforces active BOM before `PO`/`SX` kickoff; `single_film_pouch` needs no BOM.
4. **UOM Quantity Rule**: the unit table in [glossary.md §3](glossary.md) owns the precision; a fractional `piece` line refuses `400 invalid_quantity`.
5. **Thương hiệu (`brand`)**: Bulk groups (`tui_ngcs`, `single_film_pouch`) MUST specify single order-level `Thương hiệu` (`400 missing_brand`); bulk product names carry no brand. Custom groups leave `brand` empty on `Đơn hàng` because their customer `Thương hiệu` already lives naturally inside the product name (short `name` + external `full_name`).
6. **Tooling & Order Type (`order_type`) Rules**:
   - `no_print`: No `order_type`, no `design_file_key`, and zero cylinder/plate fee.
   - `silk_screen`: Requires `order_type` + `design_file_key`; zero cylinder or plate charge.
   - `rotogravure`: Requires `order_type`. Cylinder fee billing follows [money.md §3.1](money.md). `sales` never enters arbitrary cylinder prices; `reprint` and `reprint_edit` refuse a nonzero cylinder charge with `400 invalid_tool_charge`. This field is the order's tool charge and freezes at `Chốt đơn`; a cylinder added after `sale` is a separate charge, never this field ([money.md §3.1](money.md) owns it).
   - `offset`: Plate fee billing follows [money.md §3.1](money.md). This section owns the direct-reorder refusal: a reorder created directly on `Đơn hàng` carries `plate_fee = 0` and refuses a nonzero manual `plateFee` with `400 invalid_tool_charge`.
7. **Design File (`design_file_key` header + per-line variant)**:
   - `new_print` and `reprint_edit` MUST carry `design_file_key` (`400 missing_design_file`), either at order level or individually per line (`sales_order_line.design_file_key`) when multiple print-design variants share one custom order.
   - `reprint`: Auto-resolves `design_file_key` from the latest `sale`/`completed` order matching `(customer_id, product_id)` (plus `brand` for bulk stock items). If no prior design exists in v3 history (e.g., carried v1 customers), user may attach/enter `design_file_key` directly on the order; still empty at Confirm refuses with `400 missing_design_file`.
   - Uploading a design: the create/edit drawers and the order view drawer show one minimal thumbnail/upload frame (click, drag-and-drop, or clipboard paste; PNG, JPG, WebP, PDF, at most 10 MiB, magic-byte verified) that stores the file in R2 and fills `design_file_key` with an immutable `design-file-*` key. The view drawer attaches or replaces in one step and saves the order immediately when the role holds `attach_or_replace_design_file`; read-only roles see only the thumbnail and zoom view. A `design/tên-file` legacy path carried over from v1 keeps working through the API and migrated records. A forged or missing `design-file-*` key is refused (`400 invalid_design_file`); legacy text is never storage-checked. R2 design files are kept 3 years (1095 days, weekly `purgeExpiredMedia` sweep) so `reprint` within that window resolves them; an older purged key behaves like any missing `design-file-*` key (`400 invalid_design_file` on resolve, re-attach to proceed).
8. **Gate 1 (`draft` → `sale`)**:
   - `prepaid`: Checked at `CONFIRM_ORDER` using posted `PT` allocations (`money.md §3.2`).
   - `postpaid` and `credit`: Bypass Gate 1 unconditionally at `CONFIRM_ORDER`.
9. **Material reservations**. Confirming an in-house laminated pouch line holds available BOM material up to its planned demand. If the route is selected after confirmation, the hold starts when the director selects in-house. Orders can confirm at zero stock. See [supply.md §2](supply.md) for release rules. A `tui_ngcs` order can confirm at zero stock and wait for a stock PO, whose remaining quantity appears in `Đang về`.

### 2.3 Order modification rules

1. **In `draft`**: `sales` (own customers), `accountant`, and `director` edit allowed fields and lines. Whenever `order_paid > 0` on `draft`, `customer_id` is locked and edits dropping `amount_to_collect < order_paid` are refused (`400 amount_below_paid`). **`workshop_manager` NEVER creates, edits, or cancels `Đơn hàng` (`403 no_permission`)**.
2. **In `sale` (Before Live Child Documents Exist)**: Only `director` and `accountant` may edit quantities and other commercial fields (`customer_id` ALWAYS locked; requires `Lý do sửa` in `change_log`; refuses dropping `amount_to_collect < order_paid`; re-validates group, print type, physical spec, and customer ownership exactly as a `draft` save does, so a confirmed edit never creates a mixed order). A line `unit_price` and the tooling charge are not among those fields: item 4 freezes both from `sale` (`400 price_locked_after_sale`). `workshop_manager` only sets/switches `Tuyến` via `/route` before any **live** `PO` or `SX` exists (cancelled child docs do not permanently lock).
3. **In `sale` (After Live Child Documents Exist)**: All child-locked lines, core commercial fields, and `design_file_key` replacements are immutable (`400 line_locked_by_child`). To change, Director cancels live child docs newest-first, then cancels the order.
4. **Price freezes at `Chốt đơn`**: From `sale` on, nobody edits a line `unit_price` or the tooling charge, with or without a reason (`400 price_locked_after_sale`). Quantities correct under item 2's reason rule, and the line amount recomputes from the frozen prices. A price agreed after `Chốt đơn` means a new order: the Director cancels this one first, which is refused while live children exist (`409 live_children`). A new cylinder after `sale` is a separate tool charge, not a price edit ([money.md §3.1](money.md) owns that charge).
5. **Every save leaves every line priced**: A `draft` or `sale` edit is refused while any line carries no `unit_price` and its product carries no `selling_price` (`400 line_missing_price`), the same priced-line invariant §2.2 item 2 sets at `Chốt đơn`. The save never invents a price, and the refusal names no amount because there is none.

### 2.4 Mathematical invariants & completion rules

- **Line Amount (`line_amount`)**: Rounded per line so displayed line amounts equal `Tổng tiền` reliably:
  $$\text{line\_amount} = \text{round}(\text{qty} \times \text{unit\_price})$$
- **Settled Quantity (`settled_qty`)**: The bill follows the quantity that will physically leave the factory, never the ordered quantity once production closes.
  - A production line's quantity to be delivered is the good output on the terminal converting step (`cut` for a pouch, `laminate` for a roll) summed across every `SX` on the line. While any work order on the line is still open (`sales_line_ledger.open_work_orders > 0`), `settled_qty` stays at `ordered_qty` even when partial output already exists, so the bill never shrinks to a partial run mid-production. `settled_qty = produced_qty` applies only after every work order on the line closes (`open_work_orders = 0`), and `settled_qty = ordered_qty` while none exists.
  - A stock `Túi NGCS` line and a supplier-purchase line always deliver exactly `ordered_qty`, so their `settled_qty` is `ordered_qty`.
  - The line's produced quantity and its open `SX` count live in one `sales_line_ledger` row, written for the line by production through the sales command in the same batch as the work order change.
- **Amount to Collect (`amount_to_collect`)**:
  $$\text{amount\_to\_collect} = \text{round}\big((\sum \text{line\_amount}(\text{settled\_qty}, \text{unit\_price}) + \text{tool\_cost}) \times (1 + \text{VAT\_RATE}/100)\big)$$
- **Open Receivable (`order_receivable`) & Overpayment (`Cần hoàn khách`)**:
  $$\text{order\_receivable} = \max(0, \text{amount\_to\_collect} - \text{order\_paid})$$
  Opens for **`prepaid`, `postpaid`, and `credit`** once `state === 'sale'`. If `order_paid > amount_to_collect`, `order_receivable` is `0` while excess payment shows as `Cần hoàn khách`. A short production run is not an overpayment case, because the bill already follows the quantity to be delivered; an overpayment comes only from a cancellation or an explicit over-collection.
- **Gate 2 (Accessory Steps)**: Owned by [money.md §3.3](money.md). Delivery payment is a separate rule in §4.1.
- **Computed Completion Flags** (evaluated only after production closes on the line):
  - `full = true`: When $\sum \text{net\_delivered\_qty} \ge \text{settled\_qty}$ **and** every work order on the line is closed (`open_work_orders = 0`). A line that reaches its ordered quantity while a work order is still running is not `full`: the remaining output may still arrive.
  - `completed = true`: When `full === true` **AND** `order_receivable === 0`. A delivered `postpaid` or `credit` order with `order_receivable > 0` remains in `Đã giao — Chờ thu` until paid in full.

### 2.5 Sales report (`Báo cáo bán hàng`)

The sales report answers what each customer bought in one month. It opens from `/sales` through a `Báo cáo` action on the toolbar; it is not a ninth Desktop nav hub. The route is `/sales/report` and the screen renders inside the sales module.

- **Period.** One calendar month, chosen by the reader.
- **Rows.** One row per customer. A dual-role partner is never netted against its supplier side, so its customer row stands alone.
- **Columns.** Delivered quantity, revenue before VAT, VAT, and total. Revenue is before VAT with VAT in its own column.
- **Source.** Every quantity and amount reads `delivery_done` `PX` only, never the confirmed order. A `delivery_draft` or a cancelled delivery contributes nothing.
- **Empty months.** A customer with no delivery in the period has no row.
- **Scope.** `sales` sees only its own customers; the director and the accountant see all ([roles.md §1](roles.md)).

---

## 3. Work order (`work_order`: `SX`)

Represents workshop processing for one confirmed `sales` order line (`Gate 1` & `Tuyến` passed) or stock replenishment run.

### 3.1 Origins

- `sales`: Driven by a `sales_order_line_id`. Issues BOM & dispatches machine steps -> Terminal converting output (`laminate` on `laminated_roll`; `cut` on `in_house`) posts `production_in` -> Delivers finished output.
- `stock`: Driven by stock replenishment (exclusive to `tui_ngcs`). Plain printed film laminated/cut into blank pouches posting `production_in` back into warehouse stock.
- A work order copies its product, product group, print type, route, and quantity at creation. The step plan and the BOM issue plan freeze at creation; the customer price never moves with a work order.

### 3.2 State machine

| State (`state`) | Semantic Meaning                                                                                                                                                                                                                             |
| :-------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `draft`         | `Nháp lệnh` created by Workshop Manager / Director; BOM issue quantities and the laminate target are editable, and nothing has left the warehouse.                                                                                           |
| `ready`         | `Sẵn sàng`; `Phát` moved the order here and issued every BOM line at once (`stock_ledger_entry.move = 'issue'`, no reservation). Insufficient stock refuses the whole approve (`400 insufficient_raw_material`) and the order stays `draft`. |
| `in_progress`   | `Đang làm`; at least one stage carries output. A supplementary `issue` may post here or in `ready` as soon as a shortage appears.                                                                                                            |
| `done`          | `Xong`; every stage took its completion tick and `Đóng lệnh` posted one `issue_return` for the unused quantity of each material.                                                                                                             |
| `cancel`        | `Đã hủy`; allowed from `draft`, or from `ready` before any stage carries output, and a `ready` cancel posts the atomic `issue_return` for every issued quantity (`400 work_order_has_output` otherwise).                                     |

Rework uses a standard new `SX` started from the done order's `Lên bù` action (reason in `Ghi chú`, editable draft BOM issues, and `correct_step_report` on the overstated prior terminal stage so summed `produced_qty` never double-bills). The done order's drawer, still open after `Đóng lệnh`, is the entry point.

**Laminate target.** `work_order.laminate_target_micros` stores the laminate target in metres for plans
with a `laminate` step (`null` when the plan skips laminate). The app auto-suggests it at creation
from the product cut pitch (`order quantity × cut_pitch_mm / 1000`, in metres); the user decides and
may edit it during create and while the order is `draft`. It is a planning target only: completing a
stage below its target is allowed (the shortfall is waste, recorded through the scrap weigh).

**Active vs waiting.** `work_order_stage.claimed_at` distinguishes an active card from a waiting card
and is never inferred from reported output in code. `Nhận` stamps it (the card turns active);
`Dừng` clears it (the card returns to the waiting queue); completing a stage stamps the next stage
only when work continues there. In-flight orders that predate the column keep their meaning through
the backfill: a stage with output counts as active, a stage without output as waiting, unless the
order is paused.

### 3.3 Desktop stage entry

- The board has four columns, `Lệnh sản xuất` for draft orders plus `Ghép màng`, `Cắt túi`, and
  `Phụ kiện`. One card exists per order at its current stage: a draft card sits in `Lệnh sản xuất`,
  and a live order sits in exactly one stage column, moving forward as stages complete. An order
  whose plan has no laminate step never appears in `Ghép màng`. Done and cancelled orders carry no
  card, and there is no done column.
- Draft column (`Lệnh sản xuất`): a flat list of draft orders. The `Phát` button (director,
  workshop_manager) issues BOM materials and moves the card to the first stage waiting queue.
- Stage columns: a waiting card carries `Nhận` (or `Tiếp tục` when the order is paused) for
  director/workshop_manager/accountant, who claim on Desktop on behalf of factory workers; the accountant
  reports through the same `Báo SL` modal. The accessories card of a `prepaid` or `postpaid`
  order with a receivable stays locked with `Khóa` under Gate 2 `Chờ tất toán`. An active card carries `Báo SL`
  for director/workshop_manager/accountant and `Dừng` for director/workshop_manager/accountant.
- `Báo SL` adds the day's number cumulatively: `Lưu tạm` keeps the card active, while `Hoàn tất`
  closes the stage with one scrap weigh (zero allowed) and moves the card to the next stage waiting
  queue, or closes the order with `Hoàn tất & Đóng lệnh` on the final step. Completion is allowed
  even when the total lands below target; the shortfall is waste. Closing the order posts one
  `issue_return` per material for the unused quantity, removes the card, and opens the done
  order's drawer (`Xong`) so correction and `Lên bù` stay reachable.
- `Dừng` requires a reason, clears the claim, and moves the card to the top of its stage waiting
  queue, newest-paused first. `Tiếp tục` re-claims it.
- Each stage holds one running output total. The accountant types the day's number at day end and
  the app adds it; no per-day row, time, machine, or operator is stored.
- Units: `Lệnh sản xuất` follows the order unit; `Ghép màng` counts metres (m) against the laminate
  target; `Cắt túi` and `Phụ kiện` count pieces (túi).
- Sort order in each stage column: active cards first, then paused cards (newest first), then
  priority cards, then normal waiting cards. The card border marks state: green while the card is
  active, red while it waits paused or with priority, no accent otherwise.
- The workshop manager, the director, and the accountant may enter a stage number, take the
  completion tick (`Hoàn tất` with one scrap weigh, including a stage claimed by another authorized role),
  pause, resume, and claim. Approving (`Phát`), closing (`Đóng lệnh`), cancelling (`SX`), and marking
  `Ưu tiên` stay restricted to the director and the workshop manager. The priority tag covers the card of its order and is written into the
  order history. Pause stops the whole order.
- Workers report outside the app. They claim no card, pause nothing, and resume nothing in the system:
  the accountant (or the director/workshop_manager) performs these steps on Desktop on their behalf.
- `Phụ kiện` is one merged stage, not three. Its target is the `cut` running total, `cut` is entered first, an accessory total above the cut total is refused, and a cut correction below the reported accessories is refused. A `prepaid` or `postpaid` order with any receivable cannot report accessories and waits under `Chờ tất toán`; a `credit` order passes.

### 3.4 Material issue, scrap, and finished output

- **Issue.** Each `issue` is its own `stock_ledger_entry` row on its own date, keyed by the work order. Approving issues the whole BOM plan in one action; a supplementary issue posts one more row in the material's own unit, and only while the work order is still `ready` or `in_progress` — an issue that races a close or a cancel is atomically refused. Issuing is refused whole when stock cannot cover it, and no reservation row exists.
- **Unused return.** At `Đóng lệnh`, the unused quantity of a material is `issued - required(produced, BOM quantity)`, never below zero, and each material with an unused quantity posts one `issue_return` row. A cancel from `ready` returns every issued quantity instead.
- **Scrap.** Scrap is weighed once, at a stage's completion tick, in kilograms, against one scrap kind (`blown_plastic`, `laminated_film`, `mono_film`). The tick stores the kind and the weight, including an explicit zero, which posts no ledger row because the ledger forbids a zero quantity. A work order runs only at `van_phat`, so its scrap lands there and reports in the `material` group; [supply.md §2](supply.md) owns the general rule that a scrap row carries the warehouse of the unit that produced it.
- **Finished output.** Every terminal stage number posts one `production_in` for that number: `cut` for `laminated_pouch`, `tui_ngcs`, and a `stock` run; `laminate` for `laminated_roll`. Accessory numbers post no product quantity. `produced_qty` is the terminal stage's running total, and an accessory-only order (`combine`, `trading` with tag) produces `0` because its pouch entered through `PN`.
- **Correction.** `correct_step_report` lowers a stage's running total, including a closed stage on a live or done order. A terminal-stage correction posts one compensating `production_in` for the signed difference, so the ledger equals the summed stage total. A downward correction is never blocked for landing below the already-delivered quantity: when the customer checks the goods and reports a shortage after delivery, accounting corrects the stage down and handles the difference in the money book. Concurrent corrections race atomically: two corrections that read the same running total resolve to a single winner and the loser is refused (`409 concurrent_edit`); corrections on a cancelled order are refused.
- **Waste.** The board no longer computes a per-card waste warning, because the day-end total has no single run, machine, or theoretical count. The 2% allowance survives only in the purchase suggestion for printed film ([supply.md §1.1](supply.md)).

### 3.5 Laminated pouch material preparation

The work-order drawer for an `offset` or `rotogravure` `laminated_pouch` line routed `in_house` shares one `Chuẩn bị màng` sheet across work orders for that sales line. The director or workshop manager can update each track independently.

- Printed film uses `pending`, `ordered`, or `ready`, with an optional purchase order reference, print width in mm, and note. Creating a `printed_film` `PO` linked to the sales line automatically updates `printedFilm` to `ordered` (with its `PO` reference, never downgrading `ready`), and posting a non-return `printed_film` `PN` receipt automatically updates it to `ready`.
- Plain film slitting uses `pending`, `planned`, or `ready`, with a note on stock or purchasing and the matching width.
- Separate bottom film uses `pending`, `reserved`, or `ready`, with a note on stock or separate preparation.

Production runs film slitting from the plain-film prep panel or from its toolbar as a standalone run with an optional work order. Use the known printed-film width for the prep cut. The operator confirms that enough matching film is ready. A run records discarded width and optional weighed trim scrap on its stock adjustment. The linked order code appears on the adjustment, and its ID is carried by the associated ledger rows.

Inventory owns roll balances and stock cards. Each slit posts the source deduction and cut-film and retained-remnant credits together, using unreserved source stock. Find retained remnants with the `Cuộn dư` filter under `Kho → Màng NVL`. Trim weight is recorded on the adjustment as a measurement.

New `in_house` `offset` and `rotogravure` laminated-pouch work orders start with `Ghép màng` (`laminate`). Claiming, recording or completing lamination requires both printed film and slit plain film to be ready. Separate bottom film can still be pending or reserved. Cutting requires completed lamination and ready bottom film. Completing lamination makes the body ready for cutting without a separate cure-ready button. Older cut-only work orders keep their stage plan and require ready bottom film.

## 4. Delivery note (`delivery`: `PX`)

Deducts finished stock from warehouse and delivers finished goods to the customer.

### 4.1 Eligibility & state machine

- **Finished Readiness Gate (`Chờ giao`)**: An order enters delivery only for `deliverable_qty > 0` where `!full`, `!silk_job_pending`, finished output is complete, and the work-order gate for its payment mode passes:
  - `credit` orders may deliver production lines partially while work order(s) on the line are still running (`in_progress`, not `done`), up to the available produced quantity (`produced_qty - delivered_qty`). Each `PX` still re-checks deliverability atomically at posting, so two racing notes resolve to a single winner (`400 invalid_quantity` for the loser).
  - `prepaid` and `postpaid` orders must never deliver while any work order on the line is not `done`. The delivery board and every atomic draft/confirm posting enforce all work orders on the line `done` before a `PX` may post, so these orders always deliver in full after production closes.
  - Finished output is complete when `in_returned_good_qty > delivered_qty` for `print_type === 'silk_screen'`, or `produced_qty - delivered_qty > 0` (requiring `produced_qty > 0`) when workshop `SX` applies; it never dispatches un-worked raw stock before the required `IN`/`SX`.
  - `silk_job_pending` stays order-wide: the silk printer always returns all lines/designs of an order together, so one unreturned silk line blocks every `PX` of that order ([supply.md §3.2](supply.md)).
- **Payment before delivery**: `prepaid` and `postpaid` require `order_paid >= amount_to_collect` before a `PX` may post (`400 delivery_unpaid`); `credit` skips the payment block and may deliver first. The `PX` route refuses `400 delivery_unpaid`. Gate 2 accessory rules stay in [money.md §3.3](money.md).
- **Delivery source split**: A stock `Túi NGCS` line or a supplier-purchase line always delivers exactly the ordered quantity. A production line on a `credit` order may deliver below, equal to, or above the ordered quantity in several `PX`, and its bill follows that delivered quantity ([§2.4](#24-mathematical-invariants--completion-rules)). A production line on a `prepaid` or `postpaid` order delivers only after every work order on the line is `done`.
- **One or several `PX` per source**: A stock `Túi NGCS` order and a supplier-purchase order carry exactly one `PX`, because the goods are already there in full and the note must match the ordered quantity exactly. A `credit` production order may carry several `PX`, whose delivered quantity sums to its produced quantity. When two notes race the same produced output, the posting re-checks deliverability atomically and the loser is refused (`400 invalid_quantity`).
- **Delivery readiness**: `PX` for a `prepaid` or `postpaid` order requires every work order on the line `done`, every accessory step on the order done (order-wide), and `order_receivable = 0`. `PX` for a `credit` order checks accessories **per line**: a line whose accessories are finished delivers even when another line's accessories are still pending, while any line with unfinished accessories is refused on that `PX`. `PX` for a stock or supplier-purchase line must deliver exactly the ordered quantity in one note.

| State (`state`)  | Semantic Meaning                                                                                                                                                                                                                                                                                                                           |
| :--------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `delivery_draft` | `Nháp phiếu giao`; the Accountant or Director saves the counted quantities + the photo of the signed paper slip on Desktop; no stock deducted; only the employee who uploaded the photo may replace it while in this state.                                                                                                                |
| `delivery_done`  | `Đã giao` (`Xác nhận giao`); reached when the `accountant` or `director` confirms a `delivery_draft` that already carries the `<= 5 MiB` photo of the signed slip; refused without the photo; deducts stock & updates the delivered ledger; immutable once posted. For `prepaid`/`postpaid`, posting also requires the payment rule above. |
| `cancel`         | `Đã hủy`; cancelled by the accountant or the director only while `delivery_draft`.                                                                                                                                                                                                                                                         |

**Proof of delivery**. No signature is drawn in the system. The receiver signs the paper slip, and the `PX` carries a photo of that signed slip (`<= 5 MiB`). `delivery_done` is refused without the photo. The document names the employee who uploaded the photo. Only that employee may replace the photo while the note is `delivery_draft`, and the replacement lands only while the note is still a draft: a concurrent confirm or cancel wins and the replacement is refused. A `delivery_done` photo is never replaced or removed. Attaching the photo does not post the note: the accountant or the director confirms `delivery_done`. Payment before delivery follows the payment-mode rule above; any remaining receivable after a `credit` delivery stays open in the money book (`money.md §3.3`) until collected.

### 4.2 Returns handling (`is_return = true`: `Phiếu thu hồi hàng`)

- Defective or rejected goods are returned via a `PX` with `is_return = true` (`return_qty <= delivered - prior_returns`) pointing to `return_against` on a `delivery_done` `PX`, requiring `Lý do trả` and a `<= 5 MiB` photo of the signed return slip. The photo rules of §4.1 apply unchanged.
- Re-enters warehouse stock, reduces `net_delivered` count on sales order, and reduces receivable / opens `Cần hoàn khách` without cancelling the original sales order.

---

## 5. Refusal cases summary

Refusal cases live in [glossary.md](glossary.md) (`error/` and `refusal/` namespaces); the codes are named inline where each rule raises them.

Sales orders and production default to `Tháng này`. Open records remain visible across periods. Completed and cancelled history uses the date the record was created in Vietnam. Quotations use the selected period for every status.
