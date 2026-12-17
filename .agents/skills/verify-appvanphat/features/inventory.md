# Inventory

Kho provides stock balances and stock cards for inventory items, with ledger movement and quantities by warehouse.

## Sub-features

- `inventory-balances` shows on-hand items and filters by stock group.
- `inventory-card` opens dated movements for the selected item and warehouse.
- `inventory-missing` handles an unavailable stock-card link.
- `inventory-slit-empty` opens `Chia cuộn` and explains when there is no eligible source roll.
- `inventory-persist` shows the closing balance after a stock movement or reload.

## How to get to it (user POV)

Choose `Kho`, visit `/inventory`, or follow a stock card link such as `/inventory?card=<item-id>&warehouse=van_phat`. Director or accountant with the screen grant.

## Driving it with the local browser harness

Use the isolated director seed. A populated variant needs matching local fixture records.

1. Run the snapshot and confirm the expected UI state. The screen heading is `Kho` and its content is available.

   ```sh
   node scripts/control-v3.mjs snapshot /inventory --isolated --expect-screen "Kho" --expect-no-text "Không có quyền" --allow-empty --out ".audit/feature-map/inventory"
   ```

2. **Proof.** Inspect the printed URL and PNG and ARIA JSON paths. Confirm the final pane or selected control in the ARIA tree and retain the evidence after cleanup.

3. For populated data and mutation or refusal assertions, run the fixture-backed scenario. Use the Playwright transcript and affected document state as evidence.

   ```sh
   ALLOW_LOCAL_E2E=1 pnpm test:e2e inventory.spec.ts --project=chromium --retries=0
   ```

On desktop, choose the plain-film stock group and open `Chia cuộn`. With the isolated director seed and no eligible source roll, the drawer reports the missing prerequisite. Retain the PNG and ARIA of the open drawer.

```sh
node scripts/control-v3.mjs snapshot /inventory --isolated --click inventory-tab-plain_film --click inventory-slit-open --before --expect-screen "Kho" --expect-text "Không có cuộn màng trơn tồn kho hợp lệ tại kho Vạn Phát." --out ".audit/feature-map/inventory-slit"
```

## Gotchas

Use the same warehouse and unit for opening and closing quantities. A missing card ID exercises a different path from an empty list.

A successful slit needs an eligible plain-film roll at kho Vạn Phát with width and positive metre stock. The empty drawer recipe proves the entry point and warning.
