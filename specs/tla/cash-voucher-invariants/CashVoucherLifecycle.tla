--------------------------- MODULE CashVoucherLifecycle ---------------------------
(*
  Voucher approve / cancel / month-close under concurrency, plus the
  draft-voucher edit path (PATCH /api/money/vouchers/:id, money.md 2.2).
  Business rules (docs/business/money.md sections 2 and 6): exactly one of
  approve or cancel wins on a voucher; only a draft voucher is editable in
  place (unapproved, posted, and cancelled vouchers are immutable); an edit
  commits only when the voucher is still a draft at the caller's version
  (optimistic CAS on updatedAt) and the blowing month is still open
  whenever the edit touches the blowing unit (current or target); a blowing
  month closes only with no draft or unapproved voucher dated in it, and
  the closed numbers count every voucher posted in the month.
  P is one unapproved PC raced by two approvers and one canceller (the
  money-path cancelVoucher). DraftD is a blowing draft in month M raced by
  its approver; Creator inserts a fresh draft in M; Closer closes M.
  E is a second month-M voucher carrying the edit race: two Editors read
  its version and each commits one header+line edit; EP posts E and EC
  cancels E while the Editors race them and the Closer.
  Guards = TRUE models the shipped code: approve and cancel are one atomic
  compare-and-swap UPDATE (expected state, plus the month-open predicate
  for blowing vouchers), the draft edit is one atomic D1 batch whose
  header UPDATE requires state = 'draft' at the read updated_at and whose
  later statements additionally require the header to have moved inside
  the same batch, and the close is one atomic INSERT..SELECT that
  re-reads open drafts and recomputes revenue and cost at insert time.
  Guards = FALSE models the pre-fix code: read, check, then blind write.
*)
EXTENDS Integers

CONSTANT Guards

VARIABLES pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcC, pcP, pcK, pcS,
          eState, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEP, pcEC

vars == <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted,
          pcA1, pcA2, pcC, pcP, pcK, pcS,
          eState, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit,
          pcE1, pcE2, pcEP, pcEC>>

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
  /\ eState \in {"draft", "posted", "cancel"}
  /\ eVer \in 0..2
  /\ eUnit \in {"van_phat", "blowing_machine"}
  /\ er1 \in 0..2 /\ er2 \in 0..2
  /\ eW1 \in BOOLEAN /\ eW2 \in BOOLEAN
  /\ eNonDraftEdit \in BOOLEAN /\ eClosedEdit \in BOOLEAN
  /\ pcE1 \in {"r", "w", "done"} /\ pcE2 \in {"r", "w", "done"}
  /\ pcEP \in {"r", "w", "done"}
  /\ pcEC \in {"r", "w", "done"}

Init ==
  /\ pState = "unapproved"
  /\ apprWins = FALSE /\ cancWins = FALSE
  /\ closeRow = "absent"
  /\ draftD = "draft"
  /\ newDraft = "absent"
  /\ counted = FALSE
  /\ pcA1 = "r" /\ pcA2 = "r" /\ pcC = "r"
  /\ pcP = "r" /\ pcK = "r" /\ pcS = "check"
  /\ eState = "draft"
  /\ eVer = 0
  /\ eUnit = "van_phat"
  /\ er1 = 0 /\ er2 = 0
  /\ eW1 = FALSE /\ eW2 = FALSE
  /\ eNonDraftEdit = FALSE /\ eClosedEdit = FALSE
  /\ pcE1 = "r" /\ pcE2 = "r" /\ pcEP = "r" /\ pcEC = "r"

A1Read == pcA1 = "r" /\ pcA1' = "w" /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA2, pcC, pcP, pcK, pcS, eState, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEP, pcEC>>
A1Write ==
  /\ pcA1 = "w"
  /\ IF Guards
     THEN IF pState = "unapproved"
          THEN /\ pState' = "posted" /\ apprWins' = TRUE /\ pcA1' = "done"
          ELSE /\ pcA1' = "done" /\ UNCHANGED <<pState, apprWins>>
     ELSE /\ pState' = "posted" /\ apprWins' = TRUE /\ pcA1' = "done"
  /\ UNCHANGED <<cancWins, closeRow, draftD, newDraft, counted, pcA2, pcC, pcP, pcK, pcS, eState, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEP, pcEC>>

A2Read == pcA2 = "r" /\ pcA2' = "w" /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcC, pcP, pcK, pcS, eState, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEP, pcEC>>
A2Write ==
  /\ pcA2 = "w"
  /\ IF Guards
     THEN IF pState = "unapproved"
          THEN /\ pState' = "posted" /\ apprWins' = TRUE /\ pcA2' = "done"
          ELSE /\ pcA2' = "done" /\ UNCHANGED <<pState, apprWins>>
     ELSE /\ pState' = "posted" /\ apprWins' = TRUE /\ pcA2' = "done"
  /\ UNCHANGED <<cancWins, closeRow, draftD, newDraft, counted, pcA1, pcC, pcP, pcK, pcS, eState, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEP, pcEC>>

CRead == pcC = "r" /\ pcC' = "w" /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcP, pcK, pcS, eState, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEP, pcEC>>
CWrite ==
  /\ pcC = "w"
  /\ IF Guards
     THEN IF pState = "unapproved"
          THEN /\ pState' = "cancel" /\ cancWins' = TRUE /\ pcC' = "done"
          ELSE /\ pcC' = "done" /\ UNCHANGED <<pState, cancWins>>
     ELSE /\ pState' = "cancel" /\ cancWins' = TRUE /\ pcC' = "done"
  /\ UNCHANGED <<apprWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcP, pcK, pcS, eState, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEP, pcEC>>

PosterRead == pcP = "r" /\ pcP' = "w" /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcC, pcK, pcS, eState, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEP, pcEC>>
PosterWrite ==
  /\ pcP = "w"
  /\ draftD = "draft"
  /\ IF Guards
     THEN IF closeRow = "absent"
          THEN /\ draftD' = "posted" /\ pcP' = "done"
          ELSE /\ pcP' = "done" /\ UNCHANGED draftD
     ELSE /\ draftD' = "posted" /\ pcP' = "done"
  /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, newDraft, counted, pcA1, pcA2, pcC, pcK, pcS, eState, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEP, pcEC>>

CreatorRead == pcK = "r" /\ pcK' = "i" /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcC, pcP, pcS, eState, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEP, pcEC>>
CreatorIns ==
  /\ pcK = "i"
  /\ IF Guards
     THEN IF closeRow = "absent"
          THEN /\ newDraft' = "draft" /\ pcK' = "done"
          ELSE /\ pcK' = "done" /\ UNCHANGED newDraft
     ELSE /\ newDraft' = "draft" /\ pcK' = "done"
  /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, counted, pcA1, pcA2, pcC, pcP, pcS, eState, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEP, pcEC>>

CloserCheck == pcS = "check" /\ pcS' = "sum" /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcC, pcP, pcK, eState, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEP, pcEC>>
CloserSum == pcS = "sum" /\ counted' = (draftD = "posted") /\ pcS' = "ins" /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, pcA1, pcA2, pcC, pcP, pcK, eState, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEP, pcEC>>
CloserIns ==
  /\ pcS = "ins"
  /\ IF Guards
     THEN IF closeRow = "absent" /\ draftD /= "draft" /\ newDraft /= "draft" /\ ~(eState = "draft" /\ eUnit = "blowing_machine")
          THEN /\ closeRow' = "present"
               /\ counted' = (draftD = "posted")
               /\ pcS' = "done"
          ELSE /\ pcS' = "done" /\ UNCHANGED <<closeRow, counted>>
     ELSE /\ closeRow' = "present"
          /\ pcS' = "done"
          /\ UNCHANGED counted
  /\ UNCHANGED <<pState, apprWins, cancWins, draftD, newDraft, pcA1, pcA2, pcC, pcP, pcK, eState, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEP, pcEC>>

E1Read == pcE1 = "r" /\ pcE1' = "w" /\ er1' = eVer /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcC, pcP, pcK, pcS, eState, eVer, eUnit, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE2, pcEP, pcEC>>
E1Write ==
  /\ pcE1 = "w"
  /\ \E tUnit \in {"van_phat", "blowing_machine"} :
       LET ok == ~Guards \/ (eState = "draft" /\ eVer = er1 /\ ((eUnit = "van_phat" /\ tUnit = "van_phat") \/ closeRow = "absent")) IN
       /\ IF ok
          THEN /\ eVer' = eVer + 1
               /\ eUnit' = tUnit
               /\ eW1' = TRUE
               /\ eNonDraftEdit' = (eNonDraftEdit \/ eState /= "draft")
               /\ eClosedEdit' = (eClosedEdit \/ (closeRow = "present" /\ (eUnit = "blowing_machine" \/ tUnit = "blowing_machine")))
          ELSE /\ UNCHANGED <<eVer, eUnit, eW1, eNonDraftEdit, eClosedEdit>>
       /\ pcE1' = "done"
       /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcC, pcP, pcK, pcS, eState, er1, er2, eW2, pcE2, pcEP, pcEC>>

E2Read == pcE2 = "r" /\ pcE2' = "w" /\ er2' = eVer /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcC, pcP, pcK, pcS, eState, eVer, eUnit, er1, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcEP, pcEC>>
E2Write ==
  /\ pcE2 = "w"
  /\ \E tUnit \in {"van_phat", "blowing_machine"} :
       LET ok == ~Guards \/ (eState = "draft" /\ eVer = er2 /\ ((eUnit = "van_phat" /\ tUnit = "van_phat") \/ closeRow = "absent")) IN
       /\ IF ok
          THEN /\ eVer' = eVer + 1
               /\ eUnit' = tUnit
               /\ eW2' = TRUE
               /\ eNonDraftEdit' = (eNonDraftEdit \/ eState /= "draft")
               /\ eClosedEdit' = (eClosedEdit \/ (closeRow = "present" /\ (eUnit = "blowing_machine" \/ tUnit = "blowing_machine")))
          ELSE /\ UNCHANGED <<eVer, eUnit, eW2, eNonDraftEdit, eClosedEdit>>
       /\ pcE2' = "done"
       /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcC, pcP, pcK, pcS, eState, er1, er2, eW1, pcE1, pcEP, pcEC>>

EPRead == pcEP = "r" /\ pcEP' = "w" /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcC, pcP, pcK, pcS, eState, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEC>>
EPWrite ==
  /\ pcEP = "w"
  /\ IF Guards
     THEN IF eState = "draft" /\ (eUnit = "van_phat" \/ closeRow = "absent")
          THEN /\ eState' = "posted" /\ pcEP' = "done"
          ELSE /\ pcEP' = "done" /\ UNCHANGED eState
     ELSE /\ eState' = "posted" /\ pcEP' = "done"
  /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcC, pcP, pcK, pcS, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEC>>

ECRead == pcEC = "r" /\ pcEC' = "w" /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcC, pcP, pcK, pcS, eState, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEP>>
ECWrite ==
  /\ pcEC = "w"
  /\ IF Guards
     THEN IF eState = "draft" /\ (eUnit = "van_phat" \/ closeRow = "absent")
          THEN /\ eState' = "cancel" /\ pcEC' = "done"
          ELSE /\ pcEC' = "done" /\ UNCHANGED eState
     ELSE /\ eState' = "cancel" /\ pcEC' = "done"
  /\ UNCHANGED <<pState, apprWins, cancWins, closeRow, draftD, newDraft, counted, pcA1, pcA2, pcC, pcP, pcK, pcS, eVer, eUnit, er1, er2, eW1, eW2, eNonDraftEdit, eClosedEdit, pcE1, pcE2, pcEP>>

Quiescent ==
  pcA1 = "done" /\ pcA2 = "done" /\ pcC = "done" /\
  pcP = "done" /\ pcK = "done" /\ pcS = "done" /\
  pcE1 = "done" /\ pcE2 = "done" /\ pcEP = "done" /\ pcEC = "done"

Next ==
  A1Read \/ A1Write \/ A2Read \/ A2Write \/ CRead \/ CWrite \/
  PosterRead \/ PosterWrite \/ CreatorRead \/ CreatorIns \/
  E1Read \/ E1Write \/ E2Read \/ E2Write \/ EPRead \/ EPWrite \/ ECRead \/ ECWrite \/
  CloserCheck \/ CloserSum \/ CloserIns
  \/ (Quiescent /\ UNCHANGED vars)

Spec == Init /\ [][Next]_vars

NoDoubleWin == ~(apprWins /\ cancWins)
CloseClean == Quiescent => (closeRow = "present" => draftD /= "draft" /\ newDraft /= "draft" /\ ~(eState = "draft" /\ eUnit = "blowing_machine"))
CountedRight == Quiescent => (closeRow = "present" /\ draftD = "posted" => counted)
EditNoClobber == Quiescent => ((er1 = er2) => ~(eW1 /\ eW2))
EditDraftOnly == ~eNonDraftEdit
EditMonthLock == ~eClosedEdit

=============================================================================
