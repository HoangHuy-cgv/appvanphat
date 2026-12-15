import { describe, expect, it } from "vitest";

import { checkEvidence } from "../../scripts/check-pr-evidence.mjs";

const REPO = "HoangHuy-cgv/baobivanphat-v3";

describe("check-pr-evidence (UI screenshot gate only)", () => {
  it("passes non-UI PRs even with a short or empty body", () => {
    expect(checkEvidence("Refactor helper", { ui: false })).toEqual([]);
    expect(checkEvidence("", { ui: false })).toEqual([]);
    expect(checkEvidence("x", {})).toEqual([]);
  });

  it("fails a UI PR with no proof", () => {
    const failures = checkEvidence("Updated button", { ui: true });
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain("screenshots");
  });

  it("passes a UI PR with a user-attachments screenshot", () => {
    const body =
      "Updated button ![after](https://github.com/user-attachments/assets/abc)";
    expect(checkEvidence(body, { ui: true })).toEqual([]);
  });

  it("passes a UI PR with a files attachment or user-images URL", () => {
    for (const url of [
      "https://github.com/user-attachments/files/xyz-report.png",
      "https://user-images.githubusercontent.com/12345/abc.png",
      "https://private-user-images.githubusercontent.com/12345/abc.png?jwt=xyz",
    ]) {
      expect(checkEvidence(`screenshot ${url}`, { ui: true })).toEqual([]);
    }
  });

  it("fails a UI PR with only a same-repo Actions run URL", () => {
    const body = `e2e pass https://github.com/${REPO}/actions/runs/46807319852`;
    const failures = checkEvidence(body, { ui: true, repo: REPO });
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain("screenshots");
  });

  it("fails a UI PR with only a foreign URL", () => {
    const failures = checkEvidence(
      "screenshot https://example.com/report.png",
      { ui: true, repo: REPO },
    );
    expect(failures).toHaveLength(1);
  });

  it("fails a UI PR linking a run instead of pasting an image", () => {
    const failures = checkEvidence(
      "run https://github.com/other/repo/actions/runs/123",
      { ui: true, repo: REPO },
    );
    expect(failures).toHaveLength(1);
  });

  it("supports the object form { body, ui, repo }", () => {
    expect(checkEvidence({ body: "x", ui: false })).toEqual([]);
    expect(
      checkEvidence({
        body: "shot https://github.com/user-attachments/assets/abc",
        ui: true,
      }),
    ).toEqual([]);
  });
});
