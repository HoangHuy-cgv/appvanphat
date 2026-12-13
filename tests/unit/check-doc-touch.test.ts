import { describe, expect, it } from "vitest";

import {
  checkDocTouch,
  checkEvidence,
} from "../../scripts/check-pr-evidence.mjs";

function body(overrides: Record<string, string> = {}): string {
  const lines = {
    "Điều kiện đúng đã chốt": "Người dùng thấy màn hình đúng sau khi bấm nút",
    Loại: "feature",
    "Bằng chứng": "pnpm check:fast + tests/unit/check-doc-touch.test.ts",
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

const OK = { fileChecker: () => "ok" as const };

describe("checkDocTouch", () => {
  it("passes a behavior change that touches docs/business/", () => {
    expect(
      checkEvidence(body(), {
        ...OK,
        changedFiles: [
          "src/modules/sales/views/SalesFrame.tsx",
          "docs/business/flow.md",
        ],
      }),
    ).toEqual([]);
  });

  it("fails a behavior change that only touches the removed feature-map path", () => {
    const failures = checkEvidence(body(), {
      ...OK,
      changedFiles: [
        "api/routes/sales.ts",
        ".agents/skills/verify-baobivanphat-v3/features/sales.md",
      ],
    });
    expect(failures.join("\n")).toContain("No-doc");
  });

  it("passes a behavior change that touches docs/BACKLOG.md", () => {
    expect(
      checkEvidence(body(), {
        ...OK,
        changedFiles: ["app/routes/sales.tsx", "docs/BACKLOG.md"],
      }),
    ).toEqual([]);
  });

  it("fails a behavior change with no doc touch and no reason, naming the file", () => {
    const failures = checkEvidence(body(), {
      ...OK,
      changedFiles: ["src/modules/sales/domain/pricing.ts"],
    });
    expect(failures.join("\n")).toContain(
      "src/modules/sales/domain/pricing.ts",
    );
    expect(failures.join("\n")).toContain("No-doc");
  });

  it("passes a behavior change with a validated No-doc reason", () => {
    expect(
      checkEvidence(
        body({
          "No-doc": "Chỉ đổi tên biến nội bộ, hành vi và copy giữ nguyên",
        }),
        { ...OK, changedFiles: ["src/modules/sales/domain/pricing.ts"] },
      ),
    ).toEqual([]);
  });

  it("rejects a stub No-doc reason", () => {
    const failures = checkEvidence(body({ "No-doc": "n/a" }), {
      ...OK,
      changedFiles: ["api/routes/sales.ts"],
    });
    expect(failures.join("\n")).toContain("No-doc");
  });

  it("ignores docs-only and script-only diffs", () => {
    expect(
      checkEvidence(body(), {
        ...OK,
        changedFiles: [
          "docs/tech/stack.md",
          "scripts/check.mjs",
          "tests/unit/x.test.ts",
        ],
      }),
    ).toEqual([]);
  });

  it("stays silent with no file list, as in a local dry run", () => {
    expect(checkEvidence(body(), { ...OK, changedFiles: null })).toEqual([]);
    expect(checkEvidence(body(), OK)).toEqual([]);
  });

  it("keeps the ui=true before/after gate alongside the doc gate", () => {
    const text = body({
      "No-doc": "Chỉ sửa text trong code, copy đã chốt ở brief",
    });
    const failures = checkEvidence(text, {
      ...OK,
      ui: true,
      changedFiles: ["src/modules/sales/views/SalesFrame.tsx"],
    });
    expect(failures.join("\n")).toContain("Trước/Sau");
  });

  it("accepts a raw string body in checkDocTouch", () => {
    expect(checkDocTouch(["src/a.ts"], body())).toHaveLength(1);
    expect(
      checkDocTouch(
        ["src/a.ts"],
        body({ "No-doc": "Lý do thật sự dài đủ mười ký tự" }),
      ),
    ).toEqual([]);
  });
});
