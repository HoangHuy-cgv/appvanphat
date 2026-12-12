import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const workflow = readFileSync(
  path.join(root, ".github/workflows/check.yml"),
  "utf8",
);

describe("browser CI secrets", () => {
  it("keeps repository secrets out of the workflow", () => {
    expect(workflow).not.toContain("secrets.BETTER_AUTH_SECRET");
    expect(workflow).not.toContain("secrets.DEV_SEED_KEY");
  });

  it("generates per-run ephemeral bindings after install", () => {
    expect(workflow).toContain("openssl rand -hex 32");
    const install = workflow.indexOf("pnpm install --frozen-lockfile");
    const generate = workflow.indexOf("openssl rand -hex 32");
    expect(install).toBeGreaterThan(-1);
    expect(generate).toBeGreaterThan(install);
  });

  it("still refuses fork PRs before checkout", () => {
    const refusal = workflow.indexOf("Refuse fork PRs");
    const checkout = workflow.indexOf("actions/checkout@v7");
    expect(refusal).toBeGreaterThan(-1);
    expect(refusal).toBeLessThan(checkout);
    expect(workflow).toContain("github.event.pull_request.head.repo.fork");
  });
});
