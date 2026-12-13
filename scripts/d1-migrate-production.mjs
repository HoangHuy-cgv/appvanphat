import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

import {
  formatReportLine,
  parseCodes,
  parseCount,
  parseDatabaseId,
  parseMigrationNames,
  parseNames,
  preflight,
  preconditionFor,
  reportsFor,
} from "./lib/d1-migrations.mjs";
import { planMaterialSpecBackfill } from "./lib/parse-material-spec.mjs";
import { migrationFiles, pendingNames } from "./lib/schema.mjs";

const require = createRequire(import.meta.url);
const cfBin =
  process.env.D1_CF_BIN ??
  path.join(path.dirname(require.resolve("cf/package.json")), "bin", "cf");
const DATABASE_NAME = "baobivanphat-v3";

function reasonOf(output) {
  const lines = (output ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !/^[┌└─]/.test(line));
  return (lines[0] ?? "").replace(/^│\s*/, "");
}

function cf(...args) {
  const result = spawnSync(process.execPath, [cfBin, ...args], {
    encoding: "utf8",
  });
  if (result.error)
    throw new Error(`cf ${args[0]} failed: ${result.error.message}`);
  if (result.status !== 0) {
    const detail = reasonOf(result.stderr) || reasonOf(result.stdout);
    throw new Error(
      `cf ${args.slice(0, 2).join(" ")} exited ${result.status}${detail ? `: ${detail}` : ""}`,
    );
  }
  return result.stdout;
}

function query(databaseId, sql) {
  return cf("d1", "query", databaseId, "--sql", sql);
}

function queryResultRows(stdout) {
  const payload = JSON.parse(stdout);
  const list = Array.isArray(payload) ? payload : payload?.result;
  const result = list?.[0];
  if (!result || result.success !== true || !Array.isArray(result.results)) {
    throw new Error("cf d1 query returned a failed result");
  }
  return result.results;
}

function applyPending(databaseId) {
  const result = spawnSync(
    process.execPath,
    [cfBin, "d1", "migrations", "apply", databaseId, "--dir", "drizzle"],
    { stdio: "inherit" },
  );
  if (result.error)
    throw new Error(`cf d1 migrations apply failed: ${result.error.message}`);
  if (result.status !== 0) throw new Error("cf d1 migrations apply failed");
}

function printReports(databaseId, pending) {
  for (const file of pending) {
    for (const report of reportsFor(file)) {
      try {
        const stdout = query(databaseId, report.sql);
        const value =
          report.kind === "codes" ? parseCodes(stdout) : parseCount(stdout);
        console.log(formatReportLine(report, value));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (report.missingTableIsEmpty && /no such table/i.test(message)) {
          console.log(
            formatReportLine(report, report.kind === "codes" ? [] : 0),
          );
        } else {
          console.log(`report ${report.id}: ${message}`);
        }
      }
    }
  }
}

function backfillMaterialSpec(databaseId) {
  const rows = queryResultRows(
    query(
      databaseId,
      "select id, material_group, material_spec, width_mm, thickness_mic from material",
    ),
  );
  const plan = planMaterialSpecBackfill(rows);
  for (const sql of plan.updates) {
    query(databaseId, sql);
  }
  console.log(plan.summary);
}

async function main() {
  const files = await migrationFiles();
  const databaseId = parseDatabaseId(
    cf("d1", "list", "--name", DATABASE_NAME),
    DATABASE_NAME,
  );
  console.log(`database: ${DATABASE_NAME} ${databaseId}`);

  const exists =
    parseCount(
      query(
        databaseId,
        "select count(*) as n from sqlite_master where type='table' and name='d1_migrations'",
      ),
    ) === 1;
  const applied = exists
    ? parseNames(
        query(databaseId, "select name from d1_migrations order by id"),
      )
    : [];
  const appTableCount = parseCount(
    query(
      databaseId,
      "select count(*) as n from sqlite_master where type='table' and name not like 'sqlite_%' and name <> 'd1_migrations'",
    ),
  );

  console.log(`d1_migrations: ${exists ? "present" : "absent"}`);
  console.log(
    `applied: ${exists && applied.length > 0 ? applied.join(" ") : "none"}`,
  );

  const pending = pendingNames(files, applied);
  const preconditionResults = [];
  for (const file of pending) {
    const precondition = preconditionFor(file);
    if (!precondition) continue;
    try {
      preconditionResults.push({
        file,
        count: parseCount(query(databaseId, precondition.sql)),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (precondition.missingTableIsZero && /no such table/i.test(message)) {
        preconditionResults.push({ file, count: 0 });
      } else {
        preconditionResults.push({ file, error: message });
      }
    }
  }

  const cliPending = exists
    ? parseMigrationNames(
        cf("d1", "migrations", "list", databaseId, "--dir", "drizzle"),
      )
    : null;

  console.log(`pending: ${pending.length > 0 ? pending.join(" ") : "none"}`);
  printReports(databaseId, pending);
  for (const result of preconditionResults) {
    console.log(
      `precondition ${result.file}: ${"error" in result ? result.error : result.count} (must be 0)`,
    );
  }

  const { failures } = preflight({
    files,
    bookkeepingExists: exists,
    applied,
    appTableCount,
    cliPending,
    preconditionResults,
  });
  if (failures.length > 0) {
    for (const failure of failures) console.log(`migrate: FAILED ${failure}`);
    process.exitCode = 1;
    return;
  }

  if (pending.length > 0) {
    console.log(`apply: ${pending.length} pending`);
    applyPending(databaseId);
  }

  const after = parseMigrationNames(
    cf("d1", "migrations", "list", databaseId, "--dir", "drizzle"),
  );
  console.log(
    `pending after apply: ${after.length > 0 ? after.join(" ") : "none"}`,
  );
  if (after.length > 0)
    throw new Error(`migrations remain after apply: ${after.join(" ")}`);

  backfillMaterialSpec(databaseId);
}

main().catch((error) => {
  console.log(
    `migrate: FAILED ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
});
