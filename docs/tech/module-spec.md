# Module architecture & UI specifications

Technical specification for `src/modules/*` components, view conventions, and UI contracts in Bao Bì Vạn Phát v3.

## 1. Directory layout & discovery

Auto-discovery in `api/index.ts` and `app/main.tsx` dynamically mounts `routes.ts` and `entry.tsx`:

```
src/modules/<name>/
  routes.ts     HTTP boundary (input validation, explicit access: RouteAccess, & handlers; discovered by api/index.ts)
  entry.tsx     Browser route table (discovered automatically by app/main.tsx)
  schema.ts     Drizzle D1 table definitions owned by this module (single writer per table)
  model/        Pure algebraic domain types, state machines, math formulas (ZERO DB/HTTP I/O)
  service/      Database reads/writes, transactional consistency, and storage calls
  views/        React screens (List + Drawer using platform UI kit; no DB/service imports)
  public.ts     Explicit cross-module code contract (the ONLY TypeScript file other modules may import)
  public.css    Explicit cross-module stylesheet (the ONLY stylesheet other modules may import)
```

The current modules are those under `src/modules/`; `check-architecture.mjs` reads the actual imports and verifies they form an acyclic DAG, and that another module is reachable only through its `public.ts` or `public.css`. There is no separate boundary declaration to keep in sync. Note that optional files (`routes.ts`, `entry.tsx`, `schema.ts`, `views/`) are omitted when a module has no HTTP, UI, or stored tables.

Stylesheet layout: every non-platform UI module ships `public.css` as a single-line entry importing `./views/<module>.css` (`access` keeps `./views/screens.css`); all module-scoped rules live in that views file. `platform/public.css` alone owns global tokens, layout primitives, and all shared narrow-viewport (`max-width: 900px`) rules.

## 1.1 Name fields

`name`, `full_name`, and `code` are owned by [glossary.md §26](../business/glossary.md#26-name-fields).

## 1.2 File organization (cohesion & Locality of Behavior)

No hard line-count ceiling applies to source files. Avoid artificial file fragmentation or thin wrapper files created only to satisfy a line cap:

- **Colocation & lifecycle cohesion**: Keep things that change together in the same file (for example a drawer form with its local state, or a workflow state transition with its guards). Split a file only when it mixes **2 or more distinct lifecycles or actors** (such as list/read queries + workshop pricing + conversion orchestration, or HTTP request parsing + SQL batch writes + pure validation).
- **Pure `model/` vs I/O `service/` vs thin `views/`**: Pure domain invariants, state transitions, and math live in `model/` with zero DB/HTTP I/O; persistence transactions live in `service/`; React `views/` keep JSX shallow and move non-trivial state machines, parsers, or formatters into pure helpers.
- **Rule of three for shared helpers**: Extract a shared helper (into module local helpers or `platform/`) once a pattern appears in ≥ 3 call sites or represents a single-source-of-truth domain rule (e.g. `Asia/Ho_Chi_Minh` date formatting, money rounding, `textOrNull`, audit field recording). Avoid premature abstraction for 1–2 uses.
- **One declaration per wire shape**: a view type another module already publishes is imported from that module's `public.ts`, never restated.
- **No unreachable branch**: a branch the data model cannot produce is deleted, not kept as a fallback. A value that crosses a trust boundary keeps its validation.

## 2. UI list + drawer contract

A screen composes the shared components; it never restates their markup or rules. Ownership lives in code: `Drawer` (`src/modules/platform/views/Drawer.tsx`) owns drawer chrome, footer actions, and the print icon; `CatalogTable`, `useTablePage`, and `Pagination` own every list wrapper, fit-pagination, row rhythm, and column alignment; `SmartDate` owns every rendered date, on screen and on print. Row rhythm, `?page=` sync, and the narrow-viewport rules live in `src/modules/platform/public.css` and the components that read them. A screen that copies a wrapper or formats a date by hand is a review defect; the module architecture check refuses an import that crosses a module boundary.

- **One list table**: every list screen renders inside `.catalog-section` through `CatalogTable` + `useTablePage` + `Pagination` from `src/modules/platform/public.ts`. A screen supplies an explicit `<colgroup>`, its header row, sliced rows, and a test id, and never copies the wrapper.
- **Screen headers**: Follow the `/sales` rule — keep page `h1` `sr-only` (accessible name checked by `tests/unit/ui-page-titles.test.ts`), place tabs/filters/CTA on row 1, and omit `(N)` badge counts on tab labels.
- **Testability**: Place stable `data-testid` attributes on interactive elements for Playwright specs and `scripts/control-v3.mjs`.
- **CSV export**: Every main list table carries one `Xuất CSV` button (`action/export_csv` in `docs/business/glossary.md`) built from `ExportCsvButton` + `downloadCsv` in `src/modules/platform/views/csv.ts`. The export covers every currently filtered row (all pages) as UTF-8 BOM CSV with formula-injection neutralization and glossary headers, proved by `tests/e2e/table-csv-export.spec.ts` and `tests/unit/csv-export.test.ts`; whoever can view the screen can export it. The single-row desktop toolbar is proved by `tests/e2e/toolbar-single-row.spec.ts` (`@CSV2`), and the entry bundle budget by `tests/unit/bundle-splitting.test.ts`.
- **Mobile lists (`<= 768px`)**: `CatalogTable` derives `data-label` and the primary column (widest declared `colgroup` column, or `.cell-primary`) from the existing headers/columns. Shared CSS in `src/modules/platform/public.css` renders `.catalog-section .catalog-table` rows as tappable cards with the primary field on top and labeled key-value rows underneath; no screen duplicates the markup. Dense secondary tables inside drawers/modals use `.table-scroll` (`overflow-x: auto; min-width: max-content`) instead of squeezing columns.
- **Mobile Director-first shell (`<= 768px`)**: `useIsMobile()` (`platform/views/use-is-mobile.ts`, media query `max-width: 768px`) switches the shell and screens; desktop (`> 768px`) keeps its existing DOM and controls. `access` renders a bottom nav (`mobile-bottom-nav`) from `mobileTabsFor(role, screens)`: `Tổng quan` (`/overview`, owned by the `mobile` module), `Duyệt chi` (Director only, `/money/approve`, approval-queue badge), `Sản xuất` (when the role has `production`), and `Xem thêm` (`/more`, read-only directory). On mobile `/` lands on `/overview`; desktop `/` still redirects to `/sales` first. `GET /api/money/approval-queue` returns only `pay` + `unapproved` vouchers (with creator name resolved from the existing `created_by` employee record; no schema change) and is gated by `approve_payment_voucher`. Approval uses the existing approve/cancel mutations; the server-side self-approval and Director checks stay unchanged.
- **Open static content**: Separate content blocks and notes with whitespace or hairline dividers. Reserve frames for modal and PDF preview shells, Sales image upload/preview, danger and warning strips, mobile Director approval cards, Money's four interactive KPI tabs, and the mobile list row treatment above.
- **Two-column properties** use a consistent label width and left-align both labels and values, including product and payment rows on mobile order detail.
- **Film preparation** shows each track’s status and shortcut inline. Expand a track to edit secondary fields. Its save records status and details together.
- **Data entry**: Use the shared `InlineField` underline controls. Module views prohibit `<fieldset>`. Only `SignInPage.tsx` and `ChangePasswordPage.tsx` may use boxed `field__input` controls. Production forms use the shared underline without a full-border override. `tests/unit/ui-open-content.test.ts` enforces these source rules.
- **General notes** hold only exceptions outside standard rules and policies. Avoid repeating structured fields or exposing internal import tags. Use neutral secondary text and omit the row when the note is empty.
- **Mobile read-only screens (`<= 768px`)**: Sales opens a streamlined read-only detail (customer short name, status, date/route/owner, short-name lines, money summary, then design image + `Ghi chú` below payment) and hides create/edit/confirm/cancel/print/collect/export. Quotations, Purchase, Inventory/Delivery, Catalog, Money (outside `Duyệt chi`), and Blowing hide create/edit/delete/cancel/confirm/approve/invoice-edit/stock-count/compose/opening-balance/export/print triggers while keeping tabs, search, filters, and read-only detail drawers; backend permissions are unchanged.
- **Production mobile (`<= 768px`)**: `/production` renders the floor view: 3 stage tabs with counts and units (`Ghép màng (m)`, `Cắt túi (túi)`, `Phụ kiện (túi)`), compact filters (`Tất cả`, `Ưu tiên`, `Tạm dừng`), job cards with progress and pause reason, and only floor actions (`Nhận việc`/`Tiếp tục`, `Báo sản lượng`, `Tạm dừng`). Draft/admin work-order controls and the work-order drawer are hidden; the 4-column board stays unchanged on desktop (`> 768px`).

## 3. Client router fast path

- `src/modules/access/views/me-cache.ts` owns one in-memory `Me` cache plus in-flight promise deduplication shared by `shellLoader` and `readScreenMe`; sign-in, sign-out, change-password, and any 401/409 HTTP response clear or invalidate it.
- The `/` index route redirects inside its loader to `me.screens` (`/sales` first, else first mapped screen); `HomePage` stays as the fallback when no screen maps to a path.
- `app/main.tsx` registers the sales route's lazy chunk as the default-screen preloader from the `/sign-in` loader and `signInAction`; the root shell `shouldRevalidate` ignores child-route mutations and revalidates only on explicit revalidation.
- Proof: `tests/e2e/frontend-fast-nav.spec.ts` and `src/modules/access/views/me-cache.test.ts`.
