# Money specification (cash vouchers & financial invariants)

Defines the financial domain model, cash vouchers (`cash_voucher`: `PT` / `PC`), payment allocation lines, ERPNext Payment Entry mapping, prepaid gates (including cylinder & offset plate deposit rules), and blowing machine accounting dimensions.

---

## 1. Cash voucher schema (`cash_voucher`: `PT` / `PC`)

Conforms to ERPNext `Payment Entry` and `Payment Entry Reference`:

- Parent header: `cash_voucher` records transaction fundamentals (amount, direction, party, account, dimension).
- Child lines: `cash_voucher_line` records specific document debt allocations (`allocated_amount`).

### 1.1 Allocation lines (`cash_voucher_line`)

- `cash_voucher_id`: Parent voucher foreign key.
- `reference_type`: Target document type (`sales_order` in `draft` or `sale`, `purchase_order`, `receipt`, `print_job`, or `cash_voucher` for `Hoàn khách` refunding an unallocated `PT`).
- `reference_id`: Target document ID. The stored link is the UUID.
- `allocated_amount`: Amount allocated to this target ($\text{allocated\_amount} > 0$).
- An allocation row shows its target by the stored link, never by a document code; the `Phải thu` order subtable shows no `DH-YYMM-NNN` code.

**Allocation Invariant**:
$$\sum \text{allocated\_amount} \le \text{amount}$$

**Unallocated Advance (`unallocated_amount`)**:
$$\text{unallocated\_amount} = \text{amount} - \sum \text{allocated\_amount} - \sum \text{refund\_lines\_targeting\_pt}$$
_Unallocated funds remain directly on the `PT` voucher (`category = 'customer_receipt'`) for future order allocation (`Accountant`/`Director` only). No separate `wallet` table exists. A refund line subtracts whether it is `draft` or `posted`; a cancelled one does not._

### 1.2 Internal transfer (`cash_transfer`, `TR`)

A transfer moves cash between two accounts of one unit. It earns nothing and spends nothing, so it is one document, not a receipt plus a payment, and it lives in its own table rather than borrowing a `cash_voucher` category. That way no total can drift into counting it: the revenue, expense, and fund sums below read `cash_voucher` only and are correct by construction.

| Field          | Invariant & Semantic Meaning                                                  |
| :------------- | :---------------------------------------------------------------------------- |
| `code`         | `TR-YYMM-NNN`, unique, never reused.                                          |
| `from_account` | The account the money leaves: `cash`, `sacom`, `acb`, `vietcom`.              |
| `to_account`   | The account the money enters. Must differ from `from_account`.                |
| `unit`         | `van_phat` or `blowing_machine`, the same profit dimension a voucher carries. |
| `amount`       | Whole đồng, strictly greater than zero.                                       |
| `state`        | `posted` or `cancel`. A transfer never waits in `draft`: it posts on create.  |
| `note`         | Why the cash moved.                                                           |

- A transfer carries no partner, no employee, and no allocation line: no debt moves.
- A transfer never counts in `Doanh thu`, `Chi phí`, `Kết quả tháng`, or `Quỹ Máy thổi`, and it never satisfies Gate 1 or Gate 2.
- `accountant` and `director` record one. `sales` is refused.
- Cancelling is the posted-voucher rule: `accountant` or `director`, with a reason written to `change_log`.

### 1.3 Cash category registry

`category` is the voucher reason printed as `Lý do nộp` on form `01-TT` (`Phiếu thu`) or `Lý do chi` on form `02-TT` (`Phiếu chi`) of Thông tư 99/2025/TT-BTC, effective 2026-01-01. It is a closed registry, never free text. The registry follows ERPNext v16 `Payment Entry` rather than inventing a second document model: `kind` maps to `payment_type` (`receive` / `pay`; an internal transfer is the separate `cash_transfer` document of §1.2, equivalent to ERPNext `Internal Transfer`, and never a category), the party maps to `party_type` (`Customer`, `Supplier`, `Employee`, or none), `account` maps to `paid_to` on a receipt and `paid_from` on a payment, and `cash_voucher_line` maps to `Payment Entry Reference`. The category itself is a v3 business reason; ERPNext has no category field.

The external accounting app keeps its books on the Thông tư 99/2025/TT-BTC chart of accounts for regular enterprises. `Reference account` is the account of that chart the external app usually books the counter side to. It is a display note only: v3 keeps no journal, ledger account, tax report, or e-invoice, never posts to the account, and never derives a total from it. The accountant decides the actual booking in the external app.

| Kind      | Code                    | Vietnamese label | Reference account | Party                         | Allocation                                                                                               |
| :-------- | :---------------------- | :--------------- | :---------------- | :---------------------------- | :------------------------------------------------------------------------------------------------------- |
| `receive` | `customer_receipt`      | Thu khách        | `131`             | Customer required and active  | `sales_order` allowed                                                                                    |
| `receive` | `film_sale_receipt`     | Thu tiền màng    | `131`             | Customer required and active  | `film_sale` allowed                                                                                      |
| `receive` | `scrap_sale`            | Bán phế liệu     | `711`             | None                          | None                                                                                                     |
| `receive` | `advance_return`        | Hoàn ứng         | `141`             | Employee optional, no partner | None                                                                                                     |
| `receive` | `bank_interest`         | Lãi ngân hàng    | `515`             | None                          | None                                                                                                     |
| `receive` | `supplier_refund`       | NCC hoàn tiền    | `331`             | Supplier required             | None                                                                                                     |
| `receive` | `other`                 | Thu khác         | `711`             | Partner optional              | None                                                                                                     |
| `pay`     | `supplier_payment`      | Trả tiền NCC     | `331`             | Supplier required             | `purchase_order` (from `ordered` onward, including prepaid deposits before `PN`) and `print_job` allowed |
| `pay`     | `customer_refund`       | Hoàn khách       | `131`             | Customer required             | Refund target: overpaid `sales_order` or unallocated `PT`                                                |
| `pay`     | `salary`                | Lương            | `334`             | Employee required, no partner | None                                                                                                     |
| `pay`     | `staff_advance`         | Tạm ứng          | `141`             | Employee optional, no partner | None                                                                                                     |
| `pay`     | `raw_material_purchase` | Mua NVL          | `152`             | Partner optional              | None                                                                                                     |
| `pay`     | `tools_purchase`        | Mua CCDC         | `153`             | Partner optional              | None                                                                                                     |
| `pay`     | `machinery_purchase`    | Mua máy          | `211`             | Partner optional              | None                                                                                                     |
| `pay`     | `tax_payment`           | Nộp thuế         | `333`             | None                          | None                                                                                                     |
| `pay`     | `social_insurance`      | Nộp BHXH         | `338`             | None                          | None                                                                                                     |
| `pay`     | `operations`            | Chi phí xưởng    | `627`             | Partner optional              | None                                                                                                     |
| `pay`     | `loan_interest`         | Lãi vay          | `635`             | None                          | None                                                                                                     |
| `pay`     | `logistics`             | Vận chuyển       | `641`             | Partner optional              | None                                                                                                     |
| `pay`     | `office_expense`        | Văn phòng        | `642`             | Partner optional              | None                                                                                                     |
| `pay`     | `other`                 | Chi khác         | `811`             | Partner optional              | None                                                                                                     |

- `customer_receipt` may carry no line at all: the posted `PT` then holds an unallocated advance for that customer. Sales may create it as a draft on an order in its own customer book; the accountant or Director posts it.
- Every other receipt category except `film_sale_receipt` is created by the accountant or Director, never by Sales, and never allocates. A `film_sale_receipt` allocates to posted film sales of the same customer and never to anything else.
- `scrap_sale` carries no partner and no allocation; it is the money half of the stock adjustment in [supply.md](supply.md) section 2.
- A category whose party is None refuses a partner and an employee. A Partner optional category refuses an employee. An Employee optional category refuses a partner.
- `other` is a manual reason on both sides. It never allocates, and its partner is optional because some cash movements have no counterparty document.
- A supplier cash refund of an over-return is a `supplier_refund` voucher: the supplier is the partner and the voucher names no allocation ([supply.md §1.2](supply.md) owns when the refund is due). It is never a `receive` `other` voucher.
- `customer_refund` is created through the dedicated refund flow, never through the ordinary payment form. Only the Director posts it.
- Every payment category except `customer_refund` is offered by the ordinary payment form.
- No list shows a document code; the stored link is the reference.
- The endpoint shapes and pagination envelope live in `src/modules/money/routes.ts` and the services it calls; the draft-edit rules live in §2.2 below, and error statuses map in `voucher-common.ts` (`moneyFail`).

### 1.4 Account totals (`Tài khoản`)

Each of the four accounts (`sacom`, `acb`, `vietcom`, `cash`) shows what v3 recorded moving through it. The server computes the numbers; no screen sums them itself.

- `inTotal` is the sum of `posted` `PT` on the account plus `posted` transfers whose `to_account` is the account.
- `outTotal` is the sum of `posted` `PC` on the account plus `posted` transfers whose `from_account` is the account.
- `balance = openingBalance + inTotal - outTotal`, and the card total is the sum of the four balances, so a transfer never changes it.
- A `draft` or `unapproved` voucher and a cancelled voucher or transfer move nothing. The unit does not matter: a `blowing_machine` voucher still moves money through a `Vạn Phát` account (§6).
- v3 stores one opening balance per account (`account_opening_balance`, default `0`), so `balance` is the opening balance plus the net of what v3 recorded since go-live. Only the Director and the Accountant set an opening balance, and every change writes one `change_log` row (`entity = 'account_opening_balance'`, `field = 'opening_balance'`).

- For a filtered Accounts CSV, the opening row includes the stored opening balance and all posted vouchers and transfers dated before the selected period in Vietnam time. The remaining CSV rows show the period’s posted movements. An all-time CSV starts with the stored opening balance.

### 1.5 Receivable debts (`Phải thu`)

`Phải thu` groups a partner's live orders and shows `Tổng phát sinh`, `Đã thu`, and `Còn phải thu`. A dual-role partner is never netted: its customer debt and its supplier payable stay two separate rows. Each open debt shows the number of days owed, counted from the order date, and the oldest debt sorts first. No aging buckets are built.

### 1.6 Partner debt statement (`Biên bản đối chiếu công nợ`, Phase 1)

The per-customer `In` action on `Phải thu` prints one statement across all open orders of that customer (`GET /api/money/partner-statement/:partnerId`, `director` and `accountant` only, same gate as `/api/money/board`; any other role gets `403`).

- **Order scope:** only live open orders (`state === 'sale' && orderReceivable > 0`), sorted oldest-first (order date, then order code), exactly matching the `/money` receivables grouping. A dual-role partner is never netted. A customer with no open debt gets a clean `404`, never an empty sheet.
- **Server-anchored money:** the endpoint returns the same `OrderView` fields the board reads (`settlementTotal`, `orderPaid`, `orderReceivable`, `refundDue`) and the same settled line amounts (`ledger.settled`, falling back to ordered quantity) plus approved order/tool charges; a `draft` tool charge adds nothing. VAT prints derived as `settlementTotal − subtotal` and always equals the fixed 8%.
- **Installments:** each order section lists its posted `receive` allocations (`PT` code, posted date, allocated amount) and posted `customer_refund` deductions, so the movement trail reconciles visibly to `orderPaid`. `draft` / `unapproved` / cancelled lines never print.
- **Unallocated receipts & overpayments are never auto-deducted:** posted `receive` vouchers with `unallocated_amount > 0` and live sale orders with `refundDue > 0` are stated in a separate note block below the grand total / `Bằng chữ` with their exact amounts. `Còn phải thu` keeps the board-identical sum of open `orderReceivable`. The note is omitted when both amounts are `0`.

---

## 2. State machine & posting workflow

```
[Creator Authority Routing]
         │
         ├───> Sales creates PT ───────────────────────> draft (Requires Accountant or Director approval)
         │
         ├───> Accountant creates PT ─────────────────> posted (Immediate ledger posting)
         │
         ├───> Accountant creates any PC ─────────────> unapproved (Director posts it)
         │
         └───> Director creates any PT / PC ──────────> posted (Immediate ledger posting)
```

**State Transition Matrix**:

| From         | Action / Event    | To       | Required Authority                                                                                                                                                        |
| :----------- | :---------------- | :------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `draft`      | `APPROVE_VOUCHER` | `posted` | Accountant or Director (for a Sales `PT`, the only `PT` that waits in `draft`). Refuses cancelled orders.                                                                 |
| `draft`      | `CANCEL_DRAFT`    | `cancel` | Creator (`sales` on own `Đơn hàng` draft), Accountant, or Director.                                                                                                       |
| `unapproved` | `APPROVE_VOUCHER` | `posted` | Director only.                                                                                                                                                            |
| `unapproved` | `CANCEL_VOUCHER`  | `cancel` | Director only, with a reason in `change_log`; the correction is a new voucher.                                                                                            |
| `posted`     | `CANCEL_POSTED`   | `cancel` | `Accountant` or `Director` only; writes reason to `change_log`. Permanently forbidden on `blowing_machine` vouchers in settled months and on `50/50` settlement vouchers. |

_Correction on posted vouchers is by cancellation (`state = cancel`) or explicit `cash_voucher_line` unlink/re-allocation on `posted` `PT` (`Accountant`/`Director` only, freeing allocated funds back to `unallocated_amount`, logged in `change_log`); never negative vouchers or hard deletes._

### 2.1 Spend before approval

With the approval gate live, every `PC` an accountant records leaves the safe and lands `unapproved`, and no total, fund, result, or receivable moves until the Director approves it to `posted`. A payment the Director records posts at once. Only the Director approves or cancels an `unapproved` `PC`, and the creator can never approve their own (self-approval is refused).

- `unapproved` is immutable in amount, party, account, unit, and allocation. A correction is a Director cancel with a reason, then a new voucher. Its Vietnamese label is `cash_voucher_state/unapproved` in [glossary.md §2.3](glossary.md).
- `PT` is unchanged: a Sales `PT` waits in `draft` for the accountant or the Director, and posts on approval.
- Month close refuses while an `unapproved` voucher is dated in the month (§6).
- The refund guard counts every live refund line once (§1.1, §4): a `PT` refund target counts `draft`, `unapproved`, and `posted` lines against `unallocated_amount`, while an overpaid-order target already nets `posted` refunds inside `order_paid`, so only `draft`/`unapproved` lines are subtracted on top (counting posted lines again would deduct them twice and block legitimate later tranches).

### 2.2 Draft edit (`PATCH /api/money/vouchers/:id`)

Only a `draft` voucher (`PT`/`PC`) can be edited in place. `unapproved`, `posted`, and cancelled (`cancel`) vouchers stay strictly immutable (`voucher_not_editable`); a voucher auto-linked to a `scrap_sale` refuses editing from money (`scrap_sale_linked`, edit it from Kho).

- **Permissions** (mirroring `cancel_draft_voucher`): `director` and `accountant` edit any `draft` voucher, including sales-created `PT` drafts and accountant `customer_refund` drafts. `sales` (scoped) edits only its own created (`createdBy` is itself) `receive` `customer_receipt` `draft` vouchers for its own customer (`ownCustomer`), restricted to the `van_phat` unit with valid order allocation(s). `production_manager` is refused.
- **Editable:** `amount`, `account`, `unit` (`sales` stays on `van_phat`), `note`, order allocations (`customer_receipt`, `film_sale_receipt`, `supplier_payment`), and the refund-line amount (`customer_refund`).
- **Immutable:** `code`, `kind`, `category`, `partnerId`, `employeeId`, `createdBy`, `createdAt`. The ICT month stays anchored to `created_at`.
- **Guards:** optimistic concurrency via `updatedAt` (`concurrent_edit`, stale token → `409`), `settled_month_locked` on settlement vouchers, the closed `blowing_machine` month lock (including when switching the unit to `blowing_machine`), allocations within the amount with partner match, refund within the remaining credit, and one `change_log` row per edited field (`amount`, `account`, `unit`, `note`, `allocation`). The `allocation` row stores compact canonical `before`/`after` snapshots (`["<reference_type>:<reference_id>:<allocated_amount>", ...]`, sorted; `[]` when unallocated) instead of placeholder text, and is omitted when allocations are unchanged.

---

## 3. Commercial payment gates, cylinders & offset plates

### 3.1 Tooling billing & display rules

- **Visibility inside `Đơn hàng` & `Tổng cần thanh toán`**: Tooling costs (`Trục in` for `rotogravure` `new_print`; `Khuôn in` for first converted `offset` order) render as explicit rows inside the order item table (with no production/delivery bars) and flow directly into:
  $$\text{Tổng tiền} = \sum \text{round}(\text{qty} \times \text{unit\_price}) + \text{Tiền trục/khuôn}$$
  $$\text{VAT 8\%} = \text{round}\big(\text{Tổng tiền} \times 0.08\big)$$
  $$\text{Tổng cần thanh toán} = \text{Tổng tiền} + \text{VAT 8\%}$$
  So accounting (`Kế toán`) always sees the exact full collectible amount without separate hidden charges.
  An approved post-sale tool charge adds its pre-VAT amount to `Tổng tiền` before the one VAT step; a `draft` charge adds nothing.
- **Rotogravure Cylinders (`print_tool`: `Trục in`).** Charged ONLY when `print_type === 'rotogravure'` and `order_type === 'new_print'` (converted from `Xin giá` `Chưa có trục` or entered by `accountant`/`director`). `reprint` and `reprint_edit` always add zero cylinder cost (`0`).
- **Offset Plates (`plate`: `Khuôn in`).** Charged ONCE as a lump-sum fee on the **first `offset` order** converted from `Xin giá` (preserved via `product.pending_plate_fee` until confirmed to `sale`, preventing cancel-and-reorder fee bypass). Confirming the order to `sale` consumes the fee. Cancelling a `sale` order before any live child document does not restore the fee, and only a new priced `Xin giá` charges it again. A reorder created directly on `Đơn hàng` carries `plate_fee = 0`, so it is never charged the plate fee again.
- **A cylinder added after `Chốt đơn`.** The order's tool charge is frozen at `Chốt đơn` ([flow.md §2.3](flow.md)) and is never edited afterwards, so a cylinder needed after `sale` is a separate `sales_tool_charge` (`TC-YYMM-NNN`) on that same order, linked to one `print_tool`. It never touches the order's `cylinder_quantity`, `cylinder_unit_price`, or `plate_fee`. An accountant or the director creates the `draft`; a different accountant or the director approves it (the creator never approves their own draft). A `draft` changes no money. Only an `approved` charge joins the order base before VAT, so VAT is computed once over goods + order tool + approved charge base by `orderTotal`, never per charge. An approved charge is immutable, and no charge is created or approved on a completed order (`isCompleted`, [order.ts](../../src/modules/sales/model/order.ts)) or in a settled `blowing_machine` month.
- **`silk_screen` & `no_print`**: Always `0` tool cost.

### 3.2 Gate 1: order submit & work / procurement start

- `prepaid` Customer: Order remains in `draft` (blocked from `Submit` / `PO` / `IN` / `SX`) until `posted` `PT` allocations satisfy:
  $$\text{order\_paid} \ge \begin{cases} \text{round}\big(\text{round}(\text{goods} \times 1.08) \times 0.5\big) + \text{cylVat} & \text{if } \text{print\_type} = \text{rotogravure} \\ \text{round}\big(\text{round}((\text{goods} + \text{plate}) \times 1.08) \times 0.5\big) & \text{if } \text{print\_type} = \text{offset} \\ \text{round}\big(\text{round}(\text{goods} \times 1.08) \times 0.5\big) & \text{if } \text{silk\_screen} \lor \text{no\_print} \end{cases}$$
  where $\text{cylVat} = \text{round}(\text{cylinder} \times 1.08)$.
  **Refusal Precedence**: If `print_type === 'rotogravure' && cylVat > 0 && order_paid < cylVat`, refuse with `400 print_tool_unpaid`; otherwise if `order_paid < requiredDeposit`, refuse with `400 gate1_prepaid_unpaid`.
- `postpaid` and `credit` Customer: Bypass Gate 1 unconditionally at `Submit` (`Chốt đơn`), and open `order_receivable = amount_to_collect` upon entering `sale`.

### 3.3 Gate 2: accessory gate

- `prepaid` and `postpaid` Customer: An accessory stage report is blocked unless:
  $$\text{order\_receivable} == 0$$
  _(The bill follows the quantity to be delivered, so an accessory card waits only on the money for the output that actually exists)._ Failure refuses with `400 gate2_receivable_unpaid`. The gate reads `order_receivable` under that delivered-quantity basis, never an ordered-quantity ceiling. The gate governs accessory steps only. Delivery payment is owned by [flow.md §4.1](flow.md): `prepaid` and `postpaid` must be fully paid before `PX`; `credit` delivers first. A `prepaid` or `postpaid` order reaches `Hoàn thành` only once fully collected.
- `credit` Customer: Bypasses Gate 2 unconditionally. A `credit` order stays in `Đã giao — Chờ thu` after delivery until `order_receivable == 0` moves it to `Hoàn thành`.

---

## 4. Cancelled order deposit & overpayment handling

When a confirmed order (`sale`) with collected deposits is cancelled (`cancel`) or short output/customer return creates overpayment (`order_paid > amount_to_collect`, `Cần hoàn khách`):

1. **Unlink / Re-allocate (`Accountant` / `Director`)**: `cash_voucher_line` references can be unlinked/re-allocated (on cancel or by `PT` line unlink/cancellation), leaving freed amounts on `unallocated_amount` to offset another order from that customer. Sales never unlinks a posted `PT`: a salesperson cancelling a draft that already carries one asks the accountant or the Director to release the money first, and the order screen shows that hand-off instead of an unlink action.
2. **Refund Action (`Hoàn khách`)**: If cash/bank return is requested, Accountant or Director creates a `PC` (`customer_refund`) referencing the overpaid `sales_order` or `PT`; strictly `Director` approves (`draft`/`unapproved` -> `posted`), which immediately decrements `PT.unallocated_amount` / `order_paid`. A `draft` refund already counts against the overpaid balance, so the guard cannot be passed twice; `order_paid` drops only when the Director posts it.

---

## 5. Supplier payables (`PO`, `PN`, and Thanh Tung `IN`)

- **Purchase orders (`PO` / `PN`).** Supplier payables group as **one row per `PO`** on `/money` `Còn phải trả`, opening immediately from `ordered` so Accountant or Director may allocate prepaid deposits (`PC` `supplier_payment`) before goods arrive. Every `PO` carries the fixed `8%` statutory VAT rate ([supply.md §1.1](supply.md)). While a `PO` is open (`ordered` or `partial_receipt`), payable basis tracks `max(ordered_qty, net_received_qty)` across lines (including VAT 8%); once `PO` reaches `received` (including manual short close `Chốt nhận đủ`, which cancels the unreceived remainder completely), payable settles strictly to net received quantity minus posted supplier returns (`is_return = true`). The supplier invoice flag (`Đã có` / `Chưa có`) lives on each `PO` with its required invoice number (`Số hóa đơn`): `Đã có` always carries a non-empty number, entering a number auto-marks `Đã có`, and clearing the number reverts to `Chưa có`; invoices stay outside the app.
- **Subcontracted silk screen (`print_job`: `IN`).** Silk print supplier Thanh Tung is `credit` (the partner payment mode is a payable term on the supplier side: what Vạn Phát owes; no deposit or delivery language). [glossary.md §11](glossary.md) owns the three-mode vocabulary.
- **Silk Payable Amount**:
  $$\text{payable\_amount} = \sum (\text{returned\_qty} \times \text{unit\_price})$$
  _(Ex-VAT 0%; billed strictly on good output returned to the factory using `product.silk_print_price` from `/catalog` in [supply.md §3.1](supply.md) for `tui_ngcs` or the manually entered per-kg rate on `single_film_pouch`)._
- **Defective Pouches (`damaged_qty`)**:
  - Written off as factory waste (`print_writeoff`) in the stock ledger.
  - No penalty deduction is made against Thanh Tung's payable balance.
- **Payment**: Settled via `PC` (`supplier_payment`) vouchers referencing open `purchase_order` or `print_job` records.

---

## 6. Blowing machine dimension (`unit = blowing_machine`)

**Three parties, one legal entity.** `Vạn Phát` is the only legal entity. It holds the tax code, issues invoices, and owns the bank and cash accounts. `Máy thổi` is an independent operating unit and film supplier with no legal identity and no bank account. It buys resin, sells film to `Vạn Phát` and `Tuệ Nhi`, and every payment runs through a `Vạn Phát` account. `Tuệ Nhi` is the external 50/50 operating partner. She buys film from `Máy thổi`, sells to other customers, sells to `Vạn Phát`, and contributes capital to `Máy thổi`. There is no second company, no separate bank account, and no statutory inter-unit debt account `TK 136/336`.

**Result is accrual, not cash.**
$$\text{Kết quả tháng} = \text{doanh thu hóa đơn bán màng cho Vạn Phát và Tuệ Nhi} - \text{chi phí hóa đơn (nhựa, điện, nước, lương, khác)}$$
Money collected or paid in the month does not change the result. `Quỹ Máy thổi` is the running balance of `posted` `PT` minus `PC` tagged `blowing_machine`, including payouts and contributions. It is a fund balance, not a bank balance, and it does not have to reach zero.

**Close locks the numbers.** `Director` or `Accountant` closes one month after it ends, when no `draft` or `unapproved` `blowing_machine` voucher exists in it. A document belongs to the ICT month (`Asia/Ho_Chi_Minh`) of its `created_at`; an existing document keeps its original month when edited, posted, cancelled, or unlinked. The close stores revenue, cost, result, and each owner's 50/50 share: `result = revenue - cost`, `vp_share = sign(result) × ceil(|result| / 2)` (the odd `1đ` goes to `Vạn Phát`), `tn_share = result - vp_share`, both shares signed. It then locks the month against creating, posting, editing, cancelling, or unlinking `blowing_machine` documents dated in it. A zero-result month still closes and locks. Closing creates no cash voucher and changes no fund. The closed numbers never change afterwards.

**Payout and contribution are separate cash events.**

- Profit share: each owner's half is a `due-to`. A payout is a `PC` (`other`) tagged `blowing_machine` and `settlement_month`. `Vạn Phát`'s payout is an internal reallocation; `Tuệ Nhi`'s payout is real cash leaving the account. A payout may be smaller than the share, and the rest stays due.
- Loss share: each owner's half is a cash call of the same size. `Vạn Phát` has already advanced the operating cash, so its half is an internal `PT` that recognises the advance, and `Tuệ Nhi`'s half is a real `PT` collected from her. With an 80 triệu loss, each side contributes 40 triệu and `Tuệ Nhi` pays 40 triệu to `Vạn Phát`, which returns the fund to zero.
- A payout or contribution never changes the closed result, and it cannot exceed the owner's remaining share.

**Source documents replace the bridge.**

- The accountant records daily blown film output on `/blowing`. Each entry stores one `blowing_output` row and exactly one `production_in` row in `blowing_machine`. It writes no `van_phat` ledger row.
- A film sale posts when the accountant creates it. One shared flow, one shared price: every sale names a seller (`Người bán`: `Vạn Phát` or `Tuệ Nhi`) and a customer (`Khách hàng`: a catalog partner, or `Vạn Phát (nội bộ)` when the seller keeps the film). Every sale stores the entered price per kg, subtotal, fixed 8% VAT, and total from the same arithmetic. The API still accepts the old `buyer`/`partnerId` names as aliases of `seller`/`customerId`. Three situations: (a) Vạn Phát self-buy with the internal customer, stock into Vạn Phát, no receivable; (b) Vạn Phát resell to a catalog partner, no stock move; (c) Tuệ Nhi resell to a catalog partner, no stock move and no cash voucher. A resell to a credit-mode partner produces a `blowing_machine` receivable for the full total on its channel.
- Two-tier routing (derived memo, no new voucher): tier 1 is what the seller owes Máy thổi (the sale total per posted sale, grouped per seller in `blowingInternalDebts`); tier 2 is what the end customer owes the seller (the credit-mode receivable above). Tier 1 is scoped to the selected month: only posted sales whose ICT month (`YYYY-MM`) equals the requested month count, so switching months updates both the documents table and the memo together. There is still no statutory inter-unit debt account `TK 136/336` and no supplier payable between Vạn Phát and Máy thổi: tier 1 is a board memo, never a `purchase_order`, never a voucher, never part of the close or the fund.
- A situation (a) sale writes exactly one `film_purchase` copy (`seller = blowing_machine`, unique `film_sale_id`) and one positive `receipt` row in `van_phat` stock. The stock row takes the sale's `createdAt`, so the stock month and the locked blowing month are the same. Editing the sale rewrites the copy and appends a reversal plus the new receipt; cancelling appends the reversal and marks the copy `cancel`. Resell situations (b) and (c) write no purchase copy and move no stock.
- Tuệ Nhi selling to Vạn Phát is a direct `film_purchase` with `seller = tue_nhi` and her active customer partner. It writes the same one `receipt` row and reverses on cancel. It carries no `purchase_order`, no supplier payable, no `cash_voucher`, and no approval step.
- Neither flow has a price list: the purchase copy copies the sale's money fields. Revenue of every posted film sale stays on `blowing_film_sale`; the close below still reads only that table. A partner `PT` receipt voucher of category `film_sale_receipt` allocates to posted film sales of the same partner and clears the blowing receivable line by line; an over-allocation is refused.
- Plastic, electricity, water, and salary each create one separate `cash_voucher` on `blowing_machine`. Plastic uses `raw_material_purchase`, electricity and water use `operations`, and salary uses `salary` with an employee.
- **Blowing debt on the boards.** A resell to a credit-mode partner opens a `blowing_machine` receivable for the full total on its channel (`van_phat` for situation (b), `tue_nhi` for situation (c)); prepaid and postpaid partners open none. A `film_sale_receipt` `PT` from the same partner allocates to posted sales and clears the receivable line by line. Blowing payables read purchase orders with `unit = blowing_machine`, net of received quantity, posted supplier payments, and allocated `supplier_payment` lines; direct cash costs never enter the payable because they are vouchers, not supplier documents.
- `POST /api/money/blowing/close` accepts `{ month }`. It ignores any body `revenue` or `cost`. Revenue is the sum of posted film sale subtotals before VAT in the ICT month. Cost is the sum of posted non-settlement blowing payment vouchers in that month, including other operating costs. Payouts and contributions carry `settlement_month` and never change the result.

---

## 7. Refusal cases summary

Refusal cases live in [glossary.md](glossary.md) (`error/` and `refusal/` namespaces); the codes are named inline where each rule raises them.

The cashbook and account activity default to `Tháng này` in Vietnam. The period limits vouchers and transfers shown. Account balances and receivable and payable totals remain cumulative.
