export declare function migrationFiles(): Promise<string[]>;

export declare function pendingNames(
  files: string[],
  applied: string[],
): string[];

export declare function databaseUuid(
  base: string,
  name?: string,
): Promise<string | null>;

export declare function runSql(
  base: string,
  databaseId: string,
  sql: string,
): Promise<{ rows?: unknown[][] }>;

export declare function appliedMigrations(
  base: string,
  databaseId: string,
): Promise<string[]>;

export declare function schemaDrift(
  base: string,
  databaseName?: string,
): Promise<{
  databaseId: string | null;
  applied: number;
  pending: string[];
}>;
