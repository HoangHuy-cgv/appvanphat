# Sales orders

Đơn hàng shows the order pipeline, payment and fulfilment status, and related documents.

## Sub-features

- `sales-list` filters by order status, including `Chờ chốt` and `Chờ thu tiền`.
- `sales-draft` creates an order from a priced product and persists it on reopen.
- `sales-confirm` enforces the deposit requirement before `Chốt đơn`.
- `sales-cancel` allows the user to keep the draft or confirm cancellation.
- `sales-detail` reopens the selected order and its related documents.

## How to get to it (user POV)

Choose `Đơn hàng`, visit `/sales`, or follow a linked order to `/sales?open=<order-id>`. Director, accountant, workshop manager and sales can enter when granted access. Use desktop sales or director for the edit path.

## Driving it with the local browser harness

Use the isolated director seed. A populated variant needs matching local fixture records.

1. Run the snapshot and confirm the expected UI state. The `Chờ chốt` tab is selected. With fixtures, only orders awaiting confirmation appear.

   ```sh
   node scripts/control-v3.mjs snapshot /sales --isolated --click sales-tab-pending --before --expect-screen "Đơn hàng" --expect-no-text "Không có quyền" --allow-empty --out ".audit/feature-map/sales"
   ```

2. **Proof.** Inspect the printed URL and PNG and ARIA JSON paths. Confirm the final pane or selected control in the ARIA tree and retain the evidence after cleanup.

3. For populated data and mutation or refusal assertions, run the fixture-backed scenario. Use the Playwright transcript and affected document state as evidence.

   ```sh
   ALLOW_LOCAL_E2E=1 pnpm test:e2e sales.spec.ts --project=chromium --retries=0
   ```

## Gotchas

Use the selected order ID when testing a detail link. A draft and an order waiting for collection belong to different tabs.
