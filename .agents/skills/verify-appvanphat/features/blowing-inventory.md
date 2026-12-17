# Blowing workshop inventory

Kho Máy thổi shows the workshop warehouse. Eligible users can switch between balances and scrap activity.

## Sub-features

- `blowing-inventory-warehouse` opens the workshop stock view.
- `blowing-inventory-scrap` exposes the scrap view to eligible users.
- `blowing-inventory-card` shows movements for a workshop item.
- `blowing-inventory-empty` renders the selected view even when no workshop records exist.

## How to get to it (user POV)

Choose `Kho Máy thổi` under `Máy thổi` or visit `/blowing-inventory`. Director or accountant with the screen grant.

## Driving it with the local browser harness

Use the isolated director seed. A populated variant needs matching local fixture records.

1. Run the snapshot and confirm the expected UI state. The stock tab is selected and the workshop warehouse is shown.

   ```sh
   node scripts/control-v3.mjs snapshot /blowing-inventory --isolated --click blowing-inventory-view-stock --before --expect-screen "Kho máy thổi" --expect-no-text "Không có quyền" --allow-empty --out ".audit/feature-map/blowing-inventory"
   ```

2. **Proof.** Inspect the printed URL and PNG and ARIA JSON paths. Confirm the final pane or selected control in the ARIA tree and retain the evidence after cleanup.

3. **Populated proof.** Run the inventory fixture that seeds resin in the workshop warehouse. It follows the `Kho máy thổi` link and asserts the resin row shows `40` and `Đủ hàng`.

   ```sh
   ALLOW_LOCAL_E2E=1 pnpm test:e2e inventory.spec.ts --project=chromium --retries=0 --grep "I1-I3 balance, stock card, and direct count"
   ```

When scrap sales are enabled for the local account, repeat with `--click blowing-inventory-view-scrap`; inspect the selected scrap tab and rows or empty state.

## Gotchas

Use workshop stock data for the card check. Report scrap as unreachable if its permission is missing, with the role and route attempted.
