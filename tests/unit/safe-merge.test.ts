import { describe, expect, it } from "vitest";

import { evaluatePr } from "../../scripts/safe-merge.mjs";

const open = {
  state: "OPEN",
  mergeable: "MERGEABLE",
  statusCheckRollup: [
    { name: "check", conclusion: "SUCCESS" },
    { name: "evidence", conclusion: "SKIPPED" },
  ],
};

describe("safe-merge evaluatePr", () => {
  it("accepts an open mergeable PR when every non-skipped check succeeded", () => {
    expect(evaluatePr(open)).toEqual([]);
  });

  it("refuses when a non-skipped check failed or is still running", () => {
    expect(
      evaluatePr({
        ...open,
        statusCheckRollup: [{ name: "check", conclusion: "FAILURE" }],
      }),
    ).toEqual(["check is FAILURE, not SUCCESS."]);
    expect(
      evaluatePr({
        ...open,
        statusCheckRollup: [{ name: "check", status: "IN_PROGRESS" }],
      }),
    ).toEqual(["check is IN_PROGRESS, not SUCCESS."]);
  });

  it("refuses when no check ran", () => {
    expect(
      evaluatePr({
        ...open,
        statusCheckRollup: [{ name: "check", conclusion: "SKIPPED" }],
      }),
    ).toEqual(["No non-skipped CI check has run on this PR."]);
    expect(evaluatePr({ ...open, statusCheckRollup: [] })).toEqual([
      "No non-skipped CI check has run on this PR.",
    ]);
  });

  it("refuses a closed PR or one that is not mergeable", () => {
    expect(
      evaluatePr({ ...open, state: "CLOSED", mergeable: "CONFLICTING" }),
    ).toEqual([
      "PR state is CLOSED, not OPEN.",
      "PR mergeable is CONFLICTING, not MERGEABLE.",
    ]);
  });
});
