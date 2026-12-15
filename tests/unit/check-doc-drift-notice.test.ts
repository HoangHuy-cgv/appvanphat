import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  docDriftNotice,
  isDocDrift,
} from "../../scripts/check-doc-drift-notice.mjs";

const script = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../scripts/check-doc-drift-notice.mjs",
);

describe("check-doc-drift-notice", () => {
  it("flags runtime changes that do not touch docs/business/ or docs/BACKLOG.md", () => {
    expect(isDocDrift(["src/modules/sales/model/order.ts", "README.md"])).toBe(
      true,
    );
    expect(docDriftNotice(["api/app.ts"])).toMatch(/^::notice /);
  });

  it("stays quiet when docs are updated or the change is not runtime code", () => {
    expect(
      isDocDrift(["src/modules/sales/model/order.ts", "docs/BACKLOG.md"]),
    ).toBe(false);
    expect(
      isDocDrift([
        "src/modules/sales/model/order.ts",
        "docs/business/sales.md",
      ]),
    ).toBe(false);
    expect(isDocDrift(["docs/tech/ci-gates.md"])).toBe(false);
    expect(
      docDriftNotice(["src/modules/sales/model/order.ts", "docs/BACKLOG.md"]),
    ).toBe("");
  });

  it("always exits 0 and prints the notice annotation", () => {
    const result = spawnSync(process.execPath, [script], {
      input: "src/modules/sales/model/order.ts\n",
      encoding: "utf8",
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("::notice ");
  });
});
