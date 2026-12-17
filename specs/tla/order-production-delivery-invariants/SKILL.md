---
name: order-production-delivery-invariants
description: "Formally verify the Order (DH) ↔ Production work order (SX) ↔ Delivery note (PX) lifecycle of baobivanphat-v3 with TLA+ and TLC. Use when changing approval, stage reporting, close/cancel, delivery posting, order cancel, or inventory ledger writes on that lifecycle, or when a race, partial failure, or business-doc drift is suspected there. Proves stock non-negativity, no double issue, ledger agreement, production-before-delivery, delivered-below-produced, and clean cancel semantics under concurrent operations."
---

# Order ↔ Production ↔ Delivery invariants

Formal model of the `Đơn hàng` → `Lệnh sản xuất` → `Phiếu giao` lifecycle, built from the
actual discrete steps of the production code. The model is the gate: a lifecycle change
lands only when TLC explores the whole state space with every invariant green.

## Scope and source of truth

Business rules come only from `docs/business/flow.md` (§2 orders, §3 work orders,
§4 delivery) and `docs/business/supply.md` (§2 ledger). The feature map covers
[sales](../../../.agents/skills/verify-appvanphat/features/sales.md),
[production](../../../.agents/skills/verify-appvanphat/features/production.md),
[delivery](../../../.agents/skills/verify-appvanphat/features/delivery.md), and
[inventory](../../../.agents/skills/verify-appvanphat/features/inventory.md).
The model mirrors the service layer:

| Operation                                               | Code                                       |
| ------------------------------------------------------- | ------------------------------------------ |
| `approveWorkOrder`                                      | `src/modules/production/service/orders.ts` |
| `addStageOutput`, `correctStageOutput`, `completeStage` | `src/modules/production/service/stages.ts` |
| `closeWorkOrder`, `cancelWorkOrder`                     | `orders.ts` + `service/close.ts`           |
| `createAndConfirmDelivery`, `confirmDelivery`           | `src/modules/sales/service/deliveries.ts`  |
| `cancelConfirmed`                                       | `src/modules/sales/service/cancel.ts`      |
| ledger writes                                           | `src/modules/supply/service/stock.ts`      |

Out of scope by design: the silk-screen returned-good path and the
stock/purchase delivery sources (only the workshop production source is
modelled). Payment, settlement (`settled_qty` stays ordered while a work
order is open), and Gate-2 math stay pure functions with unit tests; the
model assumes paid-up and covers the payment-mode delivery gate through
`pMode` (`credit` delivers partial output while running, `prepaid` holds
every delivery until the work order is `done`). Stage corrections racing
close stay operator-serialized in the UI; a downward `correct_step_report`
below the delivered quantity is allowed by `flow.md` §3.4 and needs no
invariant here.

## Invariants (each maps to a business rule)

- `I_StockNonNeg` — balance never below zero (`supply.md` §2).
- `I_NoDoubleIssue` — one approval issues its BOM exactly once.
- `I_LedgerAgree` — `sales_line_ledger.produced` = terminal stage total =
  finished-goods postings minus deliveries.
- `I_ProdBeforeDeliv` — in prepaid mode, a delivery posts only with its work order `done`.
- `I_DelivLteProd` — delivered never passes produced.
- `I_CancelCleanOrder` — a cancelled order carries no live child and no later delivery.
- `I_CancelCleanWO` — a cancelled work order stays cancelled.
- `I_ReturnsBounded` — returned material never passes issued material.

## Run it

Run from the repository root with Java 21 and the TLC jar at
`$HOME/dev/artifacts/tla/tla2tools.jar` (the path used by the local runner).
Use the config filename without `.cfg` from `model/`. Set the Java garbage
collector in the current shell before running TLC.

```bash
export JAVA_TOOL_OPTIONS="${JAVA_TOOL_OPTIONS:+$JAVA_TOOL_OPTIONS }-XX:+UseParallelGC"
bash specs/tla/order-production-delivery-invariants/scripts/run-tlc.sh v2-fixed
bash specs/tla/order-production-delivery-invariants/scripts/run-tlc.sh v1-current
bash specs/tla/order-production-delivery-invariants/scripts/run-tlc.sh v1-I_NoDoubleIssue
bash specs/tla/order-production-delivery-invariants/scripts/run-tlc.sh v2-I_NoDoubleIssue
```

`v2-fixed` checks the full conjunction. `v1-current` is expected to fail
on a counterexample. Use a matching `v1-I_*` and `v2-I_*` pair to check the
same invariant in both designs. TLC may generate counterexample trace files
under `model/`; keep those generated files out of the PR.

`FIXED` and `pMode` semantics are owned by
`model/OrderProductionDelivery.tla` and the service code in the scope
table above; this skill does not restate them. For a green `v2` run, TLC must report
`Model checking completed. No error has been found.` with `0 states left on queue`
and zero warnings.

## Proof layout

- `model/OrderProductionDelivery.tla` — the spec, both designs behind `FIXED`,
  both payment modes behind `pMode`.
- `model/v1-*.cfg` — current design: 8/8 invariants violated (counterexamples).
- `model/v2-*.cfg` — hardened design: green.
- TLC transcripts are saved outside the repo (local `${TLA_OUT_DIR:-${TMPDIR:-/tmp}/tla-transcripts}/`
  via `scripts/run-tlc.sh`) or uploaded as CI artifacts via
  `.github/workflows/tla.yml`, never committed under `proof/`.
  Reference run (2026-12-09): v2-fixed explores 129,591 states (2 initial
  states, one per `pMode`) to depth 16 with no error and zero warnings.

## Synced revisions

Stale `1dbd51e`/`4165d80` pins removed: the per-file commit table
drifted. Current freshness truth is enforced by
`node scripts/check-tla-freshness.mjs`, in two files with two meanings:
`scripts/tla-model-hashes.json` (the `*.tla` models only — bump it only
with a green TLC transcript cited in the PR) and
`scripts/covered-code-hashes.json` (drift baseline for the covered
service and docs files named in the scope table above — a baseline bump
alone is not TLC proof; re-run this skill and cite the run).

## Reading a result with /statechart

Paste a saved TLC transcript (a green `v2-<Invariant>` run, or a `v1`
counterexample from local `${TLA_OUT_DIR:-${TMPDIR:-/tmp}/tla-transcripts}/` or the
`tla-tlc-transcripts` CI artifact) into `/statechart` to render the lifecycle as a
state diagram: each TLC state becomes a node (`wo`, `stageOut`, `ledger`,
`delivered`, `pMode`), each action a labelled edge. A green run shows every
path ending in `done` program counters with all invariants intact; a red run
highlights the violating edge and the invariant it breaks — match that edge
to the discrete batch in the table above, then reproduce it with a
concurrency test beside the touched service before fixing.

## Changing the lifecycle

1. Encode the new discrete steps in the spec first, keeping each `await`ed batch
   its own action.
2. Run the `v2-*` configs. A red invariant means the change reopens a race:
   reproduce it with a concurrency test beside the touched service
   (`*.test.ts`, `freshDatabase`, `Promise.all` over the real handlers), then fix
   the race in production code with a single batch, conditional claim, or trigger.
3. Save the new TLC transcripts outside the repo (`${TLA_OUT_DIR:-${TMPDIR:-/tmp}/tla-transcripts}/`)
   or as CI artifacts and cite the state counts.
