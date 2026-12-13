--------------------------- MODULE CashVoucherLifecycle ---------------------------
(*
  Voucher approve / cancel / month-close under concurrency.
  Business rules (docs/business/money.md sections 2 and 6): exactly one of
  approve or cancel wins on a voucher; a blowing month closes only with no
  draft or unapproved voucher dated in it, and the closed numbers count
  every voucher posted in the month.
  P is one unapproved PC raced by two approvers and one canceller (the
  money-path cancelVoucher). DraftD is a blowing draft in month M raced by
  its approver; Creator inserts a fresh draft in M; Closer closes M.
  Guards = TRUE models the shipped code: approve and cancel are one atomic
  compare-and-swap UPDATE (expected state, plus the month-open predicate
  for blowing vouchers), and the close is one atomic INSERT..SELECT that
  re-reads open drafts and recomputes revenue and cost at insert time.
  Guards = FALSE models the pre-fix code: read, check, then blind write.
*)
EXTENDS Integers

CONSTANT Guards

VARIABLES pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcC, pcP, pcK, pcS

vars == <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted,
          pcA1, pcA2, pcC, pcP, pcK, pcS>>

TypeOK ==
  /\ pState \in {"unapproved", "posted", "cancel"}
  /\ apprWins \in BOOLEAN /\ cancWins \in BOOLEAN
  /\ closeRow \in {"absent", "present"}
  /\ draftD \in {"draft", "posted"}
  /\ newDraft \in {"absent", "draft"}
  /\ counted \in BOOLEAN
  /\ pcA1 \in {"r", "w", "done"} /\ pcA2 \in {"r", "w", "done"}
  /\ pcC \in {"r", "w", "done"}
  /\ pcP \in {"r", "w", "done"}
  /\ pcK \in {"r", "i", "done"}
  /\ pcS \in {"check", "sum", "ins", "done"}

Init ==
  /\ pState = "unapproved"
  /\ apprWins = FALSE /\ cancWins = FALSE
  /\ closeRow = "absent"
  /\ draftD = "draft"
  /\ newDraft = "absent"
  /\ counted = FALSE
  /\ pcA1 = "r" /\ pcA2 = "r" /\ pcC = "r"
  /\ pcP = "r" /\ pcK = "r" /\ pcS = "check"

A1Read == pcA1 = "r" /\ pcA1' = "w" /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA2, pcC, pcP, pcK, pcS>>
A1Write ==
  /\ pcA1 = "w"
  /\ IF Guards
     THEN IF pState = "unapproved"
          THEN /\ pState' = "posted" /\ apprWins' = TRUE /\ pcA1' = "done"
          ELSE /\ pcA1' = "done" /\ UNCHANGED <<pState, apprWins>>
     ELSE /\ pState' = "posted" /\ apprWins' = TRUE /\ pcA1' = "done"
  /\ UNCHANGED <<cancWins, closeRow, draftD, newDraft, counted, pcA2, pcC, pcP, pcK, pcS>>

A2Read == pcA2 = "r" /\ pcA2' = "w" /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcC, pcP, pcK, pcS>>
A2Write ==
  /\ pcA2 = "w"
  /\ IF Guards
     THEN IF pState = "unapproved"
          THEN /\ pState' = "posted" /\ apprWins' = TRUE /\ pcA2' = "done"
          ELSE /\ pcA2' = "done" /\ UNCHANGED <<pState, apprWins>>
     ELSE /\ pState' = "posted" /\ apprWins' = TRUE /\ pcA2' = "done"
  /\ UNCHANGED <<cancWins, closeRow, draftD, newDraft, counted, pcA1, pcC, pcP, pcK, pcS>>

CRead == pcC = "r" /\ pcC' = "w" /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcP, pcK, pcS>>
CWrite ==
  /\ pcC = "w"
  /\ IF Guards
     THEN IF pState = "unapproved"
          THEN /\ pState' = "cancel" /\ cancWins' = TRUE /\ pcC' = "done"
          ELSE /\ pcC' = "done" /\ UNCHANGED <<pState, cancWins>>
     ELSE /\ pState' = "cancel" /\ cancWins' = TRUE /\ pcC' = "done"
  /\ UNCHANGED <<apprWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcP, pcK, pcS>>

PosterRead == pcP = "r" /\ pcP' = "w" /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcC, pcK, pcS>>
PosterWrite ==
  /\ pcP = "w"
  /\ draftD = "draft"
  /\ IF Guards
     THEN IF closeRow = "absent"
          THEN /\ draftD' = "posted" /\ pcP' = "done"
          ELSE /\ pcP' = "done" /\ UNCHANGED draftD
     ELSE /\ draftD' = "posted" /\ pcP' = "done"
  /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, newDraft, counted, pcA1, pcA2, pcC, pcK, pcS>>

CreatorRead == pcK = "r" /\ pcK' = "i" /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcC, pcP, pcS>>
CreatorIns ==
  /\ pcK = "i"
  /\ IF Guards
     THEN IF closeRow = "absent"
          THEN /\ newDraft' = "draft" /\ pcK' = "done"
          ELSE /\ pcK' = "done" /\ UNCHANGED newDraft
     ELSE /\ newDraft' = "draft" /\ pcK' = "done"
  /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, counted, pcA1, pcA2, pcC, pcP, pcS>>

CloserCheck == pcS = "check" /\ pcS' = "sum" /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcC, pcP, pcK>>
CloserSum == pcS = "sum" /\ counted' = (draftD = "posted") /\ pcS' = "ins" /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, pcA1, pcA2, pcC, pcP, pcK>>
CloserIns ==
  /\ pcS = "ins"
  /\ IF Guards
     THEN IF closeRow = "absent" /\ draftD /= "draft" /\ newDraft /= "draft"
          THEN /\ closeRow' = "present"
               /\ counted' = (draftD = "posted")
               /\ pcS' = "done"
          ELSE /\ pcS' = "done" /\ UNCHANGED <<closeRow, counted>>
     ELSE /\ closeRow' = "present"
          /\ pcS' = "done"
          /\ UNCHANGED counted
  /\ UNCHANGED <<pState, apprWins, cancWins, draftD, newDraft, pcA1, pcA2, pcC, pcP, pcK>>

Quiescent ==
  pcA1 = "done" /\ pcA2 = "done" /\ pcC = "done" /\
  pcP = "done" /\ pcK = "done" /\ pcS = "done"

Next ==
  A1Read \/ A1Write \/ A2Read \/ A2Write \/ CRead \/ CWrite \/
  PosterRead \/ PosterWrite \/ CreatorRead \/ CreatorIns \/
  CloserCheck \/ CloserSum \/ CloserIns
  \/ (Quiescent /\ UNCHANGED vars)

Spec == Init /\ [][Next]_vars

NoDoubleWin == ~(apprWins /\ cancWins)
CloseClean == Quiescent => (closeRow = "present" => draftD /= "draft" /\ newDraft /= "draft")
CountedRight == Quiescent => (closeRow = "present" /\ draftD = "posted" => counted)

=============================================================================
