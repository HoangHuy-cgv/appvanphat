import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const scenario = JSON.parse(
  readFileSync(process.env.D1_FAKE_SCENARIO ?? "", "utf8"),
);
const statePath = process.env.D1_FAKE_STATE ?? "";
const logPath = process.env.D1_FAKE_LOG;

if (logPath) appendFileSync(logPath, `${JSON.stringify(args)}\n`);

function rows(results) {
  process.stdout.write(JSON.stringify([{ success: true, results, meta: {} }]));
}

function fail(message) {
  process.stderr.write(`┌ Error\n│ ${message}\n└\n`);
  process.exit(1);
}

function applied() {
  try {
    readFileSync(statePath, "utf8");
    return true;
  } catch {
    return false;
  }
}

const command = args.slice(0, 2).join(" ");
const sql = args.includes("--sql") ? args[args.indexOf("--sql") + 1] : "";

if (command === "d1 list") {
  process.stdout.write(JSON.stringify(scenario.databases));
} else if (command === "d1 query") {
  if (sql.includes("name='d1_migrations'")) {
    rows([{ n: scenario.bookkeeping ? 1 : 0 }]);
  } else if (sql.includes("name not like 'sqlite_%'")) {
    rows([{ n: scenario.appTables }]);
  } else if (sql === "select name from d1_migrations order by id") {
    rows(scenario.applied.map((name) => ({ name })));
  } else {
    const match = (scenario.queries ?? []).find((entry) =>
      sql.includes(entry.contains),
    );
    if (match) {
      if (match.error) fail(match.error);
      else if (Array.isArray(match.codes))
        rows(match.codes.map((code) => ({ code })));
      else if (Array.isArray(match.rows)) rows(match.rows);
      else rows([{ n: match.count }]);
    } else if (sql.includes("location = 'at_customer'")) {
      rows([]);
    } else if (sql.includes("supplier_kind = 'silk'")) {
      rows([{ n: 0 }]);
    } else if (
      sql.includes("from material") &&
      sql.trimStart().toLowerCase().startsWith("select")
    ) {
      rows([]);
    } else if (sql.trimStart().toLowerCase().startsWith("update material")) {
      rows([]);
    } else {
      fail(`unexpected query: ${sql}`);
    }
  }
} else if (command === "d1 migrations" && args[2] === "list") {
  const names = applied() ? scenario.after : scenario.pending;
  process.stdout.write(JSON.stringify(names.map((Name) => ({ Name }))));
} else if (command === "d1 migrations" && args[2] === "apply") {
  if (scenario.applyExit !== 0) fail("apply failed");
  else writeFileSync(statePath, "applied");
} else {
  fail(`unexpected command: ${args.join(" ")}`);
}
