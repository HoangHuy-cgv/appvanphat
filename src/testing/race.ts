import type { DatabaseSync } from "node:sqlite";

import type { Env } from "../modules/platform/public.ts";

import { freshDatabase } from "./db.ts";

type RaceGate = {
  tail: Promise<void>;
};

/**
 * A fresh database with two environments sharing one connection.
 *
 * Production D1 executes concurrent write batches serially while separate
 * requests interleave between statements. The default test shim instead
 * fails overlapping batches with a nested-transaction error, which hides
 * every check-then-act race. The mutex below serializes whole batches only,
 * so racing handlers interleave exactly at the await points where separate
 * D1 round trips would interleave in production.
 */
export function freshRacePair(prefix: string): {
  db: DatabaseSync;
  envA: Env;
  envB: Env;
} {
  const { db, env } = freshDatabase(prefix);
  return { db, envA: withSerialBatches(env), envB: withSerialBatches(env) };
}

/**
 * Wraps an environment so concurrent `batch` calls run one at a time.
 * Single statements keep running immediately, preserving interleave points.
 */
export function withSerialBatches(env: Env): Env {
  const gate: RaceGate = (env as unknown as { __raceGate?: RaceGate })
    .__raceGate ?? { tail: Promise.resolve() };
  (env as unknown as { __raceGate?: RaceGate }).__raceGate = gate;
  const inner = env.DB;
  return {
    ...env,
    DB: {
      ...inner,
      batch: ((statements: Parameters<typeof inner.batch>[0]) => {
        const run = gate.tail.then(() => inner.batch(statements));
        gate.tail = run.then(
          () => undefined,
          () => undefined,
        );
        return run;
      }) as typeof inner.batch,
    },
  } as Env;
}
