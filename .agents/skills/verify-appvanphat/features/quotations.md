# Quotations

Xin giá captures requests for pricing, tracks quotation readiness and converts priced requests into draft orders.

## Sub-features

- `quotations-draft` opens and saves a quotation draft with product specifications.
- `quotations-pricing` shows validation and role-specific pricing controls.
- In the Director’s cockpit, flexible rotogravure lines show free Vạn Phát film after reservations. Each line ranks exact offcuts, nearby offcuts with the signed difference, exact regular film, then wider regular film suitable for slitting. The nearby band is `+30 mm / -20 mm` around the estimated width, prioritizing wider offcuts (`+mm`, smallest gap first) before narrower offcuts (`-mm`, smallest gap first). Film layer thickness (`mic`) is shown without filtering by total bag thickness: uniform thickness collapses once into the line heading (`~300mm · 12mic`), while mixed thicknesses show a compact per-row column.
- Pouch hints use a single-lane estimate of twice the pouch width plus twice any side gusset. Roll lines use the specified web width. Treat the list as width guidance and confirm material and setup before promising a roll. Offset and fixed-dimension lines omit the hints.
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

The `width steering appears only for flexible gravure lines` scenario captures `director-ranked-film-stock.png` after checking the reference width, wider-before-narrower `+30/-20 mm` ranking, uniform thickness collapse in the heading, and single-line rows in `Tồn màng`. Each row shows a short match badge, material name, width, optional per-row thickness (`mic`) when rolls differ, and free quantity. Long names are truncated visually and available on hover.

Use the fixture’s product specification and material data. A draft showing up in the list does not prove conversion.
