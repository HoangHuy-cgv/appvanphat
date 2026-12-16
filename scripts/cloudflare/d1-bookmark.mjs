import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { parseDatabaseId } from "../lib/d1-migrations.mjs";

const require = createRequire(import.meta.url);
const cfBin =
  process.env.D1_CF_BIN ??
  path.join(path.dirname(require.resolve("cf/package.json")), "bin", "cf");
const DATABASE_NAME = "baobivanphat-v3";

function cf(...args) {
  const result = spawnSync(process.execPath, [cfBin, ...args], {
    encoding: "utf8",
  });
  if (result.error)
    throw new Error(`cf ${args[0]} failed: ${result.error.message}`);
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || "").trim();
    throw new Error(
      `cf ${args.slice(0, 2).join(" ")} exited ${result.status}${detail ? `: ${detail}` : ""}`,
    );
  }
  return result.stdout;
}

const databaseId = parseDatabaseId(
  cf("d1", "list", "--name", DATABASE_NAME),
  DATABASE_NAME,
);
let bookmark = cf("d1", "time-travel", "get-bookmark", databaseId).trim();
try {
  const parsed = JSON.parse(bookmark);
  bookmark = parsed?.result?.bookmark ?? parsed?.bookmark ?? bookmark;
} catch {}
if (!bookmark) throw new Error("cf d1 time-travel returned an empty bookmark");

fs.mkdirSync(".audit", { recursive: true });
fs.writeFileSync(".audit/d1-bookmark.txt", `${bookmark}\n`, { mode: 0o600 });
console.log(`d1 bookmark ${bookmark} database ${databaseId}`);
