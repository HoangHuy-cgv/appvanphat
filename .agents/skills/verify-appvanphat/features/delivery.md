# Delivery

Giao hàng shows eligible orders and saved delivery notes. Posted deliveries update fulfilment and the relevant stock movement.

## Sub-features

- `delivery-candidates` shows delivery readiness and blockers.
- `delivery-notes` lists existing delivery documents.
- `delivery-proof` requires the applicable delivery photo.
- `delivery-persist` shows the posted note and updated order quantity after reload.

## How to get to it (user POV)

Choose `Giao hàng` or visit `/delivery`. Director or accountant with the screen grant.

## Driving it with the local browser harness

Use the isolated director seed. A populated variant needs matching local fixture records.

1. Run the snapshot and confirm the expected UI state. The notes tab is selected. Use a produced order and a test photo for the populated workflow.

   ```sh
   node scripts/control-v3.mjs snapshot /delivery --isolated --click delivery-tab-notes --before --expect-screen "Giao hàng" --expect-no-text "Không có quyền" --allow-empty --out ".audit/feature-map/delivery"
   ```

2. **Proof.** Inspect the printed URL and PNG and ARIA JSON paths. Confirm the final pane or selected control in the ARIA tree and retain the evidence after cleanup.

3. For populated data and mutation or refusal assertions, run the fixture-backed scenario. Use the Playwright transcript and affected document state as evidence.

   ```sh
   ALLOW_LOCAL_E2E=1 pnpm test:e2e delivery.spec.ts --project=chromium --retries=0
   ```

## Gotchas

A candidate row alone does not prove delivery. Check the resulting note and the quantity ledger.
