import { describe, expect, it } from "vitest";

import { checkEvidence } from "../../scripts/check-pr-evidence.mjs";

const observation =
  "Visual observation: The approval badge still shows 2 and its numeral is larger.";
const testResult =
  "Test result: The Director mobile E2E passed with a computed 13px badge.";

describe("check-pr-evidence", () => {
  it("passes non-UI PRs with an empty body", () => {
    expect(checkEvidence("", { ui: false })).toEqual([]);
  });

  it("passes a UI PR with a visual observation and test result", () => {
    expect(
      checkEvidence(`## Verification\n- ${observation}\n- ${testResult}`, {
        ui: true,
      }),
    ).toEqual([]);
  });

  it.each([
    ["a missing observation", testResult],
    ["a missing test result", observation],
    ["blank template fields", "- Visual observation: \n- Test result: "],
    ["a commented-out observation", `<!--\n${observation}\n-->\n${testResult}`],
    [
      "only an attachment",
      "![after](https://github.com/user-attachments/assets/abc)",
    ],
    ["only a CI run", "https://github.com/example/repo/actions/runs/123"],
  ])("fails a UI PR with %s", (_, body) => {
    expect(checkEvidence(body, { ui: true })).toHaveLength(1);
  });
});
