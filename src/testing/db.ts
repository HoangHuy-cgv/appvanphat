import {
  copyFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import type { Env } from "../modules/platform/public.ts";

const migrationsDirectory = path.resolve(import.meta.dirname, "../../drizzle");

export function applyMigrations(db: DatabaseSync): void {
  const files = readdirSync(migrationsDirectory)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  db.exec("begin");
  for (const name of files) {
    const sql = readFileSync(path.join(migrationsDirectory, name), "utf8");
    for (const statement of sql.split("--> statement-breakpoint")) {
      const trimmed = statement.trim();
      if (trimmed !== "") db.exec(trimmed);
    }
  }
  db.exec("commit");
}

const temporaryDirectories: string[] = [];
const openDatabases: DatabaseSync[] = [];
let template: string | null = null;

function temporaryDirectory(prefix: string): string {
  const directory = mkdtempSync(path.join(os.tmpdir(), prefix));
  temporaryDirectories.push(directory);
  return directory;
}

function migratedTemplate(): string {
  if (template !== null) return template;
  const directory = temporaryDirectory("v3-template-");
  const file = path.join(directory, "template.sqlite");
  const db = new DatabaseSync(file);
  applyMigrations(db);
  db.close();
  template = file;
  return file;
}

export function freshDatabase(prefix: string): { db: DatabaseSync; env: Env } {
  const directory = temporaryDirectory(prefix);
  const file = path.join(directory, "test.sqlite");
  copyFileSync(migratedTemplate(), file);
  const db = new DatabaseSync(file);
  openDatabases.push(db);
  return { db, env: envFor(db) };
}

export function removeTemporaryDatabases(): void {
  for (const db of openDatabases.splice(0)) if (db.isOpen) db.close();
  for (const directory of temporaryDirectories.splice(0))
    rmSync(directory, { recursive: true, force: true });
  template = null;
}

export function envFor(db: DatabaseSync): Env {
  let batchTail: Promise<void> = Promise.resolve();
  return {
    DB: {
      async batch(
        statements: {
          __batchExecute?: () => unknown;
          run(): Promise<unknown>;
        }[],
      ) {
        const previous = batchTail;
        let release!: () => void;
        batchTail = new Promise<void>((resolve) => {
          release = resolve;
        });
        await previous;
        try {
          db.exec("begin");
          try {
            const results: unknown[] = [];
            for (const statement of statements) {
              if (statement.__batchExecute !== undefined) {
                const result = statement.__batchExecute();
                if (result instanceof Promise) {
                  results.push(await result);
                } else {
                  results.push(result);
                }
              } else {
                results.push(await statement.run());
              }
            }
            db.exec("commit");
            return results;
          } catch (error) {
            db.exec("rollback");
            throw error;
          }
        } finally {
          release();
        }
      },
      prepare(sql: string) {
        const statement = db.prepare(sql);
        const columns = statement.columns().map((column) => column.name);
        const isRead = /^\s*(select|with|pragma|explain)\b/i.test(sql);
        const bound = (...values: never[]) => ({
          async first<T>(): Promise<T | null> {
            return (statement.get(...values) as T | undefined) ?? null;
          },
          async run() {
            const info = statement.run(...values);
            return {
              success: true,
              meta: {
                last_row_id: Number(info.lastInsertRowid),
                changes: Number(info.changes),
              },
            };
          },
          async all<T>() {
            return { results: statement.all(...values) as T[] };
          },
          async raw() {
            const rows = statement.all(...values) as Record<string, unknown>[];
            return rows.map((row) => columns.map((name) => row[name]));
          },
          __batchExecute() {
            if (isRead) {
              return {
                success: true,
                results: statement.all(...values) as unknown[],
              };
            }
            const info = statement.run(...values);
            return {
              success: true,
              results: [],
              meta: {
                last_row_id: Number(info.lastInsertRowid),
                changes: Number(info.changes),
              },
            };
          },
        });
        const unbound = bound();
        return {
          bind: (...params: unknown[]) => bound(...(params as never[])),
          first: unbound.first,
          all: unbound.all,
          run: unbound.run,
          __batchExecute: unbound.__batchExecute,
        };
      },
    },
    BETTER_AUTH_URL: "http://localhost",
    BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret",
  } as unknown as Env;
}
