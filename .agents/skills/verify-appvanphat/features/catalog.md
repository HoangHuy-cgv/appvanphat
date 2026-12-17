# Catalog

Danh mục maintains partners, materials, products, print tools and employee records. Available tabs and edit controls depend on the signed-in role.

## Sub-features

- `catalog-tabs` switches between the authorized master lists.
- `catalog-search` filters the active list and can show an empty result.
- `catalog-edit` saves a permitted record or reports validation errors.
- `catalog-cancel` closes a draft without creating a record.
- `catalog-persist` shows saved master data after reopening.

## How to get to it (user POV)

Choose `Danh mục` or visit `/catalog`. Director, accountant, workshop manager and sales can enter when granted access. Sales sees the partner tab only. Use a director for employee management.

## Driving it with the local browser harness

Use the isolated director seed. A populated variant needs matching local fixture records.

1. Run the snapshot and confirm the expected UI state. The print-tool tab is selected and its table shows `Vị trí`.

   ```sh
   node scripts/control-v3.mjs snapshot /catalog --isolated --click catalog-tab-print-tool --before --expect-screen "Danh mục" --expect-no-text "Không có quyền" --expect-text "Vị trí" --allow-empty --out ".audit/feature-map/catalog"
   ```

2. **Proof.** Inspect the printed URL and PNG and ARIA JSON paths. Confirm the final pane or selected control in the ARIA tree and retain the evidence after cleanup.

3. For populated data and mutation or refusal assertions, run the fixture-backed scenario. Use the Playwright transcript and affected document state as evidence.

   ```sh
   ALLOW_LOCAL_E2E=1 pnpm test:e2e print-tool-master.spec.ts --project=chromium --retries=0
   ```

For other tabs, substitute the click handle with `catalog-tab-partner`, `catalog-tab-material`, `catalog-tab-product`, or `catalog-tab-employee`. Use `partner-master.spec.ts`, `material-master.spec.ts`, `product-master.spec.ts` or `employee-master.spec.ts` with the same test command for the corresponding edit and reload checks.

## Gotchas

The director seed may have no print-tool records. A selected tab and its toolbar can prove navigation. An edit proof needs a populated fixture and a reopened row.
