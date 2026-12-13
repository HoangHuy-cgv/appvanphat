// A pull request body must carry the confirmed done-check, a job type, and an
// artifact that names the target. The template is prose; this script is the
// gate. It fails when the two lines a reviewer needs are missing or empty, when
// the evidence is only a self-report, or when the type-specific proof is absent.
//
// The "Bằng chứng" line proves with ANY of:
//   (a) a real artifact or test path under .audit/, /srv/dev/artifacts/,
//       Shared/artifacts/, docs/proof/, or tests/, OR
//   (b) a same-repo GitHub Actions run URL paired with a head SHA
//       (7-40 hex chars; must match PR_HEAD_SHA when PR_HEAD_SHA is set).
//       Same-repo artifact URLs
//       (.../actions/runs/<runId>/artifacts/<artifactId>) count as run URLs
//       and need the same paired SHA (runInspector still runs when set), OR
//   (c) a GitHub PR pasted image/attachment URL
//       (github.com/user-attachments/assets|files, user-images or
//       private-user-images.githubusercontent.com), bare or inside
//       `![alt](url)` / `<img src="url">`.
// Every cited artifact path must exist and be non-empty, or the job fails
// naming the missing path — a path string alone is not proof. docs/proof/ is
// the durable root: unlike .audit/ (gitignored), it is tracked, so the CI
// checkout can verify it. Any foreign URL on the line fails it, and a
// same-repo run URL without a paired (and matching) SHA fails too — even when
// an artifact path is also present, so a bad URL cannot hide behind a good
// path. Bare exit codes ("exit 0" alone) and self-reports are not proof.

import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const TYPES = new Set([
  "bug-fix",
  "feature",
  "perf",
  "refactor",
  "docs",
  "ci",
  "investigation",
]);

const REQUIRED = [
  { label: "Điều kiện đúng đã chốt", min: 10 },
  { label: "Loại", min: 2 },
  { label: "Bằng chứng", min: 10 },
];

const INTERACTION = "PR này đổi màn hình hoặc hành vi";
const NO_INTERACTION = "PR này không đổi tương tác";

// A behavior change (src/, api/, app/) must move its document with it:
// docs/business/, the user-POV feature map, or docs/BACKLOG.md — or say why
// not in one validated "No-doc:" line. Docs, tests, and scripts alone move no
// behavior, so they never trip this gate.
const BEHAVIOR_PATTERN = /^(?:src|api|app)\//;
const DOC_TOUCH_PATTERN =
  /^(?:docs\/business\/|\.agents\/skills\/verify-baobivanphat-v3\/features\/|docs\/BACKLOG\.md$)/;

const DEFAULT_REPO = "HoangHuy-cgv/baobivanphat-v3";

const ARTIFACT_PATH_PATTERN =
  /(?:^|[\s("'])(\.audit\/[^\s)"']+|\/srv\/dev\/artifacts\/[^\s)"']+|Shared\/artifacts\/[^\s)"']+|docs\/proof\/[^\s)"']+|tests\/[^\s)"']+)/;
const ARTIFACT_PATH_PATTERN_G = new RegExp(ARTIFACT_PATH_PATTERN.source, "g");

const ANY_URL_PATTERN = /https?:\/\/[^\s)"'<>`]+/g;
const ATTACHMENT_URL_PATTERN =
  /^https:\/\/(?:github\.com\/user-attachments\/(?:assets|files)\/|(?:private-)?user-images\.githubusercontent\.com\/)/;
const SAME_REPO_RUN_PREFIX =
  /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/actions\/runs\/(\d+)/;
const SAME_REPO_LINK_PREFIX =
  /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/|$)/;
const SHA_PATTERN = /\b[0-9a-f]{7,40}\b/gi;

function lineValue(lines, label) {
  const line = lines.find((candidate) =>
    candidate.replace(/^[-*]\s*/, "").startsWith(label),
  );
  if (line === undefined) return null;
  const at = line.indexOf(":");
  return at === -1 ? "" : line.slice(at + 1).trim();
}

function ticked(lines, needle) {
  const line = lines.find((candidate) => candidate.includes(needle));
  return line !== undefined && /\[[xX]\]/.test(line);
}

function stripUrls(text) {
  return text.replace(ANY_URL_PATTERN, " ");
}

function artifactPathOf(evidence) {
  const match = ARTIFACT_PATH_PATTERN.exec(evidence);
  return match ? match[1] : null;
}

function artifactPathsOf(evidence) {
  const paths = [];
  for (const match of evidence.matchAll(ARTIFACT_PATH_PATTERN_G)) {
    if (!paths.includes(match[1])) paths.push(match[1]);
  }
  return paths;
}

// "ok" | "missing" | "empty" for one cited artifact path. Relative paths
// resolve against root (the repo checkout in CI, process.cwd() by default);
// absolute paths resolve as-is.
function defaultFileState(root) {
  return (cited) => {
    const resolved = cited.startsWith("/") ? cited : path.resolve(root, cited);
    try {
      if (!existsSync(resolved)) return "missing";
      if (statSync(resolved).size === 0) return "empty";
      return "ok";
    } catch {
      return "missing";
    }
  };
}

// Split every URL on the evidence line into same-repo CI run URLs (proof
// candidates, including .../artifacts/<id> URLs), pasted PR attachment URLs
// (proof candidates), and foreign URLs (anything off this repo). Same-repo
// links that are not CI run URLs (a pull link, a file link) are ignored: they
// are no proof on their own, and they do not fail the line either.
function splitUrls(evidence, expectedRepo) {
  const sameRepoRuns = [];
  const attachments = [];
  const foreign = [];
  for (const url of evidence.match(ANY_URL_PATTERN) ?? []) {
    if (ATTACHMENT_URL_PATTERN.test(url)) {
      attachments.push(url);
      continue;
    }
    const run = SAME_REPO_RUN_PREFIX.exec(url);
    if (run) {
      if (`${run[1]}/${run[2]}`.toLowerCase() === expectedRepo.toLowerCase()) {
        sameRepoRuns.push({ url, runId: run[3] });
      } else {
        foreign.push(url);
      }
      continue;
    }
    const link = SAME_REPO_LINK_PREFIX.exec(url);
    if (
      !link ||
      `${link[1]}/${link[2]}`.toLowerCase() !== expectedRepo.toLowerCase()
    ) {
      foreign.push(url);
    }
  }
  return { sameRepoRuns, attachments, foreign };
}

function lineShas(evidenceWithoutUrls) {
  return [
    ...new Set(
      (evidenceWithoutUrls.match(SHA_PATTERN) ?? []).map((sha) =>
        sha.toLowerCase(),
      ),
    ),
  ];
}

function shaMatches(lineShas, headSha) {
  const head = headSha.toLowerCase();
  return lineShas.some(
    (sha) => head === sha || head.startsWith(sha) || sha.startsWith(head),
  );
}

// Doc-touch gate: when behavior files move, the document that owns the
// behavior moves with them, or the body says why not. changedFiles is null
// when the caller has no file list (a local dry run): with nothing to judge,
// the gate stays silent. An empty list is a real answer (docs-only diff) and
// passes.
export function checkDocTouch(changedFiles, lines) {
  if (changedFiles === null || changedFiles === undefined) return [];
  const touched = changedFiles
    .map((file) => String(file).trim())
    .filter(Boolean);
  if (!touched.some((file) => BEHAVIOR_PATTERN.test(file))) return [];
  if (touched.some((file) => DOC_TOUCH_PATTERN.test(file))) return [];
  const body = Array.isArray(lines)
    ? lines
    : String(lines ?? "").split(/\r?\n/);
  const reason = lineValue(body, "No-doc");
  if (reason === null) {
    const sample = touched
      .filter((file) => BEHAVIOR_PATTERN.test(file))
      .slice(0, 3)
      .join(", ");
    return [
      `đổi ${sample} mà không chạm docs/business/, feature-map, hoặc docs/BACKLOG.md: chạm doc hoặc thêm dòng "- No-doc: <lý do>"`,
    ];
  }
  if (reason.length < 10) return ['dòng "No-doc" chưa có nội dung thật'];
  return [];
}

export function liveRunInspector({ repo, runId }) {
  const out = execFileSync(
    "gh",
    ["run", "view", runId, "--repo", repo, "--json", "conclusion,headSha"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const data = JSON.parse(out);
  return { conclusion: data.conclusion ?? null, headSha: data.headSha ?? null };
}

export function checkEvidence(body, options = {}) {
  const { ui = false, runInspector, fileChecker } = options;
  const changedFiles = options.changedFiles ?? null;
  const expectedRepo =
    options.expectedRepo ?? process.env.GITHUB_REPOSITORY ?? DEFAULT_REPO;
  const headSha = options.headSha ?? process.env.PR_HEAD_SHA ?? null;
  const text = String(body ?? "");
  const lines = text.split(/\r?\n/);
  const failures = [];

  for (const { label, min } of REQUIRED) {
    const value = lineValue(lines, label);
    if (value === null) {
      failures.push(`thiếu dòng "- ${label}: ..." trong thân PR`);
    } else if (value.length < min) {
      failures.push(`dòng "${label}" chưa có nội dung thật`);
    }
  }

  const type = lineValue(lines, "Loại") ?? "";
  if (type !== "" && !TYPES.has(type)) {
    failures.push(`"Loại" phải là một trong: ${[...TYPES].join(", ")}`);
  }

  const evidence = lineValue(lines, "Bằng chứng") ?? "";
  if (evidence.length >= 10) {
    const { sameRepoRuns, attachments, foreign } = splitUrls(
      evidence,
      expectedRepo,
    );
    if (foreign.length > 0) {
      failures.push(
        `dòng "Bằng chứng" chỉ chấp nhận URL run CI của repo ${expectedRepo}; URL ngoài repo không tính: ${foreign[0]}`,
      );
    } else {
      const path = artifactPathOf(evidence);
      const shas = lineShas(stripUrls(evidence));
      let runsOk = true;
      for (const run of sameRepoRuns) {
        if (shas.length === 0) {
          failures.push(
            `dòng "Bằng chứng" có URL run CI nhưng thiếu head SHA (7-40 ký tự hex) đi kèm: ${run.url}`,
          );
          runsOk = false;
          break;
        }
        if (headSha && !shaMatches(shas, headSha)) {
          failures.push(
            'dòng "Bằng chứng" có head SHA không khớp PR_HEAD_SHA của pull request này',
          );
          runsOk = false;
          break;
        }
        if (runInspector) {
          let info = null;
          try {
            info = runInspector({ repo: expectedRepo, runId: run.runId });
          } catch {
            info = null;
          }
          if (!info) {
            failures.push(
              `dòng "Bằng chứng" nêu run CI không mở được bằng gh run view: ${run.url}`,
            );
            runsOk = false;
            break;
          }
          if (info.conclusion !== "success") {
            failures.push(
              `dòng "Bằng chứng" nêu run CI chưa success (conclusion: ${info.conclusion ?? "none"}): ${run.url}`,
            );
            runsOk = false;
            break;
          }
          if (
            headSha &&
            info.headSha &&
            !shaMatches([info.headSha.toLowerCase()], headSha)
          ) {
            failures.push(
              'dòng "Bằng chứng" nêu run CI có head SHA không khớp PR_HEAD_SHA của pull request này',
            );
            runsOk = false;
            break;
          }
        }
      }
      const runProof = sameRepoRuns.length > 0 && runsOk;
      const attachmentProof = attachments.length > 0;
      // Every cited path must exist and be non-empty, even next to a valid
      // run URL or pasted screenshot: a missing file cannot hide behind a
      // good run, nor a bad run behind a good file. The run URL or pasted
      // PR attachment stays a valid proof on its own for evidence lines
      // that cite no file at all.
      const checkFile =
        fileChecker ?? defaultFileState(options.root ?? process.cwd());
      for (const cited of artifactPathsOf(evidence)) {
        const state = checkFile(cited);
        if (state === "missing") {
          failures.push(
            `dòng "Bằng chứng" nêu artifact không tồn tại: ${cited}`,
          );
        } else if (state === "empty") {
          failures.push(`dòng "Bằng chứng" nêu artifact rỗng: ${cited}`);
        }
      }
      if (path === null && !runProof && !attachmentProof) {
        failures.push(
          'dòng "Bằng chứng" phải nêu target thật: đường dẫn artifact/test (.audit/, /srv/dev/artifacts/, Shared/artifacts/, docs/proof/, tests/), URL run CI cùng repo kèm head SHA, hoặc ảnh/file đính kèm PR (user-attachments/user-images); self-report không đủ',
        );
      }
    }
  }

  if (type === "bug-fix") {
    for (const label of ["Repro trước", "Sau"]) {
      const value = lineValue(lines, label);
      if (value === null) {
        failures.push(`bug-fix thiếu dòng "- ${label}: ..."`);
      } else if (value.length < 10) {
        failures.push(`dòng "${label}" chưa có nội dung thật`);
      }
    }
  }

  if (type === "perf") {
    const value = lineValue(lines, "Số đo");
    if (value === null) {
      failures.push('perf thiếu dòng "- Số đo: trước → sau (cùng harness)"');
    } else if (!/\d/.test(value) || !/(?:→|->)/.test(value)) {
      failures.push('dòng "Số đo" phải có dạng "trước → sau" với số');
    }
  }

  if (type === "refactor") {
    const value = lineValue(lines, "Pin");
    if (value === null) {
      failures.push('refactor thiếu dòng "- Pin: hành vi được giữ nguyên"');
    } else if (value.length < 10) {
      failures.push('dòng "Pin" chưa có nội dung thật');
    }
  }

  failures.push(...checkDocTouch(changedFiles, lines));

  if (ui) {
    const beforeAfter = lineValue(lines, "Trước/Sau");
    if (beforeAfter === null) {
      failures.push('thiếu dòng "- Trước/Sau: ảnh trước và sau"');
    } else if (beforeAfter.length < 10) {
      failures.push('dòng "Trước/Sau" chưa có nội dung');
    }
    if (!ticked(lines, INTERACTION)) {
      failures.push(
        "chưa tick ô đổi tương tác (PR này đổi màn hình hoặc hành vi)",
      );
    }
  } else if (!ticked(lines, NO_INTERACTION)) {
    failures.push("chưa tick ô không đổi tương tác");
  }

  return failures;
}

function main() {
  const body = process.env.PR_BODY ?? "";
  const ui = process.env.PR_UI === "true";
  const options = { ui };
  const changedRaw = process.env.PR_CHANGED_FILES ?? "";
  if (changedRaw.trim() !== "") {
    options.changedFiles = changedRaw.split(/\r?\n/);
  }
  if (process.env.GH_TOKEN) {
    options.runInspector = liveRunInspector;
  }
  const failures = checkEvidence(body, options);

  if (failures.length > 0) {
    for (const failure of failures) console.error(`::error::${failure}`);
    process.exit(1);
  }
  console.log(
    `evidence OK: confirmed done-check + type + target${ui ? " + interaction review" : ""}`,
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
