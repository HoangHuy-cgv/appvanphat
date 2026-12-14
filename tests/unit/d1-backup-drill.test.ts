import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const script = ["scripts/d1-backup-drill.mjs"];

describe("d1-backup-drill dry-run contract", () => {
  it("prints valid JSON matching the verified 6-step procedure in docs/tech/backup-restore.md", () => {
    const out = execFileSync(
      "node",
      [...script, "--dry-run", "--database", "db-test-123"],
      {
        cwd: root,
        encoding: "utf8",
      },
    );
    const payload = JSON.parse(out) as {
      mode: string;
      database: string;
      steps: string[];
    };
    expect(payload.mode).toBe("dry-run");
    expect(payload.database).toBe("db-test-123");
    expect(payload.steps).toHaveLength(6);
    const joined = payload.steps.join("\n");
    expect(joined).toContain("REST /export");
    expect(joined).toContain("FK-topologically-sorted INSERT");
    expect(joined).toContain("CREATE TABLE");
    expect(joined).toContain("CREATE INDEX");
    expect(joined).toContain("CREATE TRIGGER");
    expect(joined).toContain("cf d1 create baobivanphat-restore-drill");
    expect(joined).toContain("REST /import");
    expect(joined).toContain("PRAGMA foreign_key_check");
    expect(joined).toContain("row counts");
    expect(joined).toMatch(/delete.*drill database/i);
  });

  it("no longer prints raw cf export/execute commands", () => {
    const out = execFileSync("node", [...script, "--dry-run"], {
      cwd: root,
      encoding: "utf8",
    });
    expect(out).not.toContain("cf d1 export");
    expect(out).not.toContain("cf d1 execute --file backup.sql");
  });

  it("refuses a real run without --dry-run with exit code 2", () => {
    const result = spawnSync("node", [...script], {
      cwd: root,
      encoding: "utf8",
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/refus/i);
  });

  it("--help exits 0 with usage text", () => {
    const out = execFileSync("node", [...script, "--help"], {
      cwd: root,
      encoding: "utf8",
    });
    expect(out).toContain("usage:");
    expect(out).toContain("--dry-run");
  });
});
