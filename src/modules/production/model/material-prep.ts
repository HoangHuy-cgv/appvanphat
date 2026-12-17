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
