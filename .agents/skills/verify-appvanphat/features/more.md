# Mobile screen directory

Xem thêm lists destinations available to the signed-in user, including separate links for the blowing workshop.

## Sub-features

- `more-list` shows granted links.
- `more-secondary` offers direct links to blowing workshop stock and documents when granted.
- `more-open` opens the selected route in the mobile shell.

## How to get to it (user POV)

On mobile, tap `Xem thêm` or visit `/more`. Use a signed-in app role with screen grants.

## Driving it with the local browser harness

Use the isolated director seed. A populated variant needs matching local fixture records.

1. Run the snapshot and confirm the expected UI state. The directory link opens `/sales`. The before capture shows `Xem thêm`.

   ```sh
   node scripts/control-v3.mjs snapshot /more --isolated --viewport 390x844 --click mobile-more-link-sales --before --expect-screen "Đơn hàng" --expect-no-text "Không có quyền" --allow-empty --out ".audit/feature-map/more"
   ```

2. **Proof.** Inspect the printed URL and PNG and ARIA JSON paths. Confirm the final pane or selected control in the ARIA tree and retain the evidence after cleanup.

3. For populated data and mutation or refusal assertions, run the fixture-backed scenario. Use the Playwright transcript and affected document state as evidence.

   ```sh
   ALLOW_LOCAL_E2E=1 pnpm test:e2e mobile-director-redesign.spec.ts --project=chromium --retries=0
   ```

## Gotchas

`Sản xuất` uses the bottom navigation for eligible roles. Verify that unavailable links are absent.
