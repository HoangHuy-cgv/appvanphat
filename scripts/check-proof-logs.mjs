import { readdirSync, statSync } from "node:fs";
import path from "node:path";

// Proof-log gate: real command output is saved outside the repo (local
// artifacts or CI runs), never as committed `.log` files under `docs/proof/`.
// Binary, image, and dump artifacts are banned too: screenshots, PDFs,
// archives, and office/JSON dumps do not belong in git history. Only `.md`
// summaries and `.txt` fixtures pass.
// A summary is not a log, and a log is not proof. Any blocked extension
// anywhere under `docs/proof/` fails this gate.
// Run: node scripts/check-proof-logs.mjs [repo-root].

const root = path.resolve(
  process.argv[2] ?? path.join(import.meta.dirname, ".."),
);
const proofDir = path.join(root, "docs", "proof");

// Case-insensitive extension blocklist; `.md` and `.txt` stay allowed so
// existing `output.txt` fixtures and markdown summaries pass.
const BLOCKED_EXTS = new Set([
  ".log",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".avif",
  ".bmp",
  ".ico",
  ".pdf",
  ".mp4",
  ".mov",
  ".webm",
  ".zip",
  ".tar",
  ".gz",
  ".bin",
  ".wasm",
  ".xlsx",
  ".docx",
  ".json",
]);

function walk(dir, acc = []) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return acc;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

function blockedExt(file) {
  const dot = file.lastIndexOf(".");
  if (dot === -1) return null;
  const ext = file.slice(dot).toLowerCase();
  return BLOCKED_EXTS.has(ext) ? ext : null;
}

const blocked = walk(proofDir).filter((file) => blockedExt(file) !== null);

if (blocked.length > 0) {
  console.error(
    `proof-logs: ${blocked.length} committed binary/log file(s) under docs/proof/`,
  );
  for (const file of blocked.sort())
    console.error(`  ${path.relative(root, file)}`);
  console.error(
    "proof-logs: save real command output outside the repo; docs/proof/ keeps summaries (.md) and small text fixtures (.txt), not logs/images/PDF/binary",
  );
  process.exit(1);
}

console.log("proof-logs: no .log/image/binary files under docs/proof/");
