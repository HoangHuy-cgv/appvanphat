import type { Stage } from "./production.ts";

export const PREP_STATUSES = {
  printedFilm: ["pending", "ordered", "ready"],
  plainFilmSlitting: ["pending", "planned", "ready"],
  bottomFilm: ["pending", "reserved", "ready"],
} as const;

export const PREP_TRACKS = [
  "printedFilm",
  "plainFilmSlitting",
  "bottomFilm",
] as const satisfies readonly (keyof typeof PREP_STATUSES)[];

export type PrepTrack = (typeof PREP_TRACKS)[number];
type PrepStatus = (typeof PREP_STATUSES)[PrepTrack][number];

export type PrepEntry = {
  status: PrepStatus;
  note: string | null;
  widthMm: number | null;
  purchaseOrderCode: string | null;
};

export type MaterialPrep = Record<PrepTrack, PrepEntry>;

export function prepReadiness(prep: MaterialPrep) {
  const bodyReady =
    prep.printedFilm.status === "ready" &&
    prep.plainFilmSlitting.status === "ready";
  return {
    bodyReady,
    cuttingReady: bodyReady && prep.bottomFilm.status === "ready",
  };
}

export const PREP_GATE_ERRORS = [
  "pouch_body_not_ready",
  "pouch_lamination_not_done",
  "pouch_bottom_not_ready",
] as const;

export function prepGate(
  prep: MaterialPrep | null | undefined,
  stage: Stage | null,
  stages: readonly { stage: Stage; done: boolean }[],
): (typeof PREP_GATE_ERRORS)[number] | null {
  if (!prep) return null;
  if (stage === "laminate" && !prepReadiness(prep).bodyReady) {
    return "pouch_body_not_ready";
  }
  if (stage === "cut") {
    if (
      stages.some(
        (candidate) => candidate.stage === "laminate" && !candidate.done,
      )
    ) {
      return "pouch_lamination_not_done";
    }
    if (prep.bottomFilm.status !== "ready") return "pouch_bottom_not_ready";
  }
  return null;
}
