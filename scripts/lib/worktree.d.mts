export declare const DEFAULT_DATABASE_NAME: "DB";
export declare function worktreeScope(root: string): string;
export declare function resolveDatabaseName(options?: {
  root?: string;
  worktree?: boolean;
  env?: Record<string, string | undefined>;
}): string;
export declare function describeTarget(options?: {
  root?: string;
  worktree?: boolean;
  baseUrl?: string;
  env?: Record<string, string | undefined>;
}): { baseUrl: string; databaseName: string };
