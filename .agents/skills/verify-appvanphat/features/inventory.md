# Inventory

Kho provides stock balances and stock cards for inventory items, with ledger movement and quantities by warehouse.

## Sub-features

- `inventory-balances` shows on-hand items and filters by stock group.
- `inventory-card` opens dated movements for the selected item and warehouse.
- `inventory-missing` handles an unavailable stock-card link.
- `inventory-slit` opens the single desktop `Chia cuộn` action and records the split in the stock ledger. The drawer explains when there is no eligible source roll.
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

On desktop, choose the plain-film stock group and open `Chia cuộn`. With the isolated director seed and no eligible source roll, the drawer reports the missing prerequisite. Retain the PNG and ARIA of the open drawer.

```sh
node scripts/control-v3.mjs snapshot /inventory --isolated --click inventory-tab-plain_film --click inventory-slit-open --before --expect-screen "Kho" --expect-text "Không có cuộn màng trơn tồn kho hợp lệ tại kho Vạn Phát." --out ".audit/feature-map/inventory-slit"
```

## Populated film split

```sh
ALLOW_LOCAL_E2E=1 pnpm test:e2e inventory.spec.ts --project=chromium -g "plain-film toolbar" --retries=0
```

The fixture seeds 100 m of active 1,100 mm plain film at kho Vạn Phát. In `Kho → Màng NVL`, confirm one `Chia cuộn` button. Select the seeded film, enter 25 m, 450 mm, and two cuts, keep the 200 mm offcut, and submit.

After reload, confirm 75 m of source film, 50 m of 450 mm film, and 25 m of 200 mm offcut. The test reads the stock-balance and stock-card APIs and checks that the split reference links movements of −25 m, +50 m, and +25 m. Retain the toolbar, drawer, reloaded balances, and source stock card PNGs under `.audit/playwright/<port>/`.

## Gotchas

Use the same warehouse and unit for opening and closing quantities. A missing card ID exercises a different path from an empty list.
