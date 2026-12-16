--------------------------- MODULE CashVoucherAllocate ---------------------------
(*
  Posted-voucher allocation: the unallocated-amount cap under concurrency.
  Business rule (docs/business/money.md section 1.1): allocated lines on a
  voucher never sum past its amount. Two operators each allocate 6 from one
  posted receipt; the shared supplier target has its own payable cap TCap.
  The code path is allocateVoucherToOrder (voucher-posted-allocation.ts):
  read unallocated, insert the line, re-read and compensate.
  Guards = TRUE models the shipped code: one atomic guarded INSERT limited
  by the voucher cap, then a target-cap recheck with compensation (delete
  the just-inserted line). Guards = FALSE models the pre-fix code: read the
  unallocated amount, then blindly insert.
  VAmt and TCap are set per TLC run: VAmt = 10 exercises the atomic guard,
  VAmt = 20 with TCap = 10 exercises the recheck-and-compensate path.
*)
EXTENDS Integers, FiniteSets

CONSTANT Guards, VAmt, TCap

Procs == {1, 2}
Amt == 6

VARIABLES line, pc

vars == <<line, pc>>

TypeOK ==
  /\ line \in [Procs -> {0, 6}]
  /\ pc \in [Procs -> {"alloc", "recheck", "done", "refused"}]

Init ==
  /\ line = [p \in Procs |-> 0]
  /\ pc = [p \in Procs |-> "alloc"]

VSum == line[1] + line[2]
TSum == line[1] + line[2]

Alloc(p) ==
  /\ pc[p] = "alloc"
  /\ IF Guards
     THEN IF Amt + VSum <= VAmt
          THEN /\ line' = [line EXCEPT ![p] = 6]
               /\ pc' = [pc EXCEPT ![p] = "recheck"]
          ELSE /\ pc' = [pc EXCEPT ![p] = "refused"]
               /\ UNCHANGED line
     ELSE /\ line' = [line EXCEPT ![p] = 6]
          /\ pc' = [pc EXCEPT ![p] = "recheck"]

Recheck(p) ==
  /\ pc[p] = "recheck"
  /\ line[p] = 6
  /\ IF Guards /\ (VSum > VAmt \/ TSum > TCap)
     THEN /\ line' = [line EXCEPT ![p] = 0]
          /\ pc' = [pc EXCEPT ![p] = "done"]
     ELSE /\ pc' = [pc EXCEPT ![p] = "done"]
          /\ UNCHANGED line

Quiescent == \A p \in Procs : pc[p] \in {"done", "refused"}

Next == (\E p \in Procs : Alloc(p) \/ Recheck(p)) \/ (Quiescent /\ UNCHANGED vars)

Spec == Init /\ [][Next]_vars

VoucherCapOK == VSum <= VAmt
TargetQuietOK == Quiescent => TSum <= TCap

=============================================================================
