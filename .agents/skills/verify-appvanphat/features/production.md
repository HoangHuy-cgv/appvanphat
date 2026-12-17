# Production board

Sản xuất moves work orders through workshop stages, with claim, output reporting, pause, completion and payment readiness visible on the cards.

## Sub-features

- `production-board` shows work by stage, including a mobile stage selector.
- `production-claim` claims a stage for work.
- `production-report` records output or shows quantity validation.
- `production-pause` records a pause reason and allows resuming.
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

## Gotchas

The production card interactions are browser-driven. Commercial setup and payment use the local API, so this recipe leaves the sales-entry and payment-form UI untested. Review the laminating and roll-split selector assumptions when PR #562 lands.
