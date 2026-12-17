# Purchasing

Mua hàng tracks purchase orders, receipts and other supplier documents. Users can inspect the remaining quantity and linked payment status.

## Sub-features

- `purchase-orders` lists supplier purchase orders.
- `purchase-receive` records partial or full receipts and refreshes outstanding quantities.
- `purchase-validation` refuses invalid quantities without changing receipt totals.
- `purchase-persist` reopens recorded documents with their saved lines and amounts.

## How to get to it (user POV)

Choose `Mua hàng` or visit `/purchase`. Director or accountant with the screen grant.

## Driving it with the local browser harness

Use the isolated director seed. A populated variant needs matching local fixture records.

1. Run the snapshot and confirm the expected UI state. The purchase-order tab is selected. Populated proof needs a local supplier, materials and an order.

   ```sh
   node scripts/control-v3.mjs snapshot /purchase --isolated --click purchase-tab-order --before --expect-screen "Mua hàng" --expect-no-text "Không có quyền" --allow-empty --out ".audit/feature-map/purchase"
   ```

2. **Proof.** Inspect the printed URL and PNG and ARIA JSON paths. Confirm the final pane or selected control in the ARIA tree and retain the evidence after cleanup.

3. For populated data and mutation or refusal assertions, run the fixture-backed scenario. Use the Playwright transcript and affected document state as evidence.

   ```sh
   ALLOW_LOCAL_E2E=1 pnpm test:e2e purchase.spec.ts --project=chromium --retries=0
   ```

## Gotchas

Receipt quantity and linked supplier payments are separate observations. Reopen a saved receipt or order to assert persistence.
