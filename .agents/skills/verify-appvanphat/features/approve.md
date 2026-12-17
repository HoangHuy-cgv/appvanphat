# Mobile expense approval

Duyệt chi lets a director review pending expense vouchers, approve them or reject them with a reason.

## Sub-features

- `approve-queue` shows pending expenses or the empty queue.
- `approve-detail` opens a selected voucher and returns to the queue.
- `approve-reject-cancel` closes rejection without changing voucher state.
- `approve-reject` requires a reason and removes the voucher from the queue.
- `approve-approve` updates the queue and posts the voucher.

## How to get to it (user POV)

Tap `Duyệt chi` in mobile navigation or follow the pending banner from `Tổng quan`. Route `/money/approve`. Use a director with finance access.

## Driving it with the local browser harness

Use the isolated director seed. A populated variant needs matching local fixture records.

1. Run the snapshot and confirm the expected UI state. The default empty queue is valid. The populated fixture opens a voucher and checks approve and reject results.

   ```sh
   node scripts/control-v3.mjs snapshot /money/approve --isolated --viewport 390x844 --expect-screen "Duyệt chi" --expect-no-text "Không có quyền" --allow-empty --out ".audit/feature-map/approve"
   ```

2. **Proof.** Inspect the printed URL and PNG and ARIA JSON paths. Confirm the final pane or selected control in the ARIA tree and retain the evidence after cleanup.

3. For populated data and mutation or refusal assertions, run the fixture-backed scenario. Use the Playwright transcript and affected document state as evidence.

   ```sh
   ALLOW_LOCAL_E2E=1 pnpm test:e2e mobile-director-redesign.spec.ts --project=chromium --retries=0
   ```

## Gotchas

Accountants cannot approve here. Opening a detail or dismissing the reason form leaves the voucher pending.
