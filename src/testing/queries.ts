import type { Env } from "../modules/platform/public.ts";

export type QueryRecord = { sql: string; params: number; rowsRead: number };

export type QueryLog = {
  queries: QueryRecord[];
  batches: { sqls: string[] }[];
  executedQueries: QueryRecord[];
  roundTrips: number;
};

export function trackQueries(env: Env): { env: Env; log: QueryLog } {
  const inner = env.DB;
  const log: QueryLog = {
    queries: [],
    batches: [],
    executedQueries: [],
    roundTrips: 0,
  };
  const records = new WeakMap<object, QueryRecord>();

  const countRows = (value: unknown): number => {
    if (Array.isArray(value)) return value.length;
    if (value === null || value === undefined) return 0;
    if (typeof value !== "object") return 0;
    const results = (value as { results?: unknown }).results;
    if (Array.isArray(results)) return results.length;
    return 1;
  };
  const wrapStatement = (
    target: D1PreparedStatement,
    sql: string,
    record: QueryRecord,
  ) => {
    const batchExecute = (
      target as unknown as { __batchExecute?: () => unknown }
    ).__batchExecute;
    const execute =
      <A extends unknown[], R>(method: (...args: A) => R) =>
      (...args: A): R => {
        log.roundTrips += 1;
        log.executedQueries.push(record);
        const result = method.apply(target, args);
        if (
          result !== null &&
          typeof result === "object" &&
          typeof (result as unknown as PromiseLike<unknown>).then === "function"
        ) {
          return (result as unknown as PromiseLike<unknown>).then(
            (value) => {
              record.rowsRead += countRows(value);
              return value;
            },
            (error: unknown) => {
              throw error;
            },
          ) as R;
        }
        record.rowsRead += countRows(result);
        return result;
      };
    const unbound = {
      bind(...params: unknown[]) {
        record.params = Math.max(record.params, params.length);
        if (params.length > 100) {
          throw new Error(`too many bind params (${params.length}) for ${sql}`);
        }
        return wrapStatement(target.bind(...params), sql, record);
      },
      first: execute(target.first),
      all: execute(target.all),
      run: execute(target.run),
      raw: execute(target.raw),
      ...(batchExecute
        ? { __batchExecute: () => batchExecute.call(target) }
        : {}),
    };
    records.set(unbound, record);
    return unbound;
  };

  const prepare = (sql: string) => {
    const statement = inner.prepare(sql);
    const record: QueryRecord = { sql, params: 0, rowsRead: 0 };
    log.queries.push(record);
    return wrapStatement(statement, sql, record);
  };

  const database = {
    prepare,
    async batch(statements: D1PreparedStatement[]) {
      log.batches.push({
        sqls: statements.map((statement) => records.get(statement)?.sql ?? ""),
      });
      log.roundTrips += 1;
      for (const statement of statements) {
        const record = records.get(statement);
        if (record !== undefined) log.executedQueries.push(record);
      }
      const results = await inner.batch(
        statements as unknown as Parameters<typeof inner.batch>[0],
      );
      for (let index = 0; index < statements.length; index += 1) {
        const record = records.get(statements[index] as object);
        if (record !== undefined) record.rowsRead += countRows(results[index]);
      }
      return results;
    },
    exec(sql: string) {
      const record: QueryRecord = { sql, params: 0, rowsRead: 0 };
      log.queries.push(record);
      log.executedQueries.push(record);
      log.roundTrips += 1;
      return inner.exec(sql);
    },
    dump() {
      return inner.dump();
    },
  } as unknown as D1Database;

  return { env: { ...env, DB: database }, log };
}
