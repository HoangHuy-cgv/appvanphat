import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(
  process.argv[2] ?? path.join(import.meta.dirname, ".."),
);
const modulesDir = path.join(root, "src", "modules");

function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:\\])\/\/.*$/gm, "$1");
}

const MAX_NON_CONST_AS_CASTS = 63;

const REGEX_PREFIX_CHARS = new Set("(=,:[!&|?{};+-*%^~<>".split(""));
const REGEX_PREFIX_WORDS = new Set([
  "return",
  "case",
  "throw",
  "typeof",
  "instanceof",
  "in",
  "of",
  "await",
  "yield",
  "void",
  "delete",
  "new",
  "else",
  "do",
]);

function isRegexStart(chars, index) {
  let at = index - 1;
  while (at >= 0 && /\s/.test(chars[at])) at -= 1;
  if (at < 0) return true;
  const ch = chars[at];
  if (REGEX_PREFIX_CHARS.has(ch)) return true;
  if (ch === ">" && chars[at - 1] === "=") return true;
  if (/[A-Za-z0-9_$]/.test(ch)) {
    let start = at;
    while (start >= 0 && /[A-Za-z0-9_$]/.test(chars[start])) start -= 1;
    return REGEX_PREFIX_WORDS.has(chars.slice(start + 1, at + 1).join(""));
  }
  return false;
}

function maskStringsAndComments(src) {
  const out = src.split("");
  const blank = (from, to) => {
    for (let k = from; k < to; k += 1) {
      if (out[k] !== "\n") out[k] = " ";
    }
  };
  const skipRegex = (start) => {
    let i = start + 1;
    let inClass = false;
    while (i < src.length) {
      const c = src[i];
      if (c === "\\") {
        i += 2;
        continue;
      }
      if (c === "\n") break;
      if (c === "[") inClass = true;
      else if (c === "]") inClass = false;
      else if (c === "/" && !inClass) {
        i += 1;
        break;
      }
      i += 1;
    }
    blank(start, i);
    return i;
  };
  const skipTemplate = (start) => {
    let i = start + 1;
    out[start] = " ";
    while (i < src.length) {
      const c = src[i];
      if (c === "\\") {
        blank(i, Math.min(i + 2, src.length));
        i += 2;
        continue;
      }
      if (c === "`") {
        out[i] = " ";
        return i + 1;
      }
      if (c === "$" && src[i + 1] === "{") {
        out[i] = " ";
        out[i + 1] = " ";
        i += 2;
        let depth = 1;
        while (i < src.length && depth > 0) {
          const ch = src[i];
          if (ch === "/" && src[i + 1] === "/") {
            let end = src.indexOf("\n", i);
            if (end < 0) end = src.length;
            blank(i, end);
            i = end;
            continue;
          }
          if (ch === "/" && src[i + 1] === "*") {
            let end = src.indexOf("*/", i + 2);
            end = end < 0 ? src.length : end + 2;
            blank(i, end);
            i = end;
            continue;
          }
          if (ch === "'" || ch === '"') {
            let end = i + 1;
            while (end < src.length) {
              if (src[end] === "\\") {
                end += 2;
                continue;
              }
              if (src[end] === ch) {
                end += 1;
                break;
              }
              end += 1;
            }
            blank(i + 1, Math.max(i + 1, end - 1));
            i = end;
            continue;
          }
          if (ch === "`") {
            i = skipTemplate(i);
            continue;
          }
          if (ch === "/" && isRegexStart(out, i)) {
            i = skipRegex(i);
            continue;
          }
          if (ch === "{") depth += 1;
          else if (ch === "}") {
            depth -= 1;
            if (depth === 0) {
              out[i] = " ";
              i += 1;
              break;
            }
          }
          i += 1;
        }
        continue;
      }
      if (c !== "\n") out[i] = " ";
      i += 1;
    }
    return i;
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === "/" && n === "/") {
      let end = src.indexOf("\n", i);
      if (end < 0) end = src.length;
      blank(i, end);
      i = end;
      continue;
    }
    if (c === "/" && n === "*") {
      let end = src.indexOf("*/", i + 2);
      end = end < 0 ? src.length : end + 2;
      blank(i, end);
      i = end;
      continue;
    }
    if (c === "'" || c === '"') {
      let end = i + 1;
      while (end < src.length) {
        if (src[end] === "\\") {
          end += 2;
          continue;
        }
        if (src[end] === c) {
          end += 1;
          break;
        }
        end += 1;
      }
      blank(i + 1, Math.max(i + 1, end - 1));
      i = end;
      continue;
    }
    if (c === "`") {
      i = skipTemplate(i);
      continue;
    }
    if (c === "/" && isRegexStart(out, i)) {
      i = skipRegex(i);
      continue;
    }
    i += 1;
  }
  return out.join("");
}

function stripModuleAliasSpans(code) {
  const patterns = [
    /\bimport\s+(?:type\s+)?[A-Za-z0-9_$*{},\s]+?\s+from\s*["'][^"']*["']/g,
    /\bimport\s*["'][^"']*["']/g,
    /\bexport\s+(?:type\s+)?(?:\*|\{[^}]*\})[\s\S]*?from\s*["'][^"']*["']/g,
    /\bexport\s+(?:type\s+)?\{[^}]*\}/g,
  ];
  const out = code.split("");
  for (const pattern of patterns) {
    for (const match of code.matchAll(pattern)) {
      const from = match.index;
      const to = from + match[0].length;
      for (let k = from; k < to; k += 1) {
        if (out[k] !== "\n") out[k] = " ";
      }
    }
  }
  return out.join("");
}

function countNonConstAsCasts(src) {
  const code = stripModuleAliasSpans(maskStringsAndComments(src));
  let count = 0;
  for (const match of code.matchAll(/\bas\b/g)) {
    const rest = code.slice(match.index + 2);
    const next = rest.match(/^\s*([A-Za-z_$][\w$]*|["'({\[])/);
    if (!next || next[1] === "const") continue;
    count += 1;
  }
  return count;
}

function extractRelativeImportSites(src) {
  const clean = stripComments(src);
  const sites = new Map();
  const sideEffectRe = /(?:^|[\n;])\s*import\s*["']([^"']+)["']/g;
  for (const m of clean.matchAll(sideEffectRe)) {
    const at = m.index + m[0].lastIndexOf(m[1]);
    if (!sites.has(m[1])) sites.set(m[1], { index: at, typeOnly: false });
  }
  const staticRe =
    /(?:^|[\n;])\s*(?:import|export)\s+(?:type\s+)?[^;]*?\bfrom\s*["']([^"']+)["']/g;
  for (const m of clean.matchAll(staticRe)) {
    const at = m.index + m[0].lastIndexOf(m[1]);
    if (!sites.has(m[1])) {
      const typeOnly = /(?:^|[\n;])\s*(?:import|export)\s+type\b/.test(m[0]);
      sites.set(m[1], { index: at, typeOnly });
    }
  }
  const dynRe = /\bimport\(\s*["']([^"']+)["']\s*\)/g;
  for (const m of clean.matchAll(dynRe)) {
    const at = m.index + m[0].indexOf(m[1]);
    if (!sites.has(m[1])) sites.set(m[1], { index: at, typeOnly: false });
  }
  return [...sites].map(([spec, { index, typeOnly }]) => ({
    spec,
    index,
    typeOnly,
  }));
}

function stripCssComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (comment) =>
    comment.replace(/[^\n]/g, " "),
  );
}

function walkFiles(dir, test, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      walkFiles(full, test, out);
    } else if (test(entry)) {
      out.push(full);
    }
  }
  return out;
}

function readSpecifier(src, start) {
  let at = start;
  while (at < src.length && /\s/.test(src[at])) at += 1;
  if (src.startsWith("url(", at)) {
    at += "url(".length;
    while (at < src.length && /\s/.test(src[at])) at += 1;
  }
  const quote = src[at];
  if (quote === '"' || quote === "'") {
    const close = src.indexOf(quote, at + 1);
    if (close < 0) return null;
    return { spec: src.slice(at + 1, close), index: at + 1 };
  }
  let end = at;
  while (end < src.length && !/[\s;{}()]/.test(src[end])) end += 1;
  if (end === at) return null;
  return { spec: src.slice(at, end), index: at };
}

function extractStylesheetImports(src) {
  const clean = stripCssComments(src);
  const found = [];
  for (const match of clean.matchAll(/@(?:import|use|forward)\b/g)) {
    const specifier = readSpecifier(clean, match.index + match[0].length);
    if (specifier) found.push(specifier);
  }
  return found;
}

function lineAt(src, index) {
  return src.slice(0, index).split("\n").length;
}

function published(subpath) {
  return (
    subpath === "public.ts" || subpath === "public" || subpath === "public.css"
  );
}

function moduleTarget(file, spec) {
  const target = path.resolve(path.dirname(file), spec);
  const relToModules = path.relative(modulesDir, target).replaceAll("\\", "/");
  if (relToModules.startsWith("..")) return null;
  const [targetMod, ...rest] = relToModules.split("/");
  if (!targetMod) return null;
  return { targetMod, subpath: rest.join("/") };
}

const failures = [];
const moduleDirs = readdirSync(modulesDir).filter((entry) =>
  statSync(path.join(modulesDir, entry)).isDirectory(),
);
const moduleSet = new Set(moduleDirs);

const graph = new Map(moduleDirs.map((mod) => [mod, new Set()]));

for (const mod of moduleDirs) {
  const modRoot = path.join(modulesDir, mod);
  const edges = graph.get(mod);
  const sources = walkFiles(modRoot, (entry) => /\.(ts|tsx)$/.test(entry));
  for (const file of sources) {
    const rel = path.relative(root, file).replaceAll("\\", "/");
    const src = readFileSync(file, "utf8");
    for (const { spec, index } of extractRelativeImportSites(src)) {
      if (!spec.startsWith(".")) continue;
      const target = moduleTarget(file, spec);
      if (target === null || target.targetMod === mod) continue;
      if (!moduleSet.has(target.targetMod)) continue;
      edges.add(target.targetMod);
      // Base-layer exception: platform/model/* is pure domain code with no UI
      // or server dependencies, so other modules' model/ files import it
      // directly instead of via platform/public.ts (which would drag .tsx
      // views into the domain layer and trip the Dune lint rule).
      const platformModelSurface =
        target.targetMod === "platform" &&
        (target.subpath === "model" || target.subpath.startsWith("model/"));
      if (!published(target.subpath) && !platformModelSurface) {
        failures.push(
          `${rel}:${lineAt(src, index)}: imports "${target.targetMod}/${target.subpath}". Another module is reachable only through its public.ts, so export the type or helper there.`,
        );
      }
    }
  }

  for (const file of walkFiles(modRoot, (entry) =>
    /\.(css|scss|sass)$/.test(entry),
  )) {
    const rel = path.relative(root, file).replaceAll("\\", "/");
    const src = readFileSync(file, "utf8");
    for (const { spec, index } of extractStylesheetImports(src)) {
      if (!spec.startsWith(".")) continue;
      const target = moduleTarget(file, spec);
      if (target === null || target.targetMod === mod) continue;
      if (target.subpath === "public.css" || target.subpath === "public")
        continue;
      failures.push(
        `${rel}:${lineAt(src, index)}: imports "${target.targetMod}/${target.subpath}", but another module's stylesheet may only be imported as "${target.targetMod}/public.css". Import the published surface or move the shared rules.`,
      );
    }
  }

  for (const file of sources) {
    const rel = path.relative(root, file).replaceAll("\\", "/");
    const src = readFileSync(file, "utf8");
    for (const { spec, index } of extractRelativeImportSites(src)) {
      if (!spec.startsWith(".")) continue;
      if (!/\.(css|scss|sass)(\?.*)?$/i.test(spec)) continue;
      if (path.basename(file) === "entry.tsx" && spec === "./public.css")
        continue;
      failures.push(
        `${rel}:${lineAt(src, index)}: imports stylesheet "${spec}". Only src/modules/${mod}/entry.tsx may import a stylesheet, and only as "./public.css". Move the rules into src/modules/${mod}/public.css and import it from entry.tsx.`,
      );
    }
  }
}

const color = new Map();
function dfs(mod, trail) {
  const state = color.get(mod) ?? 0;
  if (state === 1) {
    const start = trail.indexOf(mod);
    const cycle = [...trail.slice(start), mod].join(" -> ");
    failures.push(
      `Module dependency cycle detected: ${cycle}. Break the cycle so module imports form a DAG.`,
    );
    return;
  }
  if (state === 2) return;
  color.set(mod, 1);
  for (const dep of graph.get(mod) ?? []) dfs(dep, [...trail, mod]);
  color.set(mod, 2);
}
for (const mod of graph.keys()) dfs(mod, []);

const testsDir = path.join(root, "tests");
if (statSync(testsDir, { throwIfNoEntry: false })) {
  for (const file of walkFiles(testsDir, (entry) =>
    /\.(ts|tsx)$/.test(entry),
  )) {
    const rel = path.relative(root, file).replaceAll("\\", "/");
    const src = readFileSync(file, "utf8");
    for (const { spec, index } of extractRelativeImportSites(src)) {
      if (!spec.startsWith(".")) continue;
      const target = moduleTarget(file, spec);
      if (target === null) continue;
      if (published(target.subpath)) continue;
      failures.push(
        `${rel}:${lineAt(src, index)}: imports "${target.targetMod}/${target.subpath}"; tests import another module only as "src/modules/${target.targetMod}/public.ts".`,
      );
    }
  }
}

const rootEntryFiles = ["api/index.ts", "app/main.tsx"];
const rootModulePublicSurface = new Set([
  "src/modules/platform/public.ts",
  "src/modules/platform/public.css",
]);
for (const rel of rootEntryFiles) {
  const file = path.join(root, rel);
  if (!statSync(file, { throwIfNoEntry: false })) continue;
  const src = readFileSync(file, "utf8");
  if (!src.includes("import.meta.glob")) {
    failures.push(
      `${rel}: does not discover modules with import.meta.glob. A root file globs the module entries instead of listing them.`,
    );
  }
  for (const { spec, index } of extractRelativeImportSites(src)) {
    if (!spec.startsWith(".")) continue;
    const target = path.resolve(path.dirname(file), spec);
    const relToRoot = path.relative(root, target).replaceAll("\\", "/");
    if (!relToRoot.startsWith("src/modules/")) continue;
    if (rootModulePublicSurface.has(relToRoot)) continue;
    failures.push(
      `${rel}:${lineAt(src, index)}: registers module "${relToRoot}" from a root file. Discover modules with import.meta.glob and reach another module only through its public.ts.`,
    );
  }
}

const ROOT_ENTRY_FILES = new Set(["app/main.tsx", "api/index.ts"]);

const FORBIDDEN_GROUP_EDGES = new Set([
  "app -> api",
  "app -> scripts",
  "api -> app",
  "api -> scripts",
  "scripts -> app",
  "scripts -> api",
  "src/modules -> app",
  "src/modules -> api",
  "src/modules -> scripts",
]);

const GROUP_DIRECTION_NOTE = {
  "app -> api":
    "The browser client reaches the server only over HTTP (apiFetch from platform/public.ts); a TypeScript import would drag server code into the browser bundle.",
  "app -> scripts": "The deployed browser bundle never imports node tooling.",
  "api -> app":
    "The Worker server never imports the browser entry; that would pull React and DOM code into the server.",
  "api -> scripts": "The deployed Worker never imports node tooling.",
  "scripts -> app": "Node tooling stays decoupled from the browser entry.",
  "scripts -> api": "Node tooling stays decoupled from the server entry.",
  "src/modules -> app":
    "Discovery flows root -> module through import.meta.glob; a module importing the browser root inverts it.",
  "src/modules -> api":
    "Discovery flows root -> module through import.meta.glob; a module importing the server root inverts it.",
  "src/modules -> scripts":
    "Modules ship to the Worker; node tooling is not a runtime dependency.",
};

function groupOf(rel) {
  if (rel === "app" || rel.startsWith("app/")) return "app";
  if (rel === "api" || rel.startsWith("api/")) return "api";
  if (rel === "scripts" || rel.startsWith("scripts/")) return "scripts";
  if (rel === "src/modules" || rel.startsWith("src/modules/"))
    return "src/modules";
  return null;
}

function boundaryTargetRel(file, spec) {
  const target = path.resolve(path.dirname(file), spec);
  const rel = path.relative(root, target).replaceAll("\\", "/");
  if (rel.startsWith("..")) return null;
  return rel;
}

function isServerFile(rel) {
  const match = rel.match(
    /^src\/modules\/[^/]+\/(service\/.*|routes\.ts|schema\.ts)$/,
  );
  return (
    match !== null && !rel.endsWith(".test.ts") && !rel.endsWith(".test.tsx")
  );
}

const boundaryRoots = [
  { dir: path.join(root, "app"), test: (entry) => /\.(ts|tsx)$/.test(entry) },
  { dir: path.join(root, "api"), test: (entry) => /\.(ts|tsx)$/.test(entry) },
  {
    dir: path.join(root, "scripts"),
    test: (entry) => /\.(mjs|mts|ts|tsx|js)$/.test(entry),
  },
  { dir: modulesDir, test: (entry) => /\.(ts|tsx)$/.test(entry) },
];

for (const { dir, test } of boundaryRoots) {
  if (!statSync(dir, { throwIfNoEntry: false })) continue;
  for (const file of walkFiles(dir, test)) {
    const rel = path.relative(root, file).replaceAll("\\", "/");
    const fromGroup = groupOf(rel);
    if (fromGroup === null) continue;
    const src = readFileSync(file, "utf8");
    const isTestFile = /\.test\.tsx?$/.test(rel);
    for (const { spec, index, typeOnly } of extractRelativeImportSites(src)) {
      if (!spec.startsWith(".")) continue;
      const targetRel = boundaryTargetRel(file, spec);
      if (targetRel === null) continue;
      const toGroup = groupOf(targetRel);
      if (
        !isTestFile &&
        toGroup !== null &&
        fromGroup !== toGroup &&
        FORBIDDEN_GROUP_EDGES.has(`${fromGroup} -> ${toGroup}`)
      ) {
        failures.push(
          `${rel}:${lineAt(src, index)}: forbidden boundary edge "${fromGroup} -> ${toGroup}": imports "${targetRel}". ${GROUP_DIRECTION_NOTE[`${fromGroup} -> ${toGroup}`]}`,
        );
        continue;
      }
      if (
        !isTestFile &&
        (fromGroup === "app" || fromGroup === "api") &&
        !ROOT_ENTRY_FILES.has(rel) &&
        targetRel.startsWith("src/modules/") &&
        targetRel !== "src/modules"
      ) {
        const subpath = targetRel
          .slice("src/modules/".length)
          .split("/")
          .slice(1)
          .join("/");
        if (!published(subpath)) {
          failures.push(
            `${rel}:${lineAt(src, index)}: registers module "${targetRel}" from a root file. Discover modules with import.meta.glob and reach another module only through its public.ts.`,
          );
          continue;
        }
      }
      if (isServerFile(rel) && targetRel.startsWith("src/modules/")) {
        const subpath = targetRel
          .slice("src/modules/".length)
          .split("/")
          .slice(1)
          .join("/");
        const isEntry =
          subpath === "entry.tsx" ||
          subpath === "entry.ts" ||
          subpath === "entry";
        const isView = subpath === "views" || subpath.startsWith("views/");
        if (isEntry || (isView && !typeOnly)) {
          failures.push(
            `${rel}:${lineAt(src, index)}: imports "${targetRel}". Server code (service/, routes.ts, schema.ts) must not depend on client UI; share wire shapes with "import type" from a views .ts file, or move the value behind the module's public.ts.`,
          );
        }
      }
    }
  }
}

for (const mod of moduleDirs) {
  const stylesheet = path.join(modulesDir, mod, "public.css");
  if (!statSync(stylesheet, { throwIfNoEntry: false })) continue;
  const loader =
    mod === "platform"
      ? path.join(root, "app", "main.tsx")
      : path.join(modulesDir, mod, "entry.tsx");
  const expected =
    mod === "platform" ? "../src/modules/platform/public.css" : "./public.css";
  let loaded = false;
  try {
    const src = readFileSync(loader, "utf8");
    for (const { spec } of extractRelativeImportSites(src)) {
      if (spec !== expected) continue;
      loaded = true;
      break;
    }
  } catch {
    loaded = false;
  }
  if (!loaded) {
    const importer =
      mod === "platform" ? "app/main.tsx" : `src/modules/${mod}/entry.tsx`;
    failures.push(
      `src/modules/${mod}/public.css exists but ${importer} does not import "${expected}". Import it from ${importer} so the published stylesheet loads once.`,
    );
  }
}

const gitignorePath = path.join(root, ".gitignore");
if (statSync(gitignorePath, { throwIfNoEntry: false })) {
  const gitignore = readFileSync(gitignorePath, "utf8");
  const ignoresCloudflare = gitignore
    .split(/\r?\n/)
    .some((line) => /^\.cloudflare\/?$/.test(line.trim()));
  if (!ignoresCloudflare) {
    failures.push(
      ".gitignore: does not ignore .cloudflare/. The Miniflare state, e2e state, and generated types inside the checkout stay untracked.",
    );
  }
  const tracked = spawnSync("git", ["ls-files", "--", ".cloudflare"], {
    cwd: root,
    encoding: "utf8",
  });
  if (tracked.status === 0 && tracked.stdout.trim() !== "") {
    failures.push(
      `.cloudflare/: tracks "${tracked.stdout.trim().split("\n")[0]}". Host and toolchain state inside the checkout stays untracked.`,
    );
  }
}

const e2eDir = path.join(root, "tests", "e2e");
if (statSync(e2eDir, { throwIfNoEntry: false })) {
  for (const file of walkFiles(e2eDir, (entry) => /\.(ts|tsx)$/.test(entry))) {
    const rel = path.relative(root, file).replaceAll("\\", "/");
    const clean = stripComments(readFileSync(file, "utf8"));
    for (const match of clean.matchAll(/path:\s*["'`]\.audit\//g)) {
      failures.push(
        `${rel}:${lineAt(clean, match.index)}: writes a screenshot to a fixed .audit/ path, so the next run overwrites it. Write it under test.info().outputDir; Playwright already writes screenshots there in CI.`,
      );
    }
  }
}

let nonConstAsCasts = 0;
for (const dirName of ["src", "api", "app"]) {
  const dir = path.join(root, dirName);
  if (!statSync(dir, { throwIfNoEntry: false })) continue;
  for (const file of walkFiles(dir, (entry) => /\.(ts|tsx)$/.test(entry))) {
    const rel = path.relative(root, file).replaceAll("\\", "/");
    if (/\.(test|spec)\./.test(rel)) continue;
    nonConstAsCasts += countNonConstAsCasts(readFileSync(file, "utf8"));
  }
}

if (nonConstAsCasts > MAX_NON_CONST_AS_CASTS) {
  failures.push(
    `${nonConstAsCasts} non-const "as" casts in production TS/TSX exceed the ceiling of ${MAX_NON_CONST_AS_CASTS}. Remove a cast instead of raising MAX_NON_CONST_AS_CASTS.`,
  );
}

if (failures.length > 0) {
  console.error(
    "Architecture check failed:\n" + failures.map((f) => `- ${f}`).join("\n"),
  );
  process.exit(1);
}

const edgeCount = [...graph.values()].reduce(
  (sum, edges) => sum + edges.size,
  0,
);
console.log(
  `Architecture OK: ${moduleDirs.length} modules form an acyclic DAG over ${edgeCount} import edges; non-const as casts ${nonConstAsCasts}/${MAX_NON_CONST_AS_CASTS}.`,
);
