# Production board

Sản xuất moves work orders through workshop stages, with claim, output reporting, pause, completion and payment readiness visible on the cards.

## Sub-features

- `production-board` shows work by stage, including a mobile stage selector.
- `production-claim` claims a stage for work.
- `production-report` records output or shows quantity validation.
- `production-pause` records a pause reason and allows resuming.
- `production-prep` gates lamination and cutting independently on material readiness for offset pouches.
- `production-slit` opens `Chia cuộn` on the toolbar or in a work order’s plain-film prep panel.
- `production-settlement` locks the gated stage until the order receivable is paid.
- `production-persist` reopens the board with the resulting stage and output.

## How to get to it (user POV)

Choose `Sản xuất` or visit `/production`. Use desktop director for the recipe. Workshop managers and accountants may enter with the grant. Sales is refused.

## Driving it with the local browser harness

Use the disposable fixture with a seeded spouted sales order, available material and an outstanding receivable. The runner builds these prerequisites and exercises the production card actions in Chromium.

1. Run the order-to-production scenario.

   ```sh
   pnpm verify:flow production
   ```

2. Confirm draft and stage changes, claim, report, pause and resume. At the gate, verify the blocked stage and the unpaid balance. The scenario posts collection via the local API, reloads the board and proves that reporting unlocks. Confirm the closing receivable and stock assertions.
3. **Proof.** Retain the transcript and `production-before-payment.png` and `production-after-payment.png` under the printed `.audit/playwright/<port>/` directory. Verify they remain after teardown.

For the offset-pouch preparation variant, run the fixture on a director session. Save the readiness forms and check that `Đủ ghép thân` and `Đủ cắt túi` appear at their respective steps. The test checks stage refusals before prerequisites and reopens the drawer to verify the saved width.

```sh
ALLOW_LOCAL_E2E=1 pnpm test:e2e production-board.spec.ts --project=chromium --retries=0 --grep "offset pouch preparation tracks"
```

## Linked film slitting

```sh
ALLOW_LOCAL_E2E=1 pnpm test:e2e laminated-pouch-flow.spec.ts --project=chromium --retries=0
```

From a pouch work order, open `Chuẩn bị màng → Chia cuộn`. Confirm the `Lệnh` heading, the prefilled 450 mm width, and eight single-line row labels. Split 25 m with two cuts, 20 mm of trim, and 1.25 kg recorded scrap. Keep the 180 mm remnant. Confirm prep readiness when the cut film is sufficient. Reload Inventory and verify the balances and the compact stock-card note (order code, `Biên 20mm`, and `1,25kg`). Retain the linked drawer, balances, and stock-card PNGs.

## Gotchas

The production card interactions are browser-driven. Commercial setup and payment use the local API, so this recipe leaves the sales-entry and payment-form UI untested. For pouch preparation, use the readiness badges and refusal assertions from the offset-pouch fixture. The payment-flow recipe covers the spouted pouch variant.
