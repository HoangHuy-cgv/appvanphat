import { describe, expect, it, vi } from "vitest";

import { checkEvidence } from "../../scripts/check-pr-evidence.mjs";

const repo = "owner/repo";
const sha = "a".repeat(40);
const before = `https://github.com/${repo}/blob/${sha}/proof/before.png`;
const after = `https://github.com/${repo}/blob/${sha}/proof/after.jpg`;
const observation =
  "Visual observation: The approval badge still shows 2 and its numeral is larger.";
const testResult =
  "Test result: The Director mobile E2E passed with a computed 13px badge.";
const attachments = `- Before screenshot: ${before}\n- After screenshot: ${after}`;
const description = `- ${observation}\n- ${testResult}`;
const validBody = `## Verification\n${description}\n${attachments}`;

function setup() {
  const fetchImage = vi.fn(async (url: URL) => {
    const file = url.pathname.split("/").at(-1);
    return Response.json({
      type: "file",
      encoding: "base64",
      content: file === "before.png" ? "iVBORw0KGgo=" : "/9j/",
    });
  });
  return { ui: true, repo, token: "test-token", fetchImage };
}

describe("check-pr-evidence", () => {
  it("passes non-UI PRs without checking attachments", async () => {
    const options = setup();
    expect(await checkEvidence("", { ...options, ui: false })).toEqual([]);
    expect(options.fetchImage).not.toHaveBeenCalled();
  });

  it("checks both pinned screenshots through the authenticated Contents API", async () => {
    const options = setup();
    expect(await checkEvidence(validBody, options)).toEqual([]);
    expect(options.fetchImage).toHaveBeenCalledTimes(2);
    expect(options.fetchImage).toHaveBeenCalledWith(
      new URL(
        `https://api.github.com/repos/${repo}/contents/proof/before.png?ref=${sha}`,
      ),
      expect.objectContaining({
        redirect: "error",
        headers: expect.objectContaining({
          Authorization: "Bearer test-token",
        }),
      }),
    );
  });

  it.each([
    ["missing observation", `- ${testResult}\n${attachments}`],
    ["missing test result", `- ${observation}\n${attachments}`],
    ["text only", description],
    ["screenshots only", attachments],
    ["blank fields", `- Visual observation: \n- Test result: \n${attachments}`],
    [
      "placeholder",
      validBody.replace(
        testResult,
        "Test result: TODO — add test results here",
      ),
    ],
    [
      "link as description",
      validBody.replace(
        testResult,
        `Test result: [see the result here](${after})`,
      ),
    ],
    ["commented-out evidence", `${description}\n<!-- ${attachments} -->`],
    ["fenced evidence", `${description}\n\`\`\`md\n${attachments}\n\`\`\``],
    ["external link", validBody.replace("github.com", "example.org")],
    ["other repository", validBody.replace("owner/repo", "another/repo")],
    ["mutable branch", validBody.replace(sha, "main")],
    ["same link twice", validBody.replace(after, before)],
  ])("fails with %s without issuing requests", async (_, body) => {
    const options = setup();
    expect(await checkEvidence(body, options)).not.toEqual([]);
    expect(options.fetchImage).not.toHaveBeenCalled();
  });

  it.each([
    ["missing file", () => new Response(null, { status: 404 })],
    ["permission error", () => new Response(null, { status: 403 })],
    [
      "wrong content",
      () =>
        Response.json({
          type: "file",
          encoding: "base64",
          content: "aGVsbG8=",
        }),
    ],
    [
      "network error",
      () => {
        throw new Error("fetch failed");
      },
    ],
  ])("fails closed for %s", async (_, response) => {
    const options = setup();
    options.fetchImage.mockImplementation(async () => response());
    expect(await checkEvidence(validBody, options)).toHaveLength(2);
  });
});
