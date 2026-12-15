import type { Env } from "../modules/platform/public.ts";

export type QueryRecord = { sql: string; params: number };

export type QueryLog = {
  queries: QueryRecord[];
  batches: { sqls: string[] }[];
};

export function trackQueries(env: Env): { env: Env; log: QueryLog } {
  const inner = env.DB;
  const log: QueryLog = { queries: [], batches: [] };
  const sqlOf = new WeakMap<object, string>();

  const wrapBound = (bound: object, sql: string) => {
    sqlOf.set(bound, sql);
    return bound;
  };

  const prepare = (sql: string) => {
    const statement = inner.prepare(sql);
    const record: QueryRecord = { sql, params: 0 };
    log.queries.push(record);
    const batchExecute = (
      statement as unknown as {
        __batchExecute?: () => Promise<unknown>;
      }
    ).__batchExecute;
    const unbound = {
      bind(...params: unknown[]) {
        record.params = Math.max(record.params, params.length);
        if (params.length > 100) {
          throw new Error(`too many bind params (${params.length}) for ${sql}`);
        }
        return wrapBound(statement.bind(...params), sql);
      },
      first: statement.first,
      all: statement.all,
      run: statement.run,
      raw: statement.raw,
      ...(batchExecute ? { __batchExecute: batchExecute } : {}),
    };
    return wrapBound(unbound, sql);
  };

  const database = {
    prepare,
    async batch(statements: D1PreparedStatement[]) {
      log.batches.push({
        sqls: statements.map((statement) => sqlOf.get(statement) ?? ""),
      });
      return inner.batch(
        statements as unknown as Parameters<typeof inner.batch>[0],
      );
    },
    exec(sql: string) {
      log.queries.push({ sql, params: 0 });
      return inner.exec(sql);
    },
    dump() {
      return inner.dump();
    },
  } as unknown as D1Database;

  return { env: { ...env, DB: database }, log };
}
