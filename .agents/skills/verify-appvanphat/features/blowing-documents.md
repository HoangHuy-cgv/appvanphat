# Blowing workshop documents

Chứng từ Máy thổi groups workshop output and film-related documents for review and entry.

## Sub-features

- `blowing-documents-list` shows documents for a selected month and applicable filters.
- `blowing-documents-entry` opens creation for the selected document type.
- `blowing-documents-post` shows saved workshop records and related trading state.
- `blowing-documents-empty` shows no rows when a period contains no documents.

## How to get to it (user POV)

Choose `Chứng từ Máy thổi` under `Máy thổi` or visit `/blowing-documents`. Director or accountant with the screen grant.

## Driving it with the local browser harness

Use the isolated director seed. A populated variant needs matching local fixture records.

1. Run the snapshot and confirm the expected UI state. The screen heading is `Chứng từ Máy thổi` and its content is available.

   ```sh
   node scripts/control-v3.mjs snapshot /blowing-documents --isolated --expect-screen "Chứng từ Máy thổi" --expect-no-text "Không có quyền" --allow-empty --out ".audit/feature-map/blowing-documents"
   ```

2. **Proof.** Inspect the printed URL and PNG and ARIA JSON paths. Confirm the final pane or selected control in the ARIA tree and retain the evidence after cleanup.

3. For populated data and mutation or refusal assertions, run the fixture-backed scenario. Use the Playwright transcript and affected document state as evidence.

   ```sh
   ALLOW_LOCAL_E2E=1 pnpm test:e2e blowing-month-close.spec.ts --project=chromium --retries=0
   ```

For cross-company film trading use the same targeted test command with `film-trades.spec.ts`.

## Gotchas

Use a seeded workshop month and match the active filter before asserting absence. Use desktop for entry.
