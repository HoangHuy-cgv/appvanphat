import { readdir } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "..");
const migrationsDirectory = path.join(root, "drizzle");
const explorerPath = "/cdn-cgi/local/explorer/api/d1/database";

export async function migrationFiles() {
  const files = await readdir(migrationsDirectory);
  return files.filter((file) => file.endsWith(".sql")).sort();
}

export function pendingNames(files, applied) {
  const done = new Set(applied);
  return files.filter((file) => !done.has(file));
}

export async function databaseUuid(base, name = "DB") {
  try {
    const response = await fetch(new URL(explorerPath, base));
    const listing = await response.json();
    const database = (listing.result ?? []).find(
      (entry) => entry.name === name,
    );
    return database?.uuid ?? null;
  } catch {
    return null;
  }
}

export async function runSql(base, databaseId, sql) {
  const response = await fetch(
    new URL(`${explorerPath}/${databaseId}/raw`, base),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sql }),
    },
  );
  const payload = await response.json();
  const result = payload.result?.[0];
  if (!response.ok || !result?.success) {
    const detail =
      payload.errors?.map((error) => error.message).join("; ") ||
      JSON.stringify(payload);
    throw new Error(detail);
  }
  return result.results;
}

export async function appliedMigrations(base, databaseId) {
  try {
    const rows =
      (await runSql(base, databaseId, "select name from d1_migrations")).rows ??
      [];
    return rows.map((row) => row[0]);
  } catch {
    return [];
  }
}

export async function schemaDrift(base, databaseName = "DB") {
  const files = await migrationFiles();
  const databaseId = await databaseUuid(base, databaseName);
  if (databaseId === null) return { databaseId: null, applied: 0, pending: [] };
  const applied = await appliedMigrations(base, databaseId);
  const pending = pendingNames(files, applied);
  return { databaseId, applied: files.length - pending.length, pending };
}
