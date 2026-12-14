# Roles & permissions specification

Defines user personas, access boundaries, and the explicit action permissions matrix.

---

## 1. Concrete personas & devices

Factory operates without generic `admin` superusers. The Director holds top authority.

| Role (`role`)      | Vietnamese Label | Primary Device         | Operational Boundary                                                                                                                                                                                                                                                                                                                                                                                                                     |
| :----------------- | :--------------- | :--------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `director`         | Giám đốc         | Desktop                | Commercial & financial control, pricing `Xin giá` (`quotation`), customer payment mode switches to `postpaid` or `credit`, cash refund approval, `Máy thổi` 50/50 settlement, cancellation of active orders, account unlock, employee password reset.                                                                                                                                                                                    |
| `workshop_manager` | Quản lý xưởng    | Desktop                | Prices `Xin giá` (`unit_price`, `MOQ`, cylinder/plate fees; rejects quote if unfeasible), sets `Tuyến` on `laminated_pouch`, issues `SX` work orders, schedules stage cards, maintains products/BOM/tools/employees; ERPNext `Manufacturing User` (**does NOT create/edit/cancel `Đơn hàng`**, zero `IN` access).                                                                                                                        |
| `accountant`       | Kế toán          | Desktop                | Cash vouchers (`PT`/`PC`), payables/receivables, `Máy thổi` 50/50 settlement, `PO`/`PN`/`PX` & Thanh Tùng silk subcontracting (`IN`), confirmed `sale` edits before child docs, partner supplier role, catalog pricing/tools, creates/converts `Xin giá` & `Đơn hàng`, and production stage floor execution on Desktop (`Nhận`/`Dừng`/`Tiếp tục`/`Báo SL`/`Hoàn tất`) on behalf of factory workers, who do not log in themselves (§3.3). |
| `sales`            | Kinh doanh       | Desktop                | Own `Đối tác` (`customer`-role, `salesperson_id === me.id` on `/catalog`), `Xin giá` (`pending_price` create/edit & convert on own customers), `Đơn hàng` (`draft` create/edit & `Chốt đơn` on catalog items; `tui_ngcs >= selling_price`), design files, `PT` drafts (and cancel own unposted `draft` `PT` inside `Đơn hàng`), read-only `PX` inspection (`Đơn hàng`).                                                                  |
| `warehouse`        | Thủ kho          | — (no desktop screens) | Physical inventory counts & proof photos saved as `receipt_draft` and `Phiếu trả hàng` draft, and drafting a delivery by attaching the signed-slip photo (`delivery_draft`); on Desktop the accountant (or director) performs these steps on the warehouse's behalf (§3.2), and the accountant or director confirms `delivery_done`; zero `IN` access, zero prices.                                                                      |

---

## 2. Explicit action matrix

Conforms to ERPNext Role Permissions model: permissions are strictly explicit (`yes`, `scoped`, `no`). Numeric rank-ladder auto-inheritance is banned.

| Business Action                                                                                                        |      Director       |              Workshop Manager              |        Accountant         |          Sales           | Warehouse  |
| :--------------------------------------------------------------------------------------------------------------------- | :-----------------: | :----------------------------------------: | :-----------------------: | :----------------------: | :--------: |
| Create / edit `Xin giá` spec (`pending_price`)                                                                         |         yes         |                     no                     |            yes            |           own            |     no     |
| Enter / reject price & `MOQ` on `Xin giá` (`pending_price -> priced / rejected`)                                       |         yes         |                    yes                     |            no             |            no            |     no     |
| Mark `priced` `Xin giá` declined (`rejected`) / Cancel own unconverted quote                                           |         yes         |                     no                     |            yes            |           own            |     no     |
| Convert `priced` `Xin giá` -> `Product` + `Đơn hàng` (`CONVERT_TO_ORDER`)                                              |         yes         |                     no                     |            yes            |           own            |     no     |
| Create / edit `Đơn hàng` (`draft`, catalog items only)                                                                 |         yes         |                     no                     |            yes            | own (`tui_ngcs >= list`) |     no     |
| Confirm / Submit `Đơn hàng` (`draft -> sale` after Gate 1)                                                             |         yes         |                     no                     |            yes            |           own            |     no     |
| Create / edit partner customer role (`Đối tác`)                                                                        |         yes         |                     no                     |            yes            |           own            |     no     |
| Create / edit supplier role / material                                                                                 |         yes         |                     no                     | yes (supplier + identity) |            no            |     no     |
| Create / edit product, spec, or BOM                                                                                    |         yes         |                    yes                     |            yes            |            no            |     no     |
| Set product selling price & `tui_ngcs` silk print price                                                                |         yes         |                     no                     |            yes            |            no            |     no     |
| Create / edit `print_tool` (`Trục in`) master                                                                          |         yes         |                    yes                     |            yes            |            no            |     no     |
| Deactivate partner / product / material                                                                                |         yes         |                     no                     |            no             |            no            |     no     |
| Hire / move role / deactivate employee (non-director)                                                                  |         yes         |                    yes                     |            yes            |            no            |     no     |
| Attach / replace design file (before child `PO`/`IN`/`SX` or on `draft`)                                               |         yes         |                     no                     |            yes            |           own            |     no     |
| Edit confirmed `sale` order (before live child `PO`/`SX`/`IN`/`PX`)                                                    |         yes         |                     no                     |            yes            |            no            |     no     |
| Create / edit a post-sale cylinder charge (`sales_tool_charge`, `draft` on a `sale` order)                             |         yes         |                     no                     |            yes            |            no            |     no     |
| Approve the post-sale cylinder charge on a `sale` order (never by its creator)                                         |         yes         |                     no                     |            yes            |            no            |     no     |
| Set / switch `Tuyến` (`laminated_pouch` before live `PO`/`SX`)                                                         |         yes         |                    yes                     |            no             |            no            |     no     |
| Cancel `draft` `DH` / Cancel `draft` `SX`                                                                              |         yes         |                 `SX` only                  |         `DH` only         |         own `DH`         |     no     |
| Cancel confirmed `sale` order (`DH`)                                                                                   |         yes         |                     no                     |            no             |            no            |     no     |
| Switch customer payment mode to `postpaid` or `credit` (`set_customer_to_postpaid`)                                    |         yes         |                     no                     |            no             |            no            |     no     |
| Record money-in cash voucher (`PT`)                                                                                    |         yes         |                     no                     |            yes            |        draft only        |     no     |
| Cancel own `draft` `PT` / Approve `PT` & `Phân bổ`                                                                     |         yes         |                     no                     |            yes            |    own `draft` cancel    |     no     |
| Record cash out voucher (`PC`) & `Máy thổi` 50/50                                                                      | yes (posts at once) |                     no                     |    yes (`unapproved`)     |            no            |     no     |
| Set an account opening balance (`set_opening_balance`)                                                                 |         yes         |                     no                     |            yes            |            no            |     no     |
| Record blowing film output, film sale, expense, and derived month close                                                |         yes         |                     no                     |            yes            |            no            |     no     |
| Record / cancel a Vạn Phát film purchase (`film_purchase`, including the Tuệ Nhi-to-Vạn Phát direction)                |         yes         |                     no                     |            yes            |            no            |     no     |
| Record / cancel a Tuệ Nhi customer film sale (`tue_nhi_film_sale`)                                                     |         yes         |                     no                     |            yes            |            no            |     no     |
| Approve cash out voucher (`PC`) `unapproved -> posted`                                                                 |         yes         |                     no                     |            no             |            no            |     no     |
| Create cash refund (`PC` `customer_refund`)                                                                            |         yes         |                     no                     |            yes            |            no            |     no     |
| Approve cash refund (`PC` `customer_refund`)                                                                           |         yes         |                     no                     |            no             |            no            |     no     |
| Create / edit purchase order (`PO`) & close short (`Chốt nhận đủ`)                                                     |         yes         |                     no                     |            yes            |            no            |     no     |
| Draft receipt `PN` / `Phiếu trả hàng` (`is_return`)                                                                    |         yes         |                     no                     |            yes            |            no            |    yes     |
| Record a direct stock adjustment on `/inventory` (`record_stock_adjustment`)                                           |         yes         |                     no                     |            yes            |            no            |     no     |
| Record a scrap sale with paired `PT` on `/inventory` (`record_scrap_sale`, both warehouses, paired cancel with reason) |         yes         |                     no                     |            yes            |            no            |     no     |
| Post receipt `PN` (`Nhập kho`, 1-step Desktop or approve draft) / `Phiếu trả hàng` (R2 photo)                          |         yes         |                     no                     |            yes            |            no            |     no     |
| Dispatch / reconcile Thanh Tùng silk print (`IN`)                                                                      |         yes         |                     no                     |            yes            |            no            |     no     |
| Create / approve work order (`SX`)                                                                                     |         yes         |                    yes                     |            no             |            no            |     no     |
| Claim a waiting stage card on `/production` (`Nhận` / `Tiếp tục`)                                                      |         yes         |                    yes                     |            yes            |            no            |     no     |
| Enter a stage output on `/production` (`Ghi sản lượng`)                                                                |         yes         |                    yes                     |            yes            |            no            |     no     |
| Complete a stage and record its scrap weigh (`Hoàn tất bước`)                                                          |         yes         |                    yes                     |            yes            |            no            |     no     |
| Pause and resume a work order on `/production` (`Dừng` / `Tiếp tục`)                                                   |         yes         |                    yes                     |            yes            |            no            |     no     |
| Mark `Ưu tiên` on `/production`                                                                                        |         yes         |                    yes                     |            no             |            no            |     no     |
| Draft delivery note (`PX` `delivery_draft`)                                                                            |         yes         |                     no                     |            yes            |            no            |    yes     |
| Complete delivery with the signed-slip photo (`PX` `Xác nhận giao`)                                                    |         yes         |                     no                     |            yes            |            no            |     no     |
| Replace the delivery proof photo while `delivery_draft`                                                                |     own upload      |                     no                     |        own upload         |            no            | own upload |
| Cancel draft delivery note (`PX` `delivery_draft`)                                                                     |         yes         |                     no                     |            yes            |            no            |     no     |
| View customer prices & order balances                                                                                  |         yes         | yes (`Xin giá` pricing; read-only on `DH`) |            yes            |           own            |     no     |
| View supplier prices & payables                                                                                        |         yes         |                     no                     |            yes            |            no            |     no     |
| Unlock locked employee account                                                                                         |         yes         |                     no                     |            no             |            no            |     no     |
| Reset employee password (forgotten password)                                                                           |         yes         |                     no                     |            no             |            no            |     no     |

Cash-out approval is the `unapproved` cell: an accountant `PC` lands `unapproved` and only a Director approval posts it ([money.md §2.1](money.md)). A count stays optional and untimed, and the direct adjustment that records one follows [supply.md §2](supply.md). Replacing a delivery proof photo follows [flow.md §4.1](flow.md). Approving the post-sale cylinder charge follows [money.md §3.1](money.md): the creator never approves their own draft. A product save that changes `selling_price` or `silk_print_price` is refused whole for a role in the `no` cell of the price row: nothing is stored, not even a spec field typed in the same save, and the refusal is `price_refused`.

The `warehouse` `yes` cells above are action-level permissions: on Desktop the screen steps are performed by the accountant (or director) on the warehouse's behalf (§3.2), because `warehouse` holds no desktop screen (§3).

---

## 3. Screen access

Desktop screens (`8` nav hubs): `Danh mục` (`/catalog`: `director`, `workshop_manager`, `accountant`, `sales` own `Đối tác` tab only), `Xin giá` (`/quotations`: `director`, `workshop_manager`, `sales`, `accountant`), `Đơn hàng` (`/sales`: `director`, `accountant`, `sales`, `workshop_manager`), `Mua hàng` (screen `purchase`, `/purchase`: `director`, `accountant`; `PO`, `PN`, and `IN`; the `/api/purchase` API and the screen are mounted), `Kho` (`/inventory`: `director`, `accountant`; the balance, stock card, direct count, delivery notes (`PX`), and scrap sales read and write `/api/inventory`), `Sản xuất` (`/production`: `director`, `workshop_manager`, `accountant`; the board, drawer, and `/api/production` are mounted), `Tài chính` (`/money`: `director`, `accountant`), `Máy thổi` (`/blowing`: `director`, `accountant`). `warehouse` holds no desktop screen (`SCREEN_ACCESS` grants zero screens): warehouse receipt/delivery paperwork on Desktop is entered by the accountant (or director) on the warehouse's behalf (§3.2).

### 3.1 Single role invariant

- One employee holds exactly one role (`400 second_role`).
- Login phone number is unique across employees (`409 duplicate_phone`).
- The Director chair is immutable and cannot be reassigned via employee master (`400 director_not_assignable`).

### 3.2 Desktop operational constraints

- Desktop roles: `director`, `workshop_manager`, `accountant`, and `sales` operate on Desktop screens. `warehouse` has no desktop screens: the accountant handles all warehouse/delivery receipt and dispatch operations on Desktop on behalf of the `warehouse` role (the accountant or director confirms `delivery_done`); the draft-and-post rules do not change.
- The accountant drafts a receipt, a supplier return, or a delivery note on Desktop, as rows §2 grant; the draft-and-post rules do not change. A direct stock adjustment is one of them: the accountant or the director records it on `/inventory` ([supply.md §2](supply.md)).
- Network behavior: Live network connection is required for mutations; offline saves fail explicitly with `"Mất kết nối. Cần có mạng để lưu."` (no silent background write queue; photo uploads retry up to 3 times keeping drafts open on failure, and an interrupted upload starts again rather than resuming).

### 3.3 Mobile scope

- Desktop first: every screen is built for Desktop. All current pre-launch operations run on Desktop: the accountant (or director) performs warehouse/delivery receipt & dispatch on Desktop on behalf of the warehouse (§3.2), and enters production stage claims, output reports, pauses, and completions on Desktop on behalf of factory workers, who do not log in themselves.
- Mobile technician self-service (job claiming & output reporting defaulting to the technician's stage column) is a future phase only: no mobile work is needed right now. `technician`/`worker` exist only as display-only factory employee codes (future-mobile scaffolding): they cannot sign in, hold no screens, and are tracked in `docs/BACKLOG.md`.

---

## 4. Refusal cases summary

Refusal cases live in [glossary.md](glossary.md) (`error/` and `refusal/` namespaces); the codes are named inline where each rule raises them.
