import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { checkEvidence } from "../../scripts/check-pr-evidence.mjs";

function body(overrides: Record<string, string> = {}): string {
  const lines = {
    "Điều kiện đúng đã chốt": "Người dùng thấy màn hình đúng sau khi bấm nút",
    Loại: "feature",
    "Bằng chứng": "exit 0; control-v3 snapshot .audit/evidence/sales.png",
    ...overrides,
  };
  return [
    "## Bằng chứng",
    "",
    ...Object.entries(lines).map(([label, value]) => `- ${label}: ${value}`),
    "",
    "## Tương tác",
    "",
    "- [x] PR này không đổi tương tác.",
  ].join("\n");
}

describe("check-pr-evidence", () => {
  it("accepts a feature with a real artifact target", () => {
    expect(checkEvidence(body(), { fileChecker: () => "ok" })).toEqual([]);
  });

  it("rejects a self-report with no target", () => {
    const failures = checkEvidence(
      body({ "Bằng chứng": "đã chạy pnpm check và mọi thứ đều ổn" }),
    );
    expect(failures.join("\n")).toContain("target thật");
  });

  it("requires a failing-then-passing repro for a bug fix", () => {
    const failures = checkEvidence(body({ Loại: "bug-fix" }));
    expect(failures.join("\n")).toContain("Repro trước");
    expect(failures.join("\n")).toContain("Sau");
  });

  it("accepts a bug fix with the repro pair", () => {
    const text = body({
      Loại: "bug-fix",
      "Repro trước": "pnpm test:e2e sales.spec.ts -g @S1 → fail",
      Sau: "pnpm test:e2e sales.spec.ts -g @S1 → pass, exit 0",
    });
    expect(checkEvidence(text, { fileChecker: () => "ok" })).toEqual([]);
  });

  it("requires a before/after number for perf", () => {
    const failures = checkEvidence(body({ Loại: "perf" }));
    expect(failures.join("\n")).toContain("Số đo");
  });

  it("requires a pin for refactor", () => {
    const failures = checkEvidence(body({ Loại: "refactor" }));
    expect(failures.join("\n")).toContain("Pin");
  });

  it("keeps the interaction review gate", () => {
    const text = body().replace(
      "- [x] PR này không đổi tương tác.",
      "- [ ] PR này đổi màn hình hoặc hành vi người dùng → đã có ảnh trước/sau, và thêm nhãn `ui-reviewed` sau khi Huy xem.",
    );
    const failures = checkEvidence(text, { ui: true });
    expect(failures.join("\n")).toContain("Trước/Sau");
  });

  it("rejects a foreign-repo CI run URL", () => {
    const failures = checkEvidence(
      body({
        "Bằng chứng":
          "https://github.com/other/repo/actions/runs/123 head abcdef1",
      }),
    );
    expect(failures.join("\n")).toContain("ngoài repo");
  });

  it("rejects a foreign host URL even next to a valid artifact path", () => {
    const failures = checkEvidence(
      body({
        "Bằng chứng":
          "control-v3 snapshot .audit/evidence/sales.png, xem thêm https://example.com/report",
      }),
    );
    expect(failures.join("\n")).toContain("ngoài repo");
  });

  it("rejects a same-repo CI run URL without a SHA", () => {
    const failures = checkEvidence(
      body({
        "Bằng chứng":
          "pnpm check exit 0, https://github.com/HoangHuy-cgv/baobivanphat-v3/actions/runs/46807319852",
      }),
    );
    expect(failures.join("\n")).toContain("thiếu head SHA");
  });

  it("rejects a CI run URL whose SHA mismatches PR_HEAD_SHA", () => {
    const text = body({
      "Bằng chứng":
        "vitest run, https://github.com/HoangHuy-cgv/baobivanphat-v3/actions/runs/46807319852 head deadbee",
    });
    const failures = checkEvidence(text, { headSha: "abcdef1234567890" });
    expect(failures.join("\n")).toContain("không khớp PR_HEAD_SHA");
  });

  it("rejects a red CI run when the inspector is active", () => {
    const text = body({
      "Bằng chứng":
        "vitest run, https://github.com/HoangHuy-cgv/baobivanphat-v3/actions/runs/46807319852 head abcdef1",
    });
    const failures = checkEvidence(text, {
      headSha: "abcdef1",
      runInspector: () => ({ conclusion: "failure", headSha: "abcdef1" }),
    });
    expect(failures.join("\n")).toContain("chưa success");
  });

  it("rejects a CI run the inspector cannot open", () => {
    const text = body({
      "Bằng chứng":
        "vitest run, https://github.com/HoangHuy-cgv/baobivanphat-v3/actions/runs/1 head abcdef1",
    });
    const failures = checkEvidence(text, {
      headSha: "abcdef1",
      runInspector: () => {
        throw new Error("not found");
      },
    });
    expect(failures.join("\n")).toContain("không mở được");
  });

  it("accepts a green same-repo CI run matching PR_HEAD_SHA", () => {
    const text = body({
      "Bằng chứng":
        "vitest run, https://github.com/HoangHuy-cgv/baobivanphat-v3/actions/runs/46807319852 head abcdef1",
    });
    expect(
      checkEvidence(text, {
        headSha: "abcdef1",
        runInspector: () => ({ conclusion: "success", headSha: "abcdef1" }),
      }),
    ).toEqual([]);
  });

  it("falls back to format-only check without an inspector", () => {
    const saved = process.env.GH_TOKEN;
    delete process.env.GH_TOKEN;
    try {
      const text = body({
        "Bằng chứng":
          "vitest run, https://github.com/HoangHuy-cgv/baobivanphat-v3/actions/runs/46807319852 head abcdef1",
      });
      expect(checkEvidence(text, { headSha: "abcdef1" })).toEqual([]);
    } finally {
      if (saved !== undefined) process.env.GH_TOKEN = saved;
    }
  });

  it("accepts artifact paths under each allowed root", () => {
    for (const target of [
      ".audit/evidence/sales.png",
      "/srv/dev/artifacts/ci-merge-rerun/proof.md",
      "Shared/artifacts/proof.md",
      "docs/proof/strict-flags/tsc-after.log",
    ]) {
      expect(
        checkEvidence(body({ "Bằng chứng": `pnpm check exit 0, ${target}` }), {
          fileChecker: () => "ok",
        }),
      ).toEqual([]);
    }
  });

  it("rejects a bare exit code with no artifact path or CI run", () => {
    const failures = checkEvidence(body({ "Bằng chứng": "pnpm check exit 0" }));
    expect(failures.join("\n")).toContain("target thật");
  });

  it("accepts a bare user-attachments pasted image URL", () => {
    const text = body({
      "Bằng chứng":
        "pnpm check:fast, https://github.com/user-attachments/assets/abc123-def456",
    });
    expect(checkEvidence(text)).toEqual([]);
  });

  it("accepts a user-attachments files URL alongside a test path", () => {
    const text = body({
      "Bằng chứng":
        "pnpm check:fast + tests/unit/check-pr-evidence.test.ts https://github.com/user-attachments/files/xyz789-report.png",
    });
    expect(checkEvidence(text)).toEqual([]);
  });

  it("accepts a markdown image with a user-attachments URL", () => {
    const text = body({
      "Bằng chứng":
        "before/after ![before](https://github.com/user-attachments/assets/before123) ![after](https://github.com/user-attachments/assets/after456)",
    });
    expect(checkEvidence(text)).toEqual([]);
  });

  it("accepts an HTML img tag with a user-attachments URL", () => {
    const text = body({
      "Bằng chứng":
        'screenshot <img src="https://github.com/user-attachments/assets/html123" alt="after">',
    });
    expect(checkEvidence(text)).toEqual([]);
  });

  it("accepts user-images and private-user-images URLs", () => {
    for (const url of [
      "https://user-images.githubusercontent.com/12345/abc.png",
      "https://private-user-images.githubusercontent.com/12345/abc.png?jwt=xyz",
    ]) {
      const text = body({ "Bằng chứng": `screenshot ${url}` });
      expect(checkEvidence(text)).toEqual([]);
    }
  });

  it("accepts a backticked user-attachments URL without trailing backtick", () => {
    const text = body({
      "Bằng chứng":
        "screenshot `https://github.com/user-attachments/assets/tick123` pasted",
    });
    expect(checkEvidence(text)).toEqual([]);
  });

  it("accepts a same-repo Actions artifact URL paired with head SHA", () => {
    const text = body({
      "Bằng chứng":
        "e2e screenshots https://github.com/HoangHuy-cgv/baobivanphat-v3/actions/runs/46807319852/artifacts/12345 head abcdef1",
    });
    expect(
      checkEvidence(text, {
        headSha: "abcdef1",
        runInspector: () => ({ conclusion: "success", headSha: "abcdef1" }),
      }),
    ).toEqual([]);
  });

  it("rejects a same-repo artifact URL without a SHA and still calls inspector when SHA present", () => {
    const missing = checkEvidence(
      body({
        "Bằng chứng":
          "screenshots https://github.com/HoangHuy-cgv/baobivanphat-v3/actions/runs/46807319852/artifacts/12345",
      }),
    );
    expect(missing.join("\n")).toContain("thiếu head SHA");
    let called = 0;
    const ok = checkEvidence(
      body({
        "Bằng chứng":
          "screenshots https://github.com/HoangHuy-cgv/baobivanphat-v3/actions/runs/46807319852/artifacts/12345 head abcdef1",
      }),
      {
        headSha: "abcdef1",
        runInspector: ({ runId }) => {
          called += 1;
          expect(runId).toBe("46807319852");
          return { conclusion: "success", headSha: "abcdef1" };
        },
      },
    );
    expect(ok).toEqual([]);
    expect(called).toBe(1);
  });

  it("still rejects foreign URLs next to a pasted screenshot", () => {
    const failures = checkEvidence(
      body({
        "Bằng chứng":
          "screenshot https://github.com/user-attachments/assets/ok123, see https://example.com/report",
      }),
    );
    expect(failures.join("\n")).toContain("ngoài repo");
  });

  it("rejects other-repo github URLs even with attachment-like paths", () => {
    const failures = checkEvidence(
      body({
        "Bằng chứng":
          "run https://github.com/other/repo/actions/runs/123/artifacts/456 head abcdef1",
      }),
    );
    expect(failures.join("\n")).toContain("ngoài repo");
  });
});

describe("check-pr-evidence file existence", () => {
  const TMP_DIR = ".audit/evidence/gate-selftest";

  function realFile(name: string, content: string): string {
    mkdirSync(path.resolve(process.cwd(), TMP_DIR), { recursive: true });
    const target = `${TMP_DIR}/${name}`;
    writeFileSync(path.resolve(process.cwd(), target), content);
    return target;
  }

  afterEach(() => {
    rmSync(path.resolve(process.cwd(), TMP_DIR), {
      recursive: true,
      force: true,
    });
  });

  it("rejects a cited-but-missing artifact path, naming it", () => {
    const missing = ".audit/evidence/strict-flags/tsc-after.log";
    const failures = checkEvidence(
      body({ "Bằng chứng": `tsc exit 0, ${missing}` }),
    );
    expect(failures.join("\n")).toContain("không tồn tại");
    expect(failures.join("\n")).toContain(missing);
  });

  it("rejects a cited-but-empty artifact file, naming it", () => {
    const target = realFile("empty.log", "");
    const failures = checkEvidence(
      body({ "Bằng chứng": `tsc exit 0, ${target}` }),
    );
    expect(failures.join("\n")).toContain("rỗng");
    expect(failures.join("\n")).toContain(target);
  });

  it("accepts a cited artifact path that exists and is non-empty", () => {
    const target = realFile("sales.log", "tsc exit 0\n");
    expect(
      checkEvidence(body({ "Bằng chứng": `tsc exit 0, ${target}` })),
    ).toEqual([]);
  });

  it("fails when any one of several cited paths is missing", () => {
    const good = realFile("good.log", "ok\n");
    const missing = `${TMP_DIR}/missing.log`;
    const failures = checkEvidence(
      body({ "Bằng chứng": `tsc exit 0, ${good} ${missing}` }),
    );
    expect(failures.join("\n")).toContain("không tồn tại");
    expect(failures.join("\n")).toContain(missing);
  });

  it("accepts a cited tracked test path that exists and is non-empty", () => {
    expect(
      checkEvidence(
        body({
          "Bằng chứng":
            "pnpm check:fast + tests/unit/check-pr-evidence.test.ts",
        }),
      ),
    ).toEqual([]);
  });

  it("rejects a cited tracked test path that does not exist", () => {
    const missing = "tests/e2e/does-not-exist-spec.spec.ts";
    const failures = checkEvidence(
      body({ "Bằng chứng": `pnpm check:fast + ${missing}` }),
    );
    expect(failures.join("\n")).toContain("không tồn tại");
    expect(failures.join("\n")).toContain(missing);
  });

  it("rejects a missing path even next to a green CI run", () => {
    const missing = `${TMP_DIR}/missing.log`;
    const text = body({
      "Bằng chứng": `vitest run, https://github.com/HoangHuy-cgv/baobivanphat-v3/actions/runs/46807319852 head abcdef1, ${missing}`,
    });
    const failures = checkEvidence(text, {
      headSha: "abcdef1",
      runInspector: () => ({ conclusion: "success", headSha: "abcdef1" }),
    });
    expect(failures.join("\n")).toContain("không tồn tại");
    expect(failures.join("\n")).toContain(missing);
  });
});
