# Inventory

Kho provides stock balances and stock cards for inventory items, with ledger movement and quantities by warehouse.

## Sub-features

- `inventory-balances` shows on-hand items and filters by stock group.
- `inventory-card` opens dated movements for the selected item and warehouse.
- `inventory-missing` handles an unavailable stock-card link.
- `inventory-offcut` badges retained rolls, displays film width (`Khổ`, mm) and thickness (`Dày`, mic) on `Màng NVL`, and filters `Màng NVL` by `Cuộn dư` plus multi-token search across material name, width, and thickness (e.g. `PET 300`, `12mic`, `PE 285`, `280-330`). Quotation links apply material and width to available offcuts and show a removable filter chip. The stock card shows linked slitting adjustments.
- `inventory-persist` shows the closing balance after a stock movement or reload.

## How to get to it (user POV)

Choose `Kho`, visit `/inventory`, or follow a stock card link such as `/inventory?card=<item-id>&warehouse=van_phat`. Director or accountant with the screen grant.

## Driving it with the local browser harness

Use the isolated director seed for snapshots and the disposable E2E database for stock mutations.

1. Run the snapshot and confirm the expected UI state. The screen heading is `Kho` and its content is available.

   ```sh
   node scripts/control-v3.mjs snapshot /inventory --isolated --expect-screen "Kho" --expect-no-text "Không có quyền" --allow-empty --out ".audit/feature-map/inventory"
   ```

2. **Proof.** Inspect the printed URL and PNG and ARIA JSON paths. Confirm the final pane or selected control in the ARIA tree and retain the evidence after cleanup.

3. For populated data and mutation or refusal assertions, run the fixture-backed scenario. Use the Playwright transcript and affected document state as evidence.

   ```sh
   ALLOW_LOCAL_E2E=1 pnpm test:e2e inventory.spec.ts --project=chromium --retries=0
   ```

## Stock after film slitting

```sh
ALLOW_LOCAL_E2E=1 pnpm test:e2e inventory.spec.ts --project=chromium -g "standalone production split" --retries=0
```

The fixture splits 25 m of 1,100 mm film into two 450 mm cuts and keeps the 200 mm remnant from the Production toolbar. Open `Kho → Màng NVL` and reload. Verify 75 m of source film, 50 m of cut film, and 25 m of remnant. The stock cards share the adjustment code. Retain the reloaded balances and ledger screenshots under `.audit/playwright/<port>/`.

## Gotchas

Use the same warehouse and unit for opening and closing quantities. A missing card ID exercises a different path from an empty list.
