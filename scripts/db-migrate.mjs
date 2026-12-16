import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  appliedMigrations,
  databaseUuid,
  migrationFiles,
  runSql,
} from "./lib/schema.mjs";
import { resolveDatabaseName } from "./lib/worktree.mjs";
import { formatReportLine, reportsFor } from "./lib/d1-migrations.mjs";
import { planMaterialSpecBackfill } from "./lib/parse-material-spec.mjs";

const root = path.resolve(import.meta.dirname, "..");
const base = process.env.DB_BASE_URL ?? "http://localhost:5173";
const databaseName = resolveDatabaseName();

console.log(`db:migrate target ${base} database ${databaseName}`);

const databaseId = await databaseUuid(base, databaseName);
if (!databaseId) {
  console.error(
    `db:migrate found no local database named ${databaseName} at ${base}`,
  );
  console.error("start the dev server first: pnpm dev");
  process.exit(1);
}

await runSql(
  base,
  databaseId,
  "create table if not exists d1_migrations (id integer primary key autoincrement, name text unique, applied_at timestamp default current_timestamp not null)",
);
const applied = new Set(await appliedMigrations(base, databaseId));

const files = await migrationFiles();

async function rowsOf(sql) {
  const results = await runSql(base, databaseId, sql);
  if (Array.isArray(results)) return results;
  if (Array.isArray(results?.rows)) {
    return results.rows.map((row) => {
      if (row && typeof row === "object" && !Array.isArray(row)) return row;
      return row;
    });
  }
  return [];
}

for (const file of files) {
  if (applied.has(file)) continue;
  for (const report of reportsFor(file)) {
    try {
      const rows = await rowsOf(report.sql);
      if (report.kind === "codes") {
        const codes = rows
          .map((row) => row.code)
          .filter((code) => typeof code === "string");
        console.log(formatReportLine(report, codes));
      } else {
        const count = Number(rows[0]?.n ?? rows[0]?.[0] ?? 0);
        console.log(formatReportLine(report, count));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (report.missingTableIsEmpty && /no such table/i.test(message)) {
        console.log(formatReportLine(report, report.kind === "codes" ? [] : 0));
      } else {
        console.log(`report ${report.id}: ${message}`);
      }
    }
  }
}

let appliedCount = 0;
for (const file of files) {
  if (applied.has(file)) continue;
  const content = await readFile(path.join(root, "drizzle", file), "utf8");
  const statements = content
    .split("--> statement-breakpoint")
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
  for (const statement of statements) {
    try {
      await runSql(base, databaseId, statement);
    } catch (error) {
      console.error(`db:migrate failed in ${file}: ${error.message}`);
      process.exit(1);
    }
  }
  await runSql(
    base,
    databaseId,
    `insert into d1_migrations (name) values ('${file.replaceAll("'", "''")}')`,
  );
  appliedCount += 1;
  console.log(`applied ${file} (${statements.length} statements)`);
}

try {
  const materialRows = await rowsOf(
    "select id, material_group, material_spec, width_mm, thickness_mic from material",
  );
  const plan = planMaterialSpecBackfill(materialRows);
  for (const sql of plan.updates) {
    await runSql(base, databaseId, sql);
  }
  console.log(plan.summary);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (!/no such table/i.test(message)) throw error;
}

console.log(
  `db:migrate on ${databaseId}: ${appliedCount} applied, ${files.length - appliedCount} already applied`,
);
