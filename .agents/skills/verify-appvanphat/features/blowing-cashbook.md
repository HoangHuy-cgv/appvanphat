# Blowing workshop cashbook

Sổ quỹ Máy thổi tracks workshop cash movements and month settlement independently of the main finance cashbook.

## Sub-features

- `blowing-cashbook-period` switches between current and previous months.
- `blowing-cashbook-cash` shows workshop-only transactions in the selected month.
- `blowing-cashbook-close` settles a month and reports blockers when prerequisites are unmet.
- `blowing-cashbook-persist` shows the resulting month status after reopening.

## How to get to it (user POV)

Choose `Sổ quỹ Máy thổi` under `Máy thổi` or visit `/blowing`. Director or accountant with the screen grant.

## Driving it with the local browser harness

Use the isolated director seed. A populated variant needs matching local fixture records.

1. Run the snapshot and confirm the expected UI state. The previous month is selected and its cashbook is shown.

   ```sh
   node scripts/control-v3.mjs snapshot /blowing --isolated --click blowing-month-previous --before --expect-screen "Sổ quỹ Máy thổi" --expect-no-text "Không có quyền" --allow-empty --out ".audit/feature-map/blowing-cashbook"
   ```

2. **Proof.** Inspect the printed URL and PNG and ARIA JSON paths. Confirm the final pane or selected control in the ARIA tree and retain the evidence after cleanup.

3. For populated data and mutation or refusal assertions, run the fixture-backed scenario. Use the Playwright transcript and affected document state as evidence.

   ```sh
   ALLOW_LOCAL_E2E=1 pnpm test:e2e blowing-month-close.spec.ts --project=chromium --retries=0
   ```

## Gotchas

Use the fixture month with activity for closing. Use desktop for entry and settlement.
