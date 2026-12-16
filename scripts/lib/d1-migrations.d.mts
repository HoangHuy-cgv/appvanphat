export interface Precondition {
  file: string;
  sql: string;
  requirement: string;
  missingTableIsZero: boolean;
}

export interface Report {
  file: string;
  id: string;
  sql: string;
  kind: "codes" | "count";
  missingTableIsEmpty: boolean;
}

export type PreconditionResult =
  { file: string; count: number } | { file: string; error: string };

export declare const PRECONDITIONS: Precondition[];

export declare const REPORTS: Report[];

export declare function parseDatabaseId(stdout: string, name: string): string;

export declare function parseCount(stdout: string): number;

export declare function parseNames(stdout: string): string[];

export declare function parseCodes(stdout: string): string[];

export declare function parseMigrationNames(stdout: string): string[];

export declare function formatReportLine(
  report: Report,
  value: string[] | number,
): string;

export declare function preconditionFor(file: string): Precondition | undefined;

export declare function reportsFor(file: string): Report[];

export declare function preflight(input: {
  files: string[];
  bookkeepingExists: boolean;
  applied: string[];
  appTableCount: number;
  cliPending: string[] | null;
  preconditionResults: PreconditionResult[];
}): { pending: string[]; failures: string[] };
