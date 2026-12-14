import path from "node:path";

const args = process.argv.slice(2);
if (args.includes("--help")) {
  console.log(
    "usage: node scripts/d1-backup-drill.mjs --dry-run [--database <id>]",
  );
  process.exit(0);
}
if (!args.includes("--dry-run")) {
  console.error(
    "refusing to run a real export/restore without --dry-run; see docs/tech/backup-restore.md",
  );
  process.exit(2);
}
const dbIdx = args.indexOf("--database");
const db =
  dbIdx >= 0 && args[dbIdx + 1]
    ? args[dbIdx + 1]
    : "<database-id from cloudflare.config.ts>";
console.log(
  JSON.stringify(
    {
      mode: "dry-run",
      database: db,
      steps: [
        `Export: D1 REST /export on database ${db} (id from cloudflare.config.ts) → backup.sql`,
        "Reorder the dump: CREATE TABLE → FK-topologically-sorted INSERT → CREATE INDEX → CREATE TRIGGER",
        "Create an ephemeral drill database: cf d1 create baobivanphat-restore-drill",
        "Restore: D1 REST /import of the reordered SQL into baobivanphat-restore-drill",
        "Verify: PRAGMA foreign_key_check returns 0 rows; row counts per table in the drill database match the export manifest; boot the app against it and open one screen per hub",
        "Delete the drill database (baobivanphat-restore-drill). Record date, exporter, restore result, and row-count comparison — never commit backup.sql",
      ],
      note: "Sếp approves every normalized data file before any production D1 import.",
    },
    null,
    2,
  ),
);
export default path.resolve(import.meta.dirname, "..");
