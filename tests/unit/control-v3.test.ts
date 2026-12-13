import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const script = path.join(root, "scripts/control-v3.mjs");

function run(args: string[]): {
  status: number;
  stdout: string;
  stderr: string;
} {
  const child = spawnSync(process.execPath, [script, ...args], {
    encoding: "utf8",
    timeout: 60000,
  });
  return {
    status: child.status ?? 1,
    stdout: String(child.stdout ?? ""),
    stderr: String(child.stderr ?? ""),
  };
}

function dryRun(args: string[]): {
  status: number;
  json: {
    dryRun: unknown;
    route: unknown;
    url: unknown;
    viewport: unknown;
    before: unknown;
    actions: unknown;
    expect: { screen: unknown };
  };
} {
  const dir = mkdtempSync(path.join(os.tmpdir(), "control-v3-"));
  const { status, stdout } = run([...args, "--out", dir, "--dry-run"]);
  expect(status).toBe(0);
  const json = JSON.parse(stdout);
  expect(json.dryRun).toBe(true);
  expect(readdirSync(dir)).toEqual([]);
  return { status, json };
}

describe("control-v3 lean CLI (doctor + snapshot only)", () => {
  it("prints help naming doctor and snapshot, not the dropped commands", () => {
    const { status, stdout } = run(["--help"]);
    expect(status).toBe(0);
    expect(stdout).toContain("doctor");
    expect(stdout).toContain("snapshot");
    for (const dropped of ["measure", "labels", "maintain", "console"]) {
      expect(stdout).not.toContain(`  ${dropped}`);
    }
  });

  it("plans snapshot with actions, viewport, and expectations", () => {
    const { json } = dryRun([
      "snapshot",
      "/sales",
      "--click",
      "sales-create-open",
      "--before",
      "--viewport",
      "390x844",
      "--expect-screen",
      "Đơn hàng",
    ]);
    expect(json.route).toBe("/sales");
    expect(json.url).toContain("/sales");
    expect(json.viewport).toBe("390x844");
    expect(json.before).toBe(true);
    expect(json.actions).toEqual([
      { type: "click", testid: "sales-create-open" },
    ]);
    expect(json.expect.screen).toBe("Đơn hàng");
  });

  it("accepts --isolated with --dry-run without booting a server", () => {
    const { json } = dryRun(["snapshot", "/sales", "--isolated"]);
    expect(json.route).toBe("/sales");
  });

  it("rejects the dropped subcommands with a help hint", () => {
    for (const dropped of [
      "open",
      "console",
      "network-log",
      "maintain",
      "labels",
      "measure",
      "session",
    ]) {
      const { status, stderr } = run([dropped, "/sales"]);
      expect(status).toBe(2);
      expect(stderr).toContain(`unknown command "${dropped}"`);
    }
  });

  it("rejects bad flags, bad pairs, and bad viewport", () => {
    expect(run(["snapshot", "/sales", "--bogus"]).status).toBe(1);
    expect(run(["snapshot", "/sales", "--click-role", "button"]).status).toBe(
      1,
    );
    expect(run(["snapshot", "/sales", "--before"]).status).toBe(1);
    expect(run(["snapshot"]).status).toBe(1);
    expect(run(["snapshot", "/sales", "--viewport", "tiny"]).status).toBe(1);
    expect(run(["doctor", "--bogus"]).status).toBe(1);
  });

  it("validates doctor takes no positionals", () => {
    expect(run(["doctor", "--help"]).status).toBe(0);
    const rejected = run(["doctor", "extra"]);
    expect(rejected.status).toBe(1);
    expect(rejected.stderr).toContain("doctor takes no arguments");
  });
});
