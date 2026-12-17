# Finance

Tài chính shows the cashbook, accounts, receivables and payables. Voucher status determines whether a payment has posted.

## Sub-features

- `money-tabs` switches between cashbook, debts and accounts.
- `money-voucher` creates and reopens a voucher using the applicable approval flow.
- `money-validation` refuses an invalid voucher without changing balances.
- `money-balance` shows the posted amount in the account and related debt.

## How to get to it (user POV)

Choose `Tài chính` or visit `/money`. Director or accountant with the screen grant. Use desktop for voucher entry.

## Driving it with the local browser harness

Use the isolated director seed. A populated variant needs matching local fixture records.

1. Run the snapshot and confirm the expected UI state. The `Phải thu` tab is selected. Compare balances after posting with the fixture-backed test.

   ```sh
   node scripts/control-v3.mjs snapshot /money --isolated --click money-tab-receivable --before --expect-screen "Tài chính" --expect-no-text "Không có quyền" --allow-empty --out ".audit/feature-map/money"
   ```

2. **Proof.** Inspect the printed URL and PNG and ARIA JSON paths. Confirm the final pane or selected control in the ARIA tree and retain the evidence after cleanup.

3. For populated data and mutation or refusal assertions, run the fixture-backed scenario. Use the Playwright transcript and affected document state as evidence.

   ```sh
   ALLOW_LOCAL_E2E=1 pnpm test:e2e money.spec.ts --project=chromium --retries=0
   ```

## Gotchas

Drafts or unapproved vouchers and posted money have distinct effects. Verify the account and reference allocation together.
