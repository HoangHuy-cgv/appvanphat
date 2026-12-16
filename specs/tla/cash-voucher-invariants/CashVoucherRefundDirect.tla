---------------------------- MODULE CashVoucherRefundDirect ----------------------------
(*
  Cash-voucher Director direct refunds: the immediate-post path under concurrency.
  Business rule (docs/business/money.md sections 2.1 and 4): a posted refund
  already shrinks refundDue through orderPaid, so only draft/unapproved lines
  are subtracted on top; counting a posted line again deducts it twice and
  blocks legitimate later tranches. The createCashRefund post-insert recheck
  must therefore compare the amount against the credit computed as if the
  voucher itself were absent (the ERPNext Payment Entry convention: validate
  the amount against the outstanding before submit, never penalize an entry
  for its own posting), while still voiding whichever racer over-commits
  the credit. Credit C = 10, two directors each directly post a refund of Amt.
  The code path is createCashRefund (refunds.ts) with
  initialVoucherState = posted: pre-check fast-fail, blind insert as posted,
  post-insert recheck with compensation (delete own line and voucher).
  Guards = TRUE models the shipped code: the recheck voids exactly when the
  unfloored overpayment no longer covers every live line, own included.
  Guards = FALSE models the pre-fix code: the recheck compares the amount
  against the floored exclude-own credit, which still carries the own posted
  amount and caps a direct refund at half the credit.
  Each TLA+ action is one atomic step, exactly like one SQL statement.
*)
EXTENDS Integers, FiniteSets

CONSTANT Guards, Amt, Credit

Procs == {1, 2}

VARIABLES st, hasLine, pc

vars == <<st, hasLine, pc>>

TypeOK ==
  /\ st \in [Procs -> {"absent", "posted", "refused", "void"}]
  /\ hasLine \in [Procs -> BOOLEAN]
  /\ pc \in [Procs -> {"create", "insert", "recheck", "done"}]

Init ==
  /\ st = [p \in Procs |-> "absent"]
  /\ hasLine = [p \in Procs |-> FALSE]
  /\ pc = [p \in Procs |-> "create"]

CommittedOthers(p) ==
  Cardinality({q \in Procs \ {p} : hasLine[q] /\ st[q] = "posted"})

CommittedAll ==
  Cardinality({p \in Procs : hasLine[p] /\ st[p] = "posted"})

NonNeg(x) == IF x >= 0 THEN x ELSE 0

Create(p) ==
  /\ pc[p] = "create"
  /\ st[p] = "absent"
  /\ IF Amt <= Credit - Amt * CommittedOthers(p)
     THEN /\ pc' = [pc EXCEPT ![p] = "insert"]
          /\ UNCHANGED <<st, hasLine>>
     ELSE /\ st' = [st EXCEPT ![p] = "refused"]
          /\ pc' = [pc EXCEPT ![p] = "done"]
          /\ UNCHANGED hasLine

InsertLine(p) ==
  /\ pc[p] = "insert"
  /\ st[p] = "absent"
  /\ hasLine' = [hasLine EXCEPT ![p] = TRUE]
  /\ st' = [st EXCEPT ![p] = "posted"]
  /\ pc' = [pc EXCEPT ![p] = "recheck"]

Recheck(p) ==
  /\ pc[p] = "recheck"
  /\ st[p] = "posted"
  /\ hasLine[p]
  /\ IF Guards
     THEN /\ IF Credit - Amt * CommittedAll < 0
               THEN /\ hasLine' = [hasLine EXCEPT ![p] = FALSE]
                    /\ st' = [st EXCEPT ![p] = "void"]
                    /\ pc' = [pc EXCEPT ![p] = "done"]
               ELSE /\ pc' = [pc EXCEPT ![p] = "done"]
                    /\ UNCHANGED <<st, hasLine>>
     ELSE /\ IF Amt > NonNeg(Credit - Amt * CommittedAll)
               THEN /\ hasLine' = [hasLine EXCEPT ![p] = FALSE]
                    /\ st' = [st EXCEPT ![p] = "void"]
                    /\ pc' = [pc EXCEPT ![p] = "done"]
               ELSE /\ pc' = [pc EXCEPT ![p] = "done"]
                    /\ UNCHANGED <<st, hasLine>>

Quiescent == \A p \in Procs : pc[p] = "done"

Next ==
  (\E p \in Procs :
    Create(p) \/ InsertLine(p) \/ Recheck(p))
  \/ (Quiescent /\ UNCHANGED vars)

Spec == Init /\ [][Next]_vars

LiveSum == Amt * Cardinality({p \in Procs : hasLine[p] /\ st[p] = "posted"})

QuietNeverOver == Quiescent => LiveSum <= Credit

QuietKeepsCovered == Quiescent => LiveSum >= Amt

=============================================================================
