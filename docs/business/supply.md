# Supply specification (procurement, inventory, silk subcontracting & production)

Defines the supply chain domain model, purchase orders (`purchase_order`: `PO`), physical receipts (`receipt`: `PN`), single stock ledger (`stock_ledger_entry`), silk screen subcontracting (`print_job`: `IN`), and workshop production math.

---

## 1. Procurement (`purchase_order`: `PO`) & receiving (`receipt`: `PN`)

### 1.0 Supplier catalog groups

The active supplier catalog splits 1-to-1 with no duplicates across three groups,
routed everywhere by `supplier_kind` (never by name):

1. **NCC màng in** (`Mua theo đơn`, `supplier_kind = 'printed_film'`): printed-film suppliers bought per order (Trang Tín, Kiến Tâm, Tuệ Nhi, Bách Sinh). The tab lists every active `printed_film` supplier, so a new one works with no code change.
2. **NCC vật tư kho** (`Mua vật tư kho`, `supplier_kind = 'material'`): shared-stock suppliers — SUNGDO (keo, hóa chất), DONG YUN (trục), TIẾN PHÁT (thùng giấy), KIM MINH (máy móc), VÒI ACCESS (vòi), TẠ MINH (túi màng đơn), DAO LINH ĐẠT THÀNH (dao máy cắt). The tab lists every active `material` supplier; the per-supplier material scoping in the create drawer is a display default only.
3. **Cơ sở in lụa** (`Gia công in lụa`, `supplier_kind = 'silk'`): Cơ sở in Thanh Tùng (`ANH TÙNG`) is the sole counterparty; dispatching names no other supplier and the drawer requires no supplier selection ([§3](#3-subcontracted-silk-screen-printing-print_job-in) owns the default and its refusal).

Retired (`status = 'inactive'`, hidden from purchasing flows, historical records intact): `MỘC ẤN`, `BAO BÌ AB`, `XANH DƯƠNG`, `HẢI ÂU`, `ĐÔNG VÂN MIỀN NAM`.

### 1.1 Purchase orders (`purchase_order`: `PO`)

Accountant or Director creates multi-line purchase orders (`PO-YYMM-NNN`, child table `purchase_order_line`) on Desktop (`/purchase`, or via the `Tạo đơn mua` shortcut inside the `/sales` order drawer). Every `PO` carries accounting unit `unit`, and the server derives it from the lines rather than trusting the caller. A `PO` for PE film, printed film, pouches, accessories or packaging always books to `van_phat`; a `PO` for resin or an additive always books to `blowing_machine`. A stock `PO` that mixes resin with another warehouse is refused (`400 invalid_unit`), because one document belongs to one unit. Every `PO` also carries the fixed statutory VAT rate (`8%`, matching `Đơn hàng`, changing only on a scheduled statutory effective date). The `PO` drawer shows the goods amount, the VAT amount and the grand total exactly as the stored record holds them, and no view re-derives one of the three from another. The create drawer picks its supplier from uniform chips (film trio for `Mua theo đơn`, warehouse grid for `Mua vật tư kho`), never a dropdown; the view drawer heads the supplier name with the status, then one meta line (`Mua theo đơn`: customer · coloured order type · route · PO creator short name; `Mua vật tư kho`: PO creator short name only), shows the design thumbnail view-only for `Mua theo đơn`, and keeps payment actions out (payments stay in Finance). Origins:

1. `order`: Links strictly to **one** confirmed sales order (`sales_order_id`, lines linking `sales_order_line_id`). Enforces `Gate 1` and `missing_route`; pre-fills suggested quantities from BOM (+2% waste) on `printed_film` (`laminated_pouch` `in_house` and `laminated_roll`) and exact ordered qty on `pouch` (`laminated_pouch` `combine`/`trading` and `single_film_pouch`). Accountant may adjust quantities to match supplier roll increments or MOQ.
   - **Printed film isolation (`printed_film`).** Custom printed film is unique to one product and is never pooled with plain shared film. Rather than minting a catalog `material` row per artwork, a `printed_film` `PO` line selects the base film `material_id` from BOM, stores the owning `product_id` (and `sales_order_line_id`) with a concise UI short-name (for example `PET 888 Phấn Thơm`) plus full print spec for A4 PO documents (for example `Màng PET in 888 phấn thơm K620 12mic`), and isolates its stock balance by `(material_id, product_id)` so it can only issue to work orders for that product.
2. `stock`: Sourced for shared factory inventory (`plain_film` base rolls, resin pellets, additives, spouts, handles, packaging) with no `sales_order_id` and no Gate 1 check.

**Computed Status & Lifecycle**: `ordered`, `partial_receipt`, `received`, `cancel`.

- **Editing (`Update Items`).** Accountant or Director may edit line quantities, unit prices, and note directly on a `PO` while zero `receipt_done` `PN` rows exist, recording a mandatory `Lý do sửa` in `change_log`. Once any `PN` posts, `PO` lines freeze.
- **Short-Delivery Close (`Chốt nhận đủ`).** When a `PO` receives slightly less than ordered and the supplier will not deliver the rest (for example 4,920 m delivered on a 5,000 m roll order), Accountant or Director closes the `PO` short (`Chốt nhận đủ`, either on the receipt step or from `partial_receipt`). Closing short cancels/removes the unreceived remainder completely (the missing 80 m ceases to exist and needs no backorder), transitions the `PO` to `received`, and settles payable strictly to actual received quantity (4,920 m + 8% VAT).
- **Cancellation.** Cancelling a `PO` is blocked while any `receipt_done` `PN` exists (`400 po_has_posted_receipts`) until `Phiếu trả hàng` (`is_return`) reverses the received qty, and blocked while posted `PC` allocations remain linked.

In-house laminated pouch lines hold material by sales line and material ID in the Vạn Phát warehouse. Each hold is capped at free stock when the order is confirmed or routed in-house. Free stock is physical stock minus all active holds. The BOM estimate uses the same per-line rounding as the work-order plan.

Approving the owning work order releases its line's hold and posts the actual issue in one batch. A failed issue keeps the hold, and other orders can only issue free stock. Cancelling the sales order, removing its line, or changing its product, route or quantity releases the old hold before issue. A new in-house route selection can create a fresh hold.

For an `offset` or `rotogravure` pouch prepared `in_house`, the production drawer can reference a purchase order by its code, and creating/posting a `printed_film` `PO`/`PN` automatically syncs `printedFilm` (`ordered` / `ready`, never downgrading `ready`). On `/purchase`, `accountant`, `director`, and `workshop_manager` also have read-only visibility into available plain film stock in `van_phat` (including `is_offcut` `Cuộn dư` rolls). See [flow.md §3.5](flow.md).

### 1.2 Physical receipts (`receipt`: `PN`)

Warehouse drafts counts; Accountant or Director posts on Desktop (`/purchase`):

- **Desktop 1-Step Post vs Draft Workflow.** On Desktop (`/purchase`), `accountant` or `director` posts `receipt_done` (`Nhập kho`) in one step directly from the `PO` drawer, immediately writing positive `stock_ledger_entry` rows without a prepaid `PC` gate. The accountant (or director) also saves strictly `receipt_draft` (`Nháp phiếu nhận`) or `Phiếu trả hàng` draft (`receipt_draft` with `is_return = true` and `Lý do trả`; the `<= 5 MiB` photo may be added later) to verify and post to `receipt_done`, and a return cannot post until its photo exists. `receipt_done` is immutable and only `receipt_draft` can cancel.
- **Locked Unit Price & Supplier Variance Acceptance.** `PN` unit prices stay strictly locked to their parent `PO` line (any pre-receipt price change happens by editing the `PO`). Minor roll/film delivery overages delivered by suppliers are accepted as received and billed on actual received quantity (`VAT 8%`).
- **Inactive items stay readable.** A material or product that leaves the active list keeps its stock card and full ledger history; a saved card link (`/inventory?card=<item>&warehouse=<unit>`) still opens it, and the card offers no count or adjustment. A count that names an inactive item is refused `item_inactive`.
- **Supplier Returns (`is_return = true`: `Phiếu trả hàng`).**
  - Goods rejected after `receipt_done` are returned via `Phiếu trả hàng` pointing to `return_against`, requiring `Lý do trả` (`Sai quy cách | Hư hỏng | Lỗi in`). The draft saves without a photo; posting requires one `<= 5 MiB` proof photo stored in Cloudflare R2, and posting without it is refused `400 missing_proof_photo` with the return still a draft.
  - Deducts warehouse stock and lowers the parent `PO` net received quantity; the payable follows that quantity once the `PO` settles on net received ([money.md §5](money.md) owns the basis). Excess return credits offset future payables or are refunded in cash as a `PT` `receive` voucher with category `supplier_refund` (`NCC hoàn tiền`), the supplier named as partner and no allocation ([money.md §1.3](money.md) owns the registry).

---

## 2. Warehouse inventory (`stock_ledger_entry`)

Factory operates one append-only inventory ledger (`stock_ledger_entry`). Each row is **one item × one warehouse**:

- The item is `material_id` (raw film, chemicals, accessories, packaging, scrap), `product_id` (semi-finished pouches, finished pouches), or both for printed film.
- The warehouse is `van_phat` or `blowing_machine`, the same enum as `purchase_order.unit`. The two units are fully independent: a balance reads one warehouse, a movement in one never changes the other, and no ledger move transfers stock between them. A future physical move between the two units is a new decision, not a ledger move.
- The blowing machine takes resin and additives in. The accountant records its film output on `/blowing`, which stores one `blowing_output` row and one `production_in` row in `blowing_machine`. A film sale stores revenue without moving `van_phat` stock; when that sale is to Vạn Phát, its `film_purchase` copy posts one `receipt` row into `van_phat`, dated the sale's `createdAt`. The machine never buys film, and `Túi NGCS` pouches always sell from `van_phat`. A work order runs only at `van_phat` ([flow.md §3.4](flow.md)).
- A direct `film_purchase` from Tuệ Nhi to Vạn Phát posts the same one `receipt` row. Editing the source sale or cancelling any posted purchase appends a reversing `film_purchase_cancel` row; the ledger never edits the old row. This scope has no film issue or consumption move out of `van_phat`, so purchased film stock only grows except for those reversals.
- Finished converting output from `SX` (`laminate` on `laminated_roll`, terminal `cut` on `laminated_pouch` `in_house` or `tui_ngcs` `stock` run) posts positive `product_id` stock via `production_in` (`Nhập từ sản xuất`). Accessory-only `SX` (`combine`, `trading` with tag, `tui_ngcs` `sales`) never increments `product_id` stock (`combine` already enters via `PN` `receipt`).
- Quantity precision follows the unit table in [glossary.md §3](glossary.md): whole `piece` multiples, decimals on `meter` and `kg`.
- A zero balance stays visible. The `Kho` balance list never hides a row because its quantity reached zero, and zero rows sort below the stocked rows.
- `min_stock` is a threshold row per item × warehouse in `stock_min_stock`, ERPNext reorder style; the row's value is required, and the wire `minStock` is null when the row is absent. A balance at or below zero is `out_of_stock` before any threshold is read. `low_stock` applies only above zero, when that item × warehouse has a threshold and its closing quantity is at or below it; no row means no low-stock warning, never an invented one. The same item can carry a different threshold in each warehouse, and two warehouses of one item need two rows.
- A manual adjustment is one signed `adjustment` row whose reference resolves to the `KK-YYMM-NNN` code, and it never moves a price.
- **Non-Negative Balance Invariant**:
  $$\text{Current Balance} \ge 0$$
  Any transaction resulting in negative stock is refused (`400 negative_stock`). Concurrent postings against the same balance resolve atomically: the balance check runs again with the write, so the loser of a race is refused with the operation's normal refusal instead of driving the balance below zero.

On `Kho → Màng NVL`, plain film balances show width (`mm`), thickness (`mic`) and `Cuộn dư` badges. The `Cuộn dư` checkbox works with multi-token search across name, width and thickness. From a quotation, the filter shows unreserved offcuts with widths from −20 mm through +30 mm around the estimated web width, ranked exact, then wider, then narrower, closest first on each side. The roll name must contain any parsed material layer. With no recognized layers, all materials qualify. Clear the filter chip in one click. Printed film remains on `Màng in`.

### Stock count

A count runs when the shop wants one, never on a schedule. Nothing asks for a count, blocks a day, or refuses a document for want of one.

- The director or the accountant enters the observed quantity directly on `/inventory` and `POST /api/inventory/adjust` records it (`record_stock_adjustment`). A count stays optional and untimed; there is no count-draft step and nothing waits for approval.
- One adjustment stores one `stock_adjustment` row holding the ledger balance, the counted balance, the signed difference, the approver, and a note, and appends exactly one signed `adjustment` ledger row referencing it by the `KK-YYMM-NNN` code. A printed-film pair `(material_id, product_id)` is countable like any other item.
- A difference never posts itself. A zero difference is refused (`400 no_change`) because the ledger forbids a zero-quantity row, and a movement that would leave a negative balance is still refused (`400 negative_stock`).

### Film offcuts & slitting (`Chia cuộn`)

- **Offcut rolls (`material.is_offcut`)**: Type 2 film material rows (`is_offcut = true`, labeled `Cuộn dư`) represent leftover narrow rolls from slitting. When selecting or ranking plain film stock for a target width, available `Cuộn dư` rolls with `width_mm >= target` are prioritized (`Ưu tiên dùng`), followed by exact-width regular rolls, wider regular rolls requiring slitting, and remaining stock.
- **Atomic slitting (`POST /api/inventory/slit`)**: `director`, `workshop_manager`, `warehouse`, or `accountant` can slit an active `film` material in `van_phat` (`availableStock >= lengthMeters`, `targetWidthMm > 0`, `cutCount >= 1`, and `targetWidthMm * cutCount + (offcutWidthMm ?? 0) <= source.widthMm` when `source.widthMm` is set). The call finds or creates the target film material (`width_mm = targetWidthMm`, same `thickness_mic`, `is_offcut = false`) and optional offcut film material (`width_mm = offcutWidthMm`, same `thickness_mic`, `is_offcut = true`, named with `(Cuộn dư <width>mm)`), then atomically records one `stock_adjustment` (`KK-YYMM-NNN`) plus `stock_ledger_entry` (`move = 'adjustment'`, `reference_type = 'adjustment'`, `warehouse = 'van_phat'`) rows: `-lengthMeters` on the source roll (Type 1 partial roll deduction), `+(lengthMeters * cutCount)` on the target roll, and `+lengthMeters` on the offcut roll when `offcutWidthMm` is provided (Type 2). The batch inserts the adjustment only when the current ledger balance minus reservations covers the requested length. The ledger entries require that adjustment, so a competing request that loses the stock race returns `negative_stock` without recording any stock movement.

### Factory scrap (`scrap`)

- Machine edge trims and damaged pouches are weighed and stocked as `scrap` in kilograms, in the warehouse of the unit that produced them: one `scrap_in` row keys a scrap material and one warehouse. A `van_phat` scrap row reports in the `scrap` stock group and a `blowing_machine` scrap row in `blowing_machine` ([glossary.md §14](glossary.md)).
- A work order weighs scrap once, at a stage's completion tick, against one scrap kind (`blown_plastic`, `laminated_film`, `mono_film`). A zero weigh records an explicit zero and posts no row because the ledger forbids a zero quantity. The weigh never blocks the tick and creates no movement for computed waste ([flow.md §3.4](flow.md)).
- When sold (`POST /api/inventory/scrap-sales`, Bán phế liệu on the Phế liệu tab of `/inventory` for `van_phat` scrap or `/blowing-inventory` for `blowing_machine` scrap): the accountant or director records, in one call, the kilograms sold and the cash received for one scrap material (`material.group = 'scrap'`, kg) in one warehouse (`van_phat` or `blowing_machine`). The call refuses a non-scrap or inactive item, an unknown warehouse, a non-positive quantity, a quantity above that warehouse's stock (`negative_stock`), a non-positive integer amount, an unknown account, and a settled blowing month. It atomically writes (a) one `stock_adjustment` row (`KK-YYMM-NNN`) plus one negative `adjustment` ledger row deducting exactly those kilograms from that warehouse, and (b) one `posted` `PT` (`scrap_sale`, same amount, no partner, no allocation, `unit` = the warehouse); the unsold kilograms stay in that warehouse. A `scrap_sale` link row ties the two codes together with unique constraints, so stock and money can never drift apart. Cancelling (`POST .../scrap-sales/:id/cancel`, reason required) appends a positive reversal `stock_adjustment` plus `adjustment` row restoring the exact kilograms and cancels the paired `PT` (`state = 'cancel'` with reason); a second cancel is refused. A `scrap_sale` `PT` cannot be cancelled directly from `/money` (`scrap_sale_linked`): cancel its scrap sale instead. `sales` and `workshop_manager` are refused (`403`); only `accountant` and `director` record and cancel.

---

## 3. Subcontracted silk screen printing (`print_job`: `IN`)

Cơ sở in Thanh Tùng is the **sole** external silk screen supplier for `single_film_pouch` and `tui_ngcs`. A dispatch resolves only that partner: naming any other counterparty, active or inactive, is refused (`400 silk_supplier_missing`) and writes no `IN`, and omitting the supplier defaults to Cơ sở in Thanh Tùng. Executed strictly on Desktop (`/purchase`) by `accountant` and `director` (`workshop_manager` has zero `IN` access). For shared `tui_ngcs` inventory, dispatching `sent_qty` checks available free stock minus open `sent` and `partial` `IN` jobs. A confirmed order reserves no stock and never blocks a later dispatch; a zero-stock order is accepted and waits for a stock `PO`, whose remaining quantity shows in the inventory `Đang về` column until its `PN` arrives.

### 3.1 Lifecycle, mixed dispatch & product-catalog silk pricing

One `print_job` (`IN`) and its printable A5 dispatch slip may combine multiple orders across both `tui_ngcs` (`piece` / `túi`) and `single_film_pouch` (`kg`) with explicit per-line units and per-line `unit_price`:

- **Product-catalog silk-screen price (`product.silk_print_price`).** Because `tui_ngcs` is a standard stocked product sold uniformly to all customers, its fixed Thanh Tùng silk-printing cost lives directly on the `product` row in `/catalog` (`Sản phẩm`) alongside `selling_price` (`small` `Nhỏ`: `800 đ/túi`, `medium` `Vừa`: `900 đ/túi`, `large` `Lớn`: `1.000 đ/túi`; same size keeps the same price across all colours and brands). Customer `selling_price` already includes silk printing and is never split on `Đơn hàng`. Creating an `IN` reads `product.silk_print_price` automatically; no separate price-list table exists.
- **`single_film_pouch` pricing.** Silk printing on `single_film_pouch` varies per `kg` and keeps `silk_print_price = null` on the product; the accountant may leave `unit_price` blank at dispatch and enter it manually per line before posting returns and payable settlement.
- **A5 dispatch slip.** One `print_job` prints one dispatch slip at A5. It is a dispatch paper, not a money document: it carries no unit price, no line amount, no payable and no paid. It holds the `IN` code, the date, the shop, one row per job line with that line's sales order code, the product `name` and the product's material spec (Law 1 allows the full spec on paper only), unit (`túi` / `kg`) and sent quantity, and the deliverer's and the shop's signature boxes.

Tracked directly on child lines (`sent_qty`, `returned_qty`, `damaged_qty`, matching each order line's UOM: integer `piece` for `tui_ngcs`, decimals allowed in `kg` for `single_film_pouch`):

```
                   ┌──────────────┐   CANCEL    ┌──────────────┐
                   │  job_draft   ├────────────>│    cancel    │
                   └──────┬───────┘             └──────────────┘
                          │ DISPATCH (sent_qty; checks sale, Gate 1 & available stock)
                          ▼                            ▲
                   ┌──────────────┐   CANCEL (0 ret/dmg)
                   │     sent     ├────────────────────┘
                   └──────┬───────┘
                          │ PARTIAL RETURN (returned + damaged <= sent_qty)
                          ▼
                   ┌──────────────┐
                   │   partial    │
                   └──────┬───────┘
                          │ RETURN COMPLETE (returned_qty + damaged_qty == sent_qty)
                          ▼
                   ┌──────────────┐
                   │    closed    │
                   └──────────────┘
```

### 3.2 Economic & operational invariants

1. **Payable Balance**:
   $$\text{Payable} = \text{returned\_qty} \times \text{unit\_price}$$
   _(Ex-VAT; payable opens strictly on acceptable output returned to factory)._
2. **Defective Pouches (`damaged_qty`)**:
   - Recorded as factory manufacturing write-off (`print_writeoff`) in the stock ledger.
   - Thanh Tung is not back-charged for raw pouch costs.
3. **Delivery Lock & Finished Output**:
   - Delivery note (`PX`) is refused while any silk print job line for that sales order remains unreturned ($\text{sent\_qty} - \text{returned\_qty} - \text{damaged\_qty} > 0$). The lock is order-wide by design: Cơ sở in Thanh Tùng always returns all lines/designs of an order together, so one unreturned line blocks every `PX` of that order. `Chờ giao` also requires actual good output returned (`in_returned_good_qty > delivered_qty`) so delivery never bypasses an unstarted `IN` job. The `PX` confirm throws `400 silk_job_pending` while any such line is unreturned.

---

## 4. Production mathematics & invariants

### 4.1 Web slitting & lanes (`lanes`)

$$\text{lanes} = \left\lfloor \frac{\text{web\_width\_mm}}{\text{finished\_width\_mm}} \right\rfloor \ge 1$$
_Accommodates a 10–20 mm parent-roll edge trim margin. Refuses only when $\text{web\_width} < \text{finished\_width}$. For `laminated_roll`, slitting happens inside the single `laminate` step (recording parent `web_width_mm` and customer `finished_width_mm`); no separate slitting step exists._

### 4.2 Theoretical bag output & waste formula

- **Theoretical Yield**:
  $$\text{theoretical\_bags} = \frac{\text{finished\_meter} \times 1000}{\text{cut\_pitch\_mm}}$$
- **Production Waste**:
  $$\text{waste\_bags} = \text{theoretical\_bags} - \text{good\_bags}$$
- **Waste Allowance**: the 2% allowance survives only as the printed-film purchase suggestion (§1.1). The stage board computes no per-card warning, because a day-end stage total has no single run, machine, or theoretical count.
- **Terminal stage**: only the terminal stage (`cut` on `in_house`, `tui_ngcs`, and a `stock` run; `laminate` on `laminated_roll`) posts its numbers as `production_in`; the `accessories` stage posts none ([flow.md §3.4](flow.md)).

---

## 5. Refusal cases summary

Refusal cases live in [glossary.md](glossary.md) (`error/` and `refusal/` namespaces); the codes are named inline where each rule raises them.

`silk_job_pending` is thrown by the `PX` confirm while any silk print job line for the order is unreturned.

Inventory defaults to `Tháng này`. `Tháng trước` shows stock as of the end of the previous calendar month in Vietnam, including opening stock from earlier movements.

Purchase orders and silk jobs use the Vietnam calendar period for completed and cancelled history. Open orders, jobs and purchasing needs stay visible.
