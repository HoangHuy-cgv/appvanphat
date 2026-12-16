import { pathToFileURL } from "node:url";

const DESCRIPTION_FIELDS = ["Visual observation", "Test result"];
const SCREENSHOT_FIELDS = ["Before screenshot", "After screenshot"];
const PLACEHOLDER =
  /\b(?:todo|tbd|placeholder|lorem ipsum|n\/a|fill in|add (?:a |the )?(?:test|screenshot|result))\b|chưa cập nhật|điền sau/iu;
const BLOB_LINK =
  /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/blob\/([\da-f]{40})\/((?:[\w.-]+\/)*[\w.-]+\.(png|jpe?g))$/i;

function visibleProse(body) {
  const lines = String(body ?? "")
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .split(/\r?\n/);
  let fence = "";
  return lines
    .filter((line) => {
      const delimiter = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (fence) {
        if (delimiter?.[1].startsWith(fence) && !delimiter[2].trim())
          fence = "";
        return false;
      }
      if (!delimiter) return true;
      fence = delimiter[1];
      return false;
    })
    .join("\n");
}

function readField(body, field) {
  const pattern = new RegExp(
    `^[ \\t]{0,3}(?:[-*][ \\t]+)?${field}:[ \\t]*(.*)$`,
    "gm",
  );
  const entries = Array.from(body.matchAll(pattern), ([, entry]) =>
    entry.trim(),
  );
  return entries.length === 1 ? entries[0] : "";
}

function concreteDescription(value) {
  const prose = value
    .replace(/!?\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])/g, "")
    .replace(/https?:\/\/\S+/g, "");
  return (
    !PLACEHOLDER.test(prose) &&
    new Set(prose.toLowerCase().match(/\p{L}+/gu)).size >= 4
  );
}

function screenshotRequest(value, repo) {
  const match = value.match(BLOB_LINK);
  if (!match) return null;
  const [, linkedRepo, sha, path, extension] = match;
  if (
    linkedRepo.toLowerCase() !== repo.toLowerCase() ||
    path.split("/").some((part) => part === "." || part === "..")
  )
    return null;

  const url = new URL(
    `https://api.github.com/repos/${linkedRepo}/contents/${path}`,
  );
  url.searchParams.set("ref", sha.toLowerCase());
  return { url, extension: extension.toLowerCase() };
}

async function verifyScreenshot({ url, extension }, token, fetchImage) {
  try {
    const response = await fetchImage(url, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
      },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return `GitHub returned HTTP ${response.status}`;
    const file = await response.json();
    if (
      file?.type !== "file" ||
      file.encoding !== "base64" ||
      typeof file.content !== "string"
    )
      return "GitHub did not return file content";

    const signature = Buffer.from(file.content.slice(0, 16), "base64");
    const expected = extension === "png" ? "89504e470d0a1a0a" : "ffd8ff";
    return signature.toString("hex").startsWith(expected)
      ? ""
      : "image signature does not match";
  } catch {
    return "GitHub image verification failed";
  }
}

export async function checkEvidence(
  body,
  { ui = false, repo = "", token = "", fetchImage = fetch } = {},
) {
  if (!ui) return [];

  const visibleBody = visibleProse(body);
  const failures = DESCRIPTION_FIELDS.filter(
    (field) => !concreteDescription(readField(visibleBody, field)),
  ).map((field) => `${field} needs a concrete description in prose.`);

  const screenshots = SCREENSHOT_FIELDS.map((field) =>
    screenshotRequest(readField(visibleBody, field), repo),
  );
  for (const [index, request] of screenshots.entries()) {
    if (!request)
      failures.push(
        `${SCREENSHOT_FIELDS[index]} needs a same-repository PNG or JPEG link pinned to a full commit SHA.`,
      );
  }
  if (failures.length > 0) return failures;
  if (
    screenshots[0].url.href.toLowerCase() ===
    screenshots[1].url.href.toLowerCase()
  ) {
    return ["Before and after screenshots must use separate file links."];
  }
  if (!token)
    return ["GitHub credentials are required to verify the screenshots."];

  const results = await Promise.all(
    screenshots.map((request) => verifyScreenshot(request, token, fetchImage)),
  );
  return results.flatMap((error, index) =>
    error
      ? [`${SCREENSHOT_FIELDS[index]} could not be verified (${error}).`]
      : [],
  );
}

async function main() {
  const ui = process.env.PR_UI === "true";
  const failures = await checkEvidence(process.env.PR_BODY, {
    ui,
    repo: process.env.GITHUB_REPOSITORY,
    token: process.env.GH_TOKEN,
  });
  if (failures.length > 0) {
    for (const failure of failures) console.error(`::error::${failure}`);
    process.exitCode = 1;
    return;
  }
  console.log(
    ui
      ? "evidence: descriptions and both GitHub screenshot files verified."
      : "evidence: non-UI PR; CI checks are the proof.",
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
