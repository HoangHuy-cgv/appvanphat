# Quotations

Xin giá captures requests for pricing, tracks quotation readiness and converts priced requests into draft orders.

## Sub-features

- `quotations-draft` opens and saves a quotation draft with product specifications.
- `quotations-pricing` shows validation and role-specific pricing controls. The Director sees a compact offcut hint under the specifications of flexible pending-price rotogravure quotations with available matching offcuts.
- `quotations-convert` creates an order from a ready quotation and links the result.
- `quotations-filter` reports a complete empty list for unmatched requests.

## How to get to it (user POV)

Choose `Xin giá` or visit `/quotations`. Director, accountant, workshop manager and sales can enter when granted access. Use desktop sales or director for editing.

## Driving it with the local browser harness

Use the isolated director seed. A populated variant needs matching local fixture records.

1. Run the snapshot and confirm the expected UI state. The screen heading is `Xin giá` and its content is available.

   ```sh
   node scripts/control-v3.mjs snapshot /quotations --isolated --expect-screen "Xin giá" --expect-no-text "Không có quyền" --allow-empty --out ".audit/feature-map/quotations"
   ```

2. **Proof.** Inspect the printed URL and PNG and ARIA JSON paths. Confirm the final pane or selected control in the ARIA tree and retain the evidence after cleanup.

3. For populated data and mutation or refusal assertions, run the fixture-backed scenario. Use the Playwright transcript and affected document state as evidence.

   ```sh
   ALLOW_LOCAL_E2E=1 pnpm test:e2e quotations.spec.ts --project=chromium --retries=0
   ```

## Gotchas

The `director opens matching film offcuts from the quotation hint` scenario checks strict-size suppression, follows the hint to ranked stock, clears the filter and captures both screens.

Use the fixture’s product specification and material data. A draft showing up in the list does not prove conversion.
