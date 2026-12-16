export const MASTER_PREFIXES = ["SP", "DT", "NV", "NVL"] as const;
export const DOCUMENT_PREFIXES = [
  "BG",
  "DH",
  "PO",
  "PN",
  "PX",
  "SX",
  "IN",
  "PT",
  "PC",
  "TR",
  "KK",
  "BM",
  "SL",
  "TC",
] as const;

export type MasterPrefix = (typeof MASTER_PREFIXES)[number];
type DocumentPrefix = (typeof DOCUMENT_PREFIXES)[number];

export type CodeRequest =
  | { kind: "master"; prefix: MasterPrefix }
  | { kind: "document"; prefix: DocumentPrefix };

type ResolvedSeries =
  | {
      kind: "master";
      prefix: MasterPrefix;
      key: string;
      yearMonth: null;
      limit: number;
    }
  | {
      kind: "document";
      prefix: DocumentPrefix;
      key: string;
      yearMonth: string;
      limit: number;
    };

type CodeErrorCode =
  | "invalid_request"
  | "unknown_prefix"
  | "series_exhausted"
  | "invalid_number"
  | "allocation_failed";

export class CodeError extends Error {
  readonly code: CodeErrorCode;

  constructor(code: CodeErrorCode, message: string) {
    super(message);
    this.name = "CodeError";
    this.code = code;
  }
}

export const CODE_TIME_ZONE = "Asia/Ho_Chi_Minh";
export const MASTER_LIMIT = 99_999;
export const DOCUMENT_LIMIT = 999;

const YEAR_MONTH = new Intl.DateTimeFormat("en-GB", {
  timeZone: CODE_TIME_ZONE,
  year: "2-digit",
  month: "2-digit",
});

export function yearMonthAt(at: Date): string {
  if (Number.isNaN(at.getTime())) {
    throw new CodeError(
      "invalid_request",
      "the month boundary needs a real instant",
    );
  }
  const parts = YEAR_MONTH.formatToParts(at);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  if (!year || !month) {
    throw new CodeError(
      "invalid_request",
      `no year and month in ${at.toISOString()}`,
    );
  }
  return `${year}${month}`;
}

export function resolveSeries(request: CodeRequest, at: Date): ResolvedSeries {
  if (request === null || typeof request !== "object") {
    throw new CodeError("invalid_request", "a code request is an object");
  }
  if (request.kind === "master") {
    if (!MASTER_PREFIXES.includes(request.prefix)) {
      throw new CodeError(
        "unknown_prefix",
        `${String(request.prefix)} is not a master prefix`,
      );
    }
    return {
      kind: "master",
      prefix: request.prefix,
      key: request.prefix,
      yearMonth: null,
      limit: MASTER_LIMIT,
    };
  }
  if (request.kind === "document") {
    if (!DOCUMENT_PREFIXES.includes(request.prefix)) {
      throw new CodeError(
        "unknown_prefix",
        `${String(request.prefix)} is not a document prefix`,
      );
    }
    const yearMonth = yearMonthAt(at);
    return {
      kind: "document",
      prefix: request.prefix,
      key: `${request.prefix}-${yearMonth}`,
      yearMonth,
      limit: DOCUMENT_LIMIT,
    };
  }
  throw new CodeError(
    "invalid_request",
    "a code request is master or document",
  );
}

export function formatCode(series: ResolvedSeries, value: number): string {
  assertCodeValue(series.key, series.limit, value);
  if (series.kind === "master") {
    return `${series.prefix}-${String(value).padStart(5, "0")}`;
  }
  return `${series.prefix}-${series.yearMonth}-${String(value).padStart(3, "0")}`;
}

export function assertCodeValue(
  series: string,
  limit: number,
  value: number,
): number {
  if (!Number.isInteger(value) || value < 1 || value > limit) {
    throw new CodeError(
      "invalid_number",
      `${series} takes 1 to ${limit}, not ${String(value)}`,
    );
  }
  return value;
}
