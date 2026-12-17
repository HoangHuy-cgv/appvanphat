---------------- MODULE OrderProductionDelivery ----------------
(*
  Order <-> Production (SX) <-> Delivery (PX) lifecycle, faithful to the
  discrete steps of the baobivanphat-v3 code (December 2026).

  Each service operation is broken into the exact batches the code executes:
  reads, then one D1 batch per awaited write group. Separate TLA+ actions
  interleave freely, the way concurrent HTTP requests interleave at each
  await on the single-writer D1 database.

  CONSTANT FIXED selects the design under check:
    FALSE .. current production code (split batches, unconditional claims,
             read-then-write checks, recomputed upserts)
    TRUE  .. hardened design (one atomic batch per operation, claims and
             guards re-evaluated inside the batch, atomic increments,
             no-negative-stock enforcement)

  Scope (one confirmed production-source line, one material, finished goods
  of one product; paid-up assumed):
    pMode \in {"credit", "prepaid"} .. payment mode of the order (Init
      branches both): credit delivers partial output while the work order
      still runs; prepaid holds every delivery until wo = "done".
    ApproveWorkOrder  src/modules/production/service/orders.ts approveWorkOrder
    AddStageOutput    src/modules/production/service/stages.ts addStageOutput
    CompleteStages    stages.ts completeStage (abstracted: all ticks done)
    CloseWorkOrder    orders.ts closeWorkOrder + close.ts closeOrderPlan
    CancelWorkOrder   orders.ts cancelWorkOrder
    CreateDraftPX     sales/service/deliveries.ts createDeliveryDraft validation
    ConfirmDelivery   deliveries.ts confirmDelivery
    CancelOrder       sales/service/cancel.ts cancelConfirmed

  Out of scope (documented assumptions, covered by unit tests, not by TLC):
    A1 payment, settlement (settled_qty stays ordered while a work order
       is open), and Gate-2 math are pure functions (model/order.ts,
       model/delivery.ts) with unit tests; the model assumes paid-up and
       covers the work-order gate through pMode above.
    A2 silk-screen path (returned-good accounting) and stock/purchase source
       paths are not modelled; only the workshop production source is.
    A3 stage-output corrections racing close are excluded: corrections are
       operator-driven and serialized in the UI by the closing drawer.
       A downward correct_step_report below the delivered quantity is
       allowed by flow.md §3.4 (customer shortage after delivery) and
       needs no invariant here.
    A4 accessory cap checks stay check-then-act; they raise refusals, never
       break an invariant below.
*)

EXTENDS Naturals, Integers, TLC

CONSTANT FIXED, Need, Q1, Q2, D1Q, D2Q, Stock0

Procs == {"ap1", "ap2", "r1", "r2", "closer", "wcancel", "d1", "d2", "xcancel"}

VARIABLES
    wo,             \* "draft" | "ready" | "inprog" | "done" | "cancel"
    stageOut,       \* terminal stage running total (work_order_stage)
    ledger,         \* sales_line_ledger.produced_micros
    openWOs,        \* sales_line_ledger.open_work_orders
    stock,          \* raw material balance (stock_ledger_entry)
    finished,       \* finished-goods balance (production_in minus delivery)
    delivered,      \* sum of posted delivery quantities
    issued,         \* total material issued by approvals
    returned,       \* total material returned by close/cancel
    orderState,     \* "sale" | "cancel"
    deliv,          \* delivery rows: proc -> "none" | "draft" | "done"
    frozenDeliv,    \* delivered value frozen at order cancel
    woCancelled,    \* latched once a work-order cancel claims
    stagesDone,     \* all stage completion ticks taken
    cutDone,        \* terminal stage completion tick taken
    pc,             \* per-process program counter
    cache,          \* per-process stale reads: proc -> [out, led, iss]
    liveAtCheck,    \* live-children verdict read by the canceller
    pMode,           \* "credit" | "prepaid" payment mode of the order
    pouch

vars == <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
          issued, returned, orderState, deliv, frozenDeliv, woCancelled,
          stagesDone, cutDone, pc, cache, liveAtCheck, pMode>>

Init ==
    /\ wo = "draft"
    /\ stageOut = 0
    /\ ledger = 0
    /\ openWOs = 1
    /\ stock = Stock0
    /\ finished = 0
    /\ delivered = 0
    /\ issued = 0
    /\ returned = 0
    /\ orderState = "sale"
    /\ pMode \in {"credit", "prepaid"}
    /\ deliv = [p \in {"d1", "d2"} |-> "none"]
    /\ frozenDeliv = 0
    /\ woCancelled = FALSE
    /\ stagesDone = FALSE
    /\ cutDone = FALSE
    /\ pc = [p \in Procs |-> "start"]
    /\ cache = [p \in Procs |-> [out |-> 0, led |-> 0, iss |-> 0]]
    /\ liveAtCheck = FALSE

woLive == wo = "draft" \/ wo = "ready" \/ wo = "inprog"
delivLive(p) == deliv[p] = "draft" \/ deliv[p] = "done"
liveNow == woLive \/ delivLive("d1") \/ delivLive("d2")

(* ---------------- ApproveWorkOrder ---------------- *)
ApproveCheck(p) ==
    /\ pc[p] = "start"
    /\ p \in {"ap1", "ap2"}
    /\ IF FIXED THEN
           /\ wo = "draft"
           /\ stock >= Need
           /\ stock' = stock - Need
           /\ issued' = issued + Need
           /\ wo' = "ready"
           /\ pc' = [pc EXCEPT ![p] = "done"]
           /\ UNCHANGED <<stageOut, ledger, openWOs, finished, delivered,
                          returned, orderState, deliv, frozenDeliv,
                          woCancelled, stagesDone, cutDone, cache, liveAtCheck, pMode>>
       ELSE
           /\ wo = "draft"
           /\ stock >= Need
           /\ cache' = [cache EXCEPT ![p] = [out |-> stageOut,
                                             led |-> ledger,
                                             iss |-> issued]]
           /\ pc' = [pc EXCEPT ![p] = "issued"]
           /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished,
                          delivered, issued, returned, orderState, deliv,
                          frozenDeliv, woCancelled, stagesDone, cutDone, liveAtCheck, pMode>>

ApproveIssue(p) ==
    /\ ~FIXED
    /\ pc[p] = "issued"
    /\ stock' = stock - Need
    /\ issued' = issued + Need
    /\ pc' = [pc EXCEPT ![p] = "claimed"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, finished, delivered,
                   returned, orderState, deliv, frozenDeliv, woCancelled,
                   stagesDone, cutDone, cache, liveAtCheck, pMode>>

ApproveClaim(p) ==
    /\ ~FIXED
    /\ pc[p] = "claimed"
    /\ wo' = "ready"
    /\ pc' = [pc EXCEPT ![p] = "done"]
    /\ UNCHANGED <<stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, deliv, frozenDeliv,
                   woCancelled, stagesDone, cutDone, cache, liveAtCheck, pMode>>

ApproveRefuse(p) ==
    /\ pc[p] = "start"
    /\ p \in {"ap1", "ap2"}
    /\ (wo /= "draft" \/ stock < Need)
    /\ pc' = [pc EXCEPT ![p] = "done"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, deliv, frozenDeliv,
                   woCancelled, stagesDone, cutDone, cache, liveAtCheck, pMode>>

(* ---------------- AddStageOutput (terminal cut stage) ---------------- *)
Qty(p) == IF p = "r1" THEN Q1 ELSE Q2

ReportRead(p) ==
    /\ pc[p] = "start"
    /\ p \in {"r1", "r2"}
    /\ wo \in {"ready", "inprog"}
    /\ ~cutDone
    /\ cache' = [cache EXCEPT ![p] = [out |-> stageOut,
                                      led |-> ledger,
                                      iss |-> issued]]
    /\ pc' = [pc EXCEPT ![p] = IF FIXED THEN "atomic" ELSE "posted"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, deliv, frozenDeliv,
                   woCancelled, stagesDone, cutDone, liveAtCheck, pMode>>

ReportPost(p) ==
    /\ ~FIXED
    /\ pc[p] = "posted"
    /\ finished' = finished + Qty(p)
    /\ pc' = [pc EXCEPT ![p] = "write"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, delivered, issued,
                   returned, orderState, deliv, frozenDeliv, woCancelled,
                   stagesDone, cutDone, cache, liveAtCheck, pMode>>

ReportWrite(p) ==
    /\ ~FIXED
    /\ pc[p] = "write"
    /\ stageOut' = cache[p].out + Qty(p)
    /\ ledger' = cache[p].led + Qty(p)
    /\ wo' = IF wo = "ready" THEN "inprog" ELSE wo
    /\ pc' = [pc EXCEPT ![p] = "done"]
    /\ UNCHANGED <<openWOs, stock, finished, delivered, issued, returned,
                   orderState, deliv, frozenDeliv, woCancelled, stagesDone, cutDone,
                   cache, liveAtCheck, pMode>>

ReportAtomic(p) ==
    /\ FIXED
    /\ pc[p] = "atomic"
    /\ ~cutDone
    /\ finished' = finished + Qty(p)
    /\ stageOut' = stageOut + Qty(p)
    /\ ledger' = ledger + Qty(p)
    /\ wo' = IF wo = "ready" THEN "inprog" ELSE wo
    /\ pc' = [pc EXCEPT ![p] = "done"]
    /\ UNCHANGED <<openWOs, stock, delivered, issued, returned, orderState,
                   deliv, frozenDeliv, woCancelled, stagesDone, cutDone, cache,
                   liveAtCheck, pMode>>

ReportAtomicRefuse(p) ==
    /\ pc[p] = "atomic"
    /\ p \in {"r1", "r2"}
    /\ cutDone
    /\ pc' = [pc EXCEPT ![p] = "done"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, deliv, frozenDeliv,
                   woCancelled, stagesDone, cutDone, cache, liveAtCheck, pMode>>

ReportRefuse(p) ==
    /\ pc[p] = "start"
    /\ p \in {"r1", "r2"}
    /\ (wo \notin {"ready", "inprog"} \/ cutDone)
    /\ pc' = [pc EXCEPT ![p] = "done"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, deliv, frozenDeliv,
                   woCancelled, stagesDone, cutDone, cache, liveAtCheck, pMode>>

(* ---------------- CompleteStages + CloseWorkOrder ---------------- *)
CompleteAll ==
    /\ pc["closer"] = "start"
    /\ stageOut > 0
    /\ stagesDone' = TRUE
    /\ cutDone' = TRUE
    /\ pc' = [pc EXCEPT !["closer"] = "ticks"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, deliv, frozenDeliv,
                   woCancelled, cache, liveAtCheck, pMode>>

CompleteRefuse ==
    /\ pc["closer"] = "start"
    /\ stageOut = 0
    /\ pc' = [pc EXCEPT !["closer"] = "done"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, deliv, frozenDeliv,
                   woCancelled, stagesDone, cutDone, cache, liveAtCheck, pMode>>

CloseCheck ==
    /\ pc["closer"] = "ticks"
    /\ IF FIXED THEN
           /\ stagesDone
           /\ wo \in {"ready", "inprog"}
           /\ returned' = returned + (issued - stageOut)
           /\ stock' = stock + (issued - stageOut)
           /\ wo' = "done"
           /\ openWOs' = openWOs - 1
           /\ pc' = [pc EXCEPT !["closer"] = "done"]
           /\ UNCHANGED <<stageOut, ledger, finished, delivered, issued,
                          orderState, deliv, frozenDeliv, woCancelled,
                          stagesDone, cutDone, cache, liveAtCheck, pMode>>
       ELSE
           /\ stagesDone
           /\ wo \in {"ready", "inprog"}
           /\ cache' = [cache EXCEPT !["closer"] = [out |-> stageOut,
                                                    led |-> ledger,
                                                    iss |-> issued]]
           /\ pc' = [pc EXCEPT !["closer"] = "returning"]
           /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished,
                          delivered, issued, returned, orderState, deliv,
                          frozenDeliv, woCancelled, stagesDone, cutDone, liveAtCheck, pMode>>

CloseReturn ==
    /\ ~FIXED
    /\ pc["closer"] = "returning"
    /\ stock' = stock + (cache["closer"].iss - cache["closer"].out)
    /\ returned' = returned + (cache["closer"].iss - cache["closer"].out)
    /\ pc' = [pc EXCEPT !["closer"] = "closing"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, finished, delivered, issued,
                   orderState, deliv, frozenDeliv, woCancelled, stagesDone, cutDone,
                   cache, liveAtCheck, pMode>>

CloseClaim ==
    /\ ~FIXED
    /\ pc["closer"] = "closing"
    /\ wo' = "done"
    /\ openWOs' = openWOs - 1
    /\ pc' = [pc EXCEPT !["closer"] = "done"]
    /\ UNCHANGED <<stageOut, ledger, stock, finished, delivered, issued,
                   returned, orderState, deliv, frozenDeliv, woCancelled,
                   stagesDone, cutDone, cache, liveAtCheck, pMode>>

CloseRefuse ==
    /\ pc["closer"] = "ticks"
    /\ ~(stagesDone /\ wo \in {"ready", "inprog"})
    /\ pc' = [pc EXCEPT !["closer"] = "done"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, deliv, frozenDeliv,
                   woCancelled, stagesDone, cutDone, cache, liveAtCheck, pMode>>

(* ---------------- CancelWorkOrder (draft, or ready with no output) ---------------- *)
CancelWO ==
    /\ pc["wcancel"] = "start"
    /\ IF FIXED THEN
           /\ wo = "draft" \/ (wo = "ready" /\ stageOut = 0)
           /\ stock' = stock + issued
           /\ returned' = returned + issued
           /\ openWOs' = openWOs - 1
           /\ wo' = "cancel"
           /\ woCancelled' = TRUE
           /\ pc' = [pc EXCEPT !["wcancel"] = "done"]
           /\ UNCHANGED <<stageOut, ledger, finished, delivered, issued,
                          orderState, deliv, frozenDeliv, stagesDone, cutDone, cache,
                          liveAtCheck, pMode>>
       ELSE
           /\ wo = "draft" \/ (wo = "ready" /\ stageOut = 0)
           /\ cache' = [cache EXCEPT !["wcancel"] = [out |-> stageOut,
                                                     led |-> ledger,
                                                     iss |-> issued]]
           /\ pc' = [pc EXCEPT !["wcancel"] = "wreturn"]
           /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished,
                          delivered, issued, returned, orderState, deliv,
                          frozenDeliv, woCancelled, stagesDone, cutDone, liveAtCheck, pMode>>

CancelWOReturn ==
    /\ ~FIXED
    /\ pc["wcancel"] = "wreturn"
    /\ stock' = stock + cache["wcancel"].iss
    /\ returned' = returned + cache["wcancel"].iss
    /\ pc' = [pc EXCEPT !["wcancel"] = "wclaim"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, finished, delivered, issued,
                   orderState, deliv, frozenDeliv, woCancelled, stagesDone, cutDone,
                   cache, liveAtCheck, pMode>>

CancelWOClaim ==
    /\ ~FIXED
    /\ pc["wcancel"] = "wclaim"
    /\ wo' = "cancel"
    /\ openWOs' = openWOs - 1
    /\ woCancelled' = TRUE
    /\ pc' = [pc EXCEPT !["wcancel"] = "done"]
    /\ UNCHANGED <<stageOut, ledger, stock, finished, delivered, issued,
                   returned, orderState, deliv, frozenDeliv, stagesDone, cutDone,
                   cache, liveAtCheck, pMode>>

CancelWORefuse ==
    /\ pc["wcancel"] = "start"
    /\ ~(wo = "draft" \/ (wo = "ready" /\ stageOut = 0))
    /\ pc' = [pc EXCEPT !["wcancel"] = "done"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, deliv, frozenDeliv,
                   woCancelled, stagesDone, cutDone, cache, liveAtCheck, pMode>>

(* ---------------- Delivery draft + confirm ---------------- *)
DQ(p) == IF p = "d1" THEN D1Q ELSE D2Q

DelivValid(p) ==
    /\ orderState = "sale"
    /\ (pMode = "credit" \/ wo = "done")
    /\ ledger - delivered >= DQ(p)
    /\ finished - delivered >= DQ(p)

CreateDraft(p) ==
    /\ pc[p] = "start"
    /\ p \in {"d1", "d2"}
    /\ deliv[p] = "none"
    /\ DelivValid(p)
    /\ deliv' = [deliv EXCEPT ![p] = "draft"]
    /\ pc' = [pc EXCEPT ![p] = IF FIXED THEN "commit" ELSE "recheck"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, frozenDeliv, woCancelled,
                   stagesDone, cutDone, cache, liveAtCheck, pMode>>

CreateDraftRefuse(p) ==
    /\ pc[p] = "start"
    /\ p \in {"d1", "d2"}
    /\ (deliv[p] /= "none" \/ ~DelivValid(p))
    /\ pc' = [pc EXCEPT ![p] = "done"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, deliv, frozenDeliv,
                   woCancelled, stagesDone, cutDone, cache, liveAtCheck, pMode>>

ConfirmRecheck(p) ==
    /\ ~FIXED
    /\ pc[p] = "recheck"
    /\ DelivValid(p)
    /\ pc' = [pc EXCEPT ![p] = "claim"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, deliv, frozenDeliv,
                   woCancelled, stagesDone, cutDone, cache, liveAtCheck, pMode>>

ConfirmRecheckRefuse(p) ==
    /\ ~FIXED
    /\ pc[p] = "recheck"
    /\ ~DelivValid(p)
    /\ pc' = [pc EXCEPT ![p] = "done"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, deliv, frozenDeliv,
                   woCancelled, stagesDone, cutDone, cache, liveAtCheck, pMode>>

ConfirmClaim(p) ==
    /\ ~FIXED
    /\ pc[p] = "claim"
    /\ deliv[p] = "draft"
    /\ deliv' = [deliv EXCEPT ![p] = "done"]
    /\ pc' = [pc EXCEPT ![p] = "post"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, frozenDeliv, woCancelled,
                   stagesDone, cutDone, cache, liveAtCheck, pMode>>

ConfirmPost(p) ==
    /\ ~FIXED
    /\ pc[p] = "post"
    /\ finished' = finished - DQ(p)
    /\ delivered' = delivered + DQ(p)
    /\ pc' = [pc EXCEPT ![p] = "done"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, issued, returned,
                   orderState, deliv, frozenDeliv, woCancelled, stagesDone, cutDone,
                   cache, liveAtCheck, pMode>>

ConfirmCommit(p) ==
    /\ FIXED
    /\ pc[p] = "commit"
    /\ deliv[p] = "draft"
    /\ orderState = "sale"
    /\ (pMode = "credit" \/ wo = "done")
    /\ ledger - delivered >= DQ(p)
    /\ finished - delivered >= DQ(p)
    /\ deliv' = [deliv EXCEPT ![p] = "done"]
    /\ finished' = finished - DQ(p)
    /\ delivered' = delivered + DQ(p)
    /\ pc' = [pc EXCEPT ![p] = "done"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, issued, returned,
                   orderState, frozenDeliv, woCancelled, stagesDone, cutDone, cache,
                   liveAtCheck, pMode>>

ConfirmCommitRefuse(p) ==
    /\ FIXED
    /\ pc[p] = "commit"
    /\ (deliv[p] /= "draft" \/ orderState /= "sale"
        \/ (pMode = "prepaid" /\ wo /= "done")
        \/ ledger - delivered < DQ(p) \/ finished - delivered < DQ(p))
    /\ pc' = [pc EXCEPT ![p] = "done"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, deliv, frozenDeliv,
                   woCancelled, stagesDone, cutDone, cache, liveAtCheck, pMode>>

(* ---------------- CancelOrder ---------------- *)
CancelCheck ==
    /\ pc["xcancel"] = "start"
    /\ orderState = "sale"
    /\ liveAtCheck' = liveNow
    /\ pc' = [pc EXCEPT !["xcancel"] = IF FIXED THEN "xcommit" ELSE "xclaim"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, deliv, frozenDeliv,
                   woCancelled, stagesDone, cutDone, cache, pMode>>

CancelCheckRefuse ==
    /\ pc["xcancel"] = "start"
    /\ orderState /= "sale"
    /\ pc' = [pc EXCEPT !["xcancel"] = "done"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, deliv, frozenDeliv,
                   woCancelled, stagesDone, cutDone, cache, liveAtCheck, pMode>>

CancelClaim ==
    /\ ~FIXED
    /\ pc["xcancel"] = "xclaim"
    /\ ~liveAtCheck
    /\ orderState' = "cancel"
    /\ frozenDeliv' = delivered
    /\ pc' = [pc EXCEPT !["xcancel"] = "done"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, deliv, woCancelled, stagesDone, cutDone, cache,
                   liveAtCheck, pMode>>

CancelClaimBlocked ==
    /\ ~FIXED
    /\ pc["xcancel"] = "xclaim"
    /\ liveAtCheck
    /\ pc' = [pc EXCEPT !["xcancel"] = "done"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, deliv, frozenDeliv,
                   woCancelled, stagesDone, cutDone, cache, liveAtCheck, pMode>>

CancelCommit ==
    /\ FIXED
    /\ pc["xcancel"] = "xcommit"
    /\ orderState = "sale"
    /\ ~liveNow
    /\ orderState' = "cancel"
    /\ frozenDeliv' = delivered
    /\ pc' = [pc EXCEPT !["xcancel"] = "done"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, deliv, woCancelled, stagesDone, cutDone, cache,
                   liveAtCheck, pMode>>

CancelCommitRefuse ==
    /\ FIXED
    /\ pc["xcancel"] = "xcommit"
    /\ (orderState /= "sale" \/ liveNow)
    /\ pc' = [pc EXCEPT !["xcancel"] = "done"]
    /\ UNCHANGED <<wo, stageOut, ledger, openWOs, stock, finished, delivered,
                   issued, returned, orderState, deliv, frozenDeliv,
                   woCancelled, stagesDone, cutDone, cache, liveAtCheck, pMode>>

Next ==
    \/ \E p \in {"ap1", "ap2"} : ApproveCheck(p) \/ ApproveIssue(p)
         \/ ApproveClaim(p) \/ ApproveRefuse(p)
    \/ \E p \in {"r1", "r2"} : ReportRead(p) \/ ReportPost(p)
         \/ ReportWrite(p) \/ ReportAtomic(p) \/ ReportAtomicRefuse(p)
         \/ ReportRefuse(p)
    \/ CompleteAll \/ CompleteRefuse \/ CloseCheck \/ CloseReturn \/ CloseClaim \/ CloseRefuse
    \/ CancelWO \/ CancelWOReturn \/ CancelWOClaim \/ CancelWORefuse
    \/ \E p \in {"d1", "d2"} : CreateDraft(p) \/ CreateDraftRefuse(p)
         \/ ConfirmRecheck(p) \/ ConfirmRecheckRefuse(p)
         \/ ConfirmClaim(p) \/ ConfirmPost(p)
         \/ ConfirmCommit(p) \/ ConfirmCommitRefuse(p)
    \/ CancelCheck \/ CancelCheckRefuse
    \/ CancelClaim \/ CancelClaimBlocked \/ CancelCommit \/ CancelCommitRefuse

Terminated == \A p \in Procs : pc[p] = "done"
Terminating == Terminated /\ UNCHANGED vars

NextAll == (Next \/ Terminating) /\ UNCHANGED pouch

(* ---------------- Invariants: business rules from docs/business/ ---------------- *)
I_StockNonNeg == stock >= 0 /\ finished >= 0
I_NoDoubleIssue == issued <= Need
I_LedgerAgree == ledger = stageOut /\ finished = stageOut - delivered
I_ProdBeforeDeliv == pMode = "prepaid" => (delivered > 0 => wo = "done")
I_DelivLteProd == delivered <= ledger /\ delivered <= stageOut
I_CancelCleanOrder == orderState = "cancel" => (~liveNow /\ delivered = frozenDeliv)
I_CancelCleanWO == woCancelled => wo = "cancel"
I_ReturnsBounded == returned <= issued

Inv == I_StockNonNeg /\ I_NoDoubleIssue /\ I_LedgerAgree
        /\ I_ProdBeforeDeliv /\ I_DelivLteProd
        /\ I_CancelCleanOrder /\ I_CancelCleanWO /\ I_ReturnsBounded

AllVars == <<vars, pouch>>
Spec == (Init /\ pouch = 0) /\ [][NextAll]_AllVars /\ WF_AllVars(NextAll)

(* Phase 2: two lines compete for the same material. Each batch contains
   confirmation/hold, release/issue, or cancellation/edit. *)
Lines == {1, 2}
Tracks == {"printed", "plain", "bottom"}
PouchInit ==
    /\ Init
    /\ pouch = [onHand |-> Stock0,
                 holds |-> [l \in Lines |-> 0],
                 issue |-> [l \in Lines |-> 0],
                 status |-> [l \in Lines |-> "draft"],
                 prep |-> {},
                 laminated |-> FALSE,
                 cut |-> FALSE]

Held == pouch.holds[1] + pouch.holds[2]
Free == pouch.onHand - Held

ConfirmPouch(l) ==
    /\ pouch.status[l] = "draft"
    /\ pouch' = [pouch EXCEPT !.status[l] = "sale",
                              !.holds[l] = IF Need < Free THEN Need ELSE Free]

ReleasePouch(l, disposition) ==
    /\ pouch.status[l] = "sale"
    /\ pouch' = [pouch EXCEPT !.status[l] = disposition, !.holds[l] = 0]

IssuePouch(l) ==
    /\ pouch.status[l] \in {"sale", "released"}
    /\ Free + pouch.holds[l] >= Need
    /\ pouch' = [pouch EXCEPT !.status[l] = "issued", !.holds[l] = 0,
                              !.issue[l] = Need, !.onHand = @ - Need]

ReadyTrack ==
    \E track \in Tracks \ pouch.prep :
        pouch' = [pouch EXCEPT !.prep = @ \cup {track}]

LaminatePouch ==
    /\ pouch.status[1] = "issued"
    /\ ~pouch.laminated
    /\ {"printed", "plain"} \subseteq pouch.prep
    /\ pouch' = [pouch EXCEPT !.laminated = TRUE]

CutPouch ==
    /\ pouch.laminated /\ "bottom" \in pouch.prep /\ ~pouch.cut
    /\ pouch' = [pouch EXCEPT !.cut = TRUE]

PouchStep ==
    /\ UNCHANGED vars
    /\ ((\E l \in Lines : ConfirmPouch(l) \/ ReleasePouch(l, "released") \/ ReleasePouch(l, "cancel") \/ IssuePouch(l))
        \/ ReadyTrack \/ LaminatePouch \/ CutPouch)

PouchIdle == ~ENABLED PouchStep /\ UNCHANGED AllVars
PouchSpec == PouchInit /\ [][PouchStep \/ PouchIdle]_AllVars

I_MaterialReservations ==
    /\ Free >= 0
    /\ Stock0 = pouch.onHand + pouch.issue[1] + pouch.issue[2]
    /\ \A l \in Lines : pouch.holds[l] \in 0..Need
        /\ (pouch.holds[l] > 0 => pouch.status[l] = "sale")

I_PouchReadiness ==
    /\ (pouch.laminated => {"printed", "plain"} \subseteq pouch.prep)
    /\ (pouch.cut => pouch.laminated /\ "bottom" \in pouch.prep)

================================================================================
