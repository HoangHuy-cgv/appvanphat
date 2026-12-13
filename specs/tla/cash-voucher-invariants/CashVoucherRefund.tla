---------------------------- MODULE CashVoucherRefund ----------------------------
(*
  Cash-voucher customer refunds: the double-spend guard under concurrency.
  Business rule (docs/business/money.md section 4): a draft refund already
  counts against the overpaid balance, so the guard cannot be passed twice.
  Credit C = 10, two operators each create and approve a refund of 6.
  The code path is createCashRefund (refunds.ts) then approveVoucher
  (voucher-lifecycle.ts); remainingRefundCredit (refund-credit.ts) guards the
  order target as refundDue minus pending (draft/unapproved) lines, where
  refundDue itself already nets posted refunds via orderPaid, and guards the
  PT target as unallocated minus all non-cancel lines. Either way a refund
  counts exactly once, as soon as its allocation line is visible for the
  pending part and via the paid base for the posted part, so the guard cannot
  be passed twice and a posted tranche frees exactly its own amount.
  Guards = TRUE models the shipped code: pre-check fast-fail, blind insert,
  post-insert recheck with compensation (delete own line and voucher).
  Guards = FALSE models the pre-fix code: pre-check then blind insert.
  Each TLA+ action is one atomic step, exactly like one SQL statement.
*)
EXTENDS Integers, FiniteSets

CONSTANT Guards

Procs == {1, 2}
Amt == 6
Credit == 10

VARIABLES st, hasLine, pc

vars == <<st, hasLine, pc>>

TypeOK ==
  /\ st \in [Procs -> {"absent", "draft", "posted", "refused", "void"}]
  /\ hasLine \in [Procs -> BOOLEAN]
  /\ pc \in [Procs -> {"create", "insert", "recheck", "appr", "write", "done"}]

Init ==
  /\ st = [p \in Procs |-> "absent"]
  /\ hasLine = [p \in Procs |-> FALSE]
  /\ pc = [p \in Procs |-> "create"]

CommittedOthers(p) ==
  Cardinality({q \in Procs \ {p} : hasLine[q] /\ st[q] \in {"draft", "posted"}})

CommittedAll ==
  Cardinality({q \in Procs : hasLine[q] /\ st[q] \in {"draft", "posted"}})

Create(p) ==
  /\ pc[p] = "create"
  /\ st[p] = "absent"
  /\ IF Amt <= Credit - Amt * CommittedOthers(p)
     THEN /\ st' = [st EXCEPT ![p] = "draft"]
          /\ pc' = [pc EXCEPT ![p] = "insert"]
     ELSE /\ st' = [st EXCEPT ![p] = "refused"]
          /\ pc' = [pc EXCEPT ![p] = "done"]
  /\ UNCHANGED hasLine

InsertLine(p) ==
  /\ pc[p] = "insert"
  /\ st[p] = "draft"
  /\ hasLine' = [hasLine EXCEPT ![p] = TRUE]
  /\ pc' = [pc EXCEPT ![p] = "recheck"]
  /\ UNCHANGED st

Recheck(p) ==
  /\ pc[p] = "recheck"
  /\ st[p] = "draft"
  /\ hasLine[p]
  /\ IF Guards /\ Amt * CommittedAll > Credit
     THEN /\ hasLine' = [hasLine EXCEPT ![p] = FALSE]
          /\ st' = [st EXCEPT ![p] = "void"]
          /\ pc' = [pc EXCEPT ![p] = "done"]
     ELSE /\ pc' = [pc EXCEPT ![p] = "appr"]
          /\ UNCHANGED <<st, hasLine>>

ApprRead(p) ==
  /\ pc[p] = "appr"
  /\ st[p] = "draft"
  /\ hasLine[p]
  /\ IF Amt <= Credit - Amt * CommittedOthers(p)
     THEN /\ pc' = [pc EXCEPT ![p] = "write"]
          /\ UNCHANGED <<st, hasLine>>
     ELSE /\ pc' = [pc EXCEPT ![p] = "done"]
          /\ UNCHANGED <<st, hasLine>>

ApprWrite(p) ==
  /\ pc[p] = "write"
  /\ st[p] = "draft"
  /\ st' = [st EXCEPT ![p] = "posted"]
  /\ pc' = [pc EXCEPT ![p] = "done"]
  /\ UNCHANGED hasLine

Quiescent == \A p \in Procs : pc[p] = "done"

Next ==
  (\E p \in Procs :
    Create(p) \/ InsertLine(p) \/ Recheck(p) \/ ApprRead(p) \/ ApprWrite(p))
  \/ (Quiescent /\ UNCHANGED vars)

Spec == Init /\ [][Next]_vars

PostedSum == Amt * Cardinality({p \in Procs : st[p] = "posted"})
LiveSum == Amt * Cardinality({p \in Procs : hasLine[p] /\ st[p] \in {"draft", "posted"}})

PostedNeverOver == PostedSum <= Credit
QuietNeverOver == Quiescent => LiveSum <= Credit

=============================================================================
