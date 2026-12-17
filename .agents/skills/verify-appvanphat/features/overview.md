# Mobile overview

The mobile home summarizes authorized financial and workshop work, with links to items that need attention.

## Sub-features

- `overview-money` shows accounts and receivables only with access.
- `overview-workshop` shows relevant order and production summaries.
- `overview-pending` links the director to pending approvals.
- `overview-attention` opens the relevant list or detail with its filter.

## How to get to it (user POV)

On mobile, tap `Tổng quan` or visit `/overview`. Signed-in app roles see different cards.

## Driving it with the local browser harness

Use the isolated director seed. A populated variant needs matching local fixture records.

1. Run the snapshot and confirm the expected UI state. Inspect authorized KPI cards and select a relevant attention item in the populated scenario.

   ```sh
   node scripts/control-v3.mjs snapshot /overview --isolated --viewport 390x844 --expect-screen "Tổng quan" --expect-no-text "Không có quyền" --allow-empty --out ".audit/feature-map/overview"
   ```

2. **Proof.** Inspect the printed URL and PNG and ARIA JSON paths. Confirm the final pane or selected control in the ARIA tree and retain the evidence after cleanup.

3. For populated data and mutation or refusal assertions, run the fixture-backed scenario. Use the Playwright transcript and affected document state as evidence.

   ```sh
   ALLOW_LOCAL_E2E=1 pnpm test:e2e mobile-director-redesign.spec.ts --project=chromium --retries=0
   ```

## Gotchas

An empty approval queue and a user without money access have different visible states. Check the role and seed before interpreting an absent card.
