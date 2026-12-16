import { describe, expect, it } from "vitest";

import {
  DEFAULT_DATABASE_NAME,
  describeTarget,
  resolveDatabaseName,
  worktreeScope,
} from "../../scripts/lib/worktree.mjs";

describe("worktree database isolation", () => {
  it("keeps the default database name exactly as today", () => {
    expect(resolveDatabaseName({ env: {} })).toBe("DB");
    expect(resolveDatabaseName({ env: {}, root: "/tmp/other-checkout" })).toBe(
      "DB",
    );
    expect(DEFAULT_DATABASE_NAME).toBe("DB");
  });

  it("resolves two different worktree configs to two different database names", () => {
    const env = { DB_WORKTREE: "1" };
    const first = resolveDatabaseName({ env, root: "/tmp/worktree-alpha" });
    const second = resolveDatabaseName({ env, root: "/tmp/worktree-beta" });
    expect(first).not.toBe("DB");
    expect(second).not.toBe("DB");
    expect(first).not.toBe(second);
    expect(worktreeScope("/tmp/worktree-alpha")).toBe(
      worktreeScope("/tmp/worktree-alpha"),
    );
  });

  it("lets DB_NAME override everything", () => {
    expect(
      resolveDatabaseName({
        env: { DB_NAME: "CUSTOM", DB_WORKTREE: "1" },
        root: "/tmp/x",
      }),
    ).toBe("CUSTOM");
  });

  it("describes the default target unchanged", () => {
    expect(
      describeTarget({ env: {}, baseUrl: "http://localhost:5173" }),
    ).toEqual({
      baseUrl: "http://localhost:5173",
      databaseName: "DB",
    });
  });
});
