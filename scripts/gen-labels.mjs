import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const glossaryPath = path.join(root, "docs", "business", "glossary.md");
const registryPath = path.join(root, "src", "labels", "labels.ts");
const NO_TEXT = new Set(["-", "\u2014", "\u2013", ""]);

export function parseGlossary(source) {
  const tree = new Map();
  for (const line of source.split(/\r?\n/)) {
    if (!line.startsWith("|")) continue;
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    const code = /^`([a-z_]+)\/([a-z0-9_]+)`$/.exec(cells[0] ?? "");
    if (!code) continue;
    const text = cells[1] ?? "";
    if (NO_TEXT.has(text)) continue;
    if (!tree.has(code[1])) tree.set(code[1], new Map());
    tree.get(code[1]).set(code[2], text);
  }
  return tree;
}

export function renderRegistry(tree) {
  const lines = ["export const LABELS = {"];
  for (const namespace of [...tree.keys()].sort()) {
    lines.push(`  ${namespace}: {`);
    for (const key of [...tree.get(namespace).keys()].sort()) {
      lines.push(
        `    ${key}: ${JSON.stringify(tree.get(namespace).get(key))},`,
      );
    }
    lines.push("  },");
  }
  lines.push("} as const;", "");
  return lines.join("\n");
}

export function parseStatuses(source) {
  const statuses = new Map();
  for (const line of source.split(/\r?\n/)) {
    if (!line.startsWith("|")) continue;
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    const name = /^`([a-z_]+)`$/.exec(cells[0] ?? "");
    const status = cells[cells.length - 1];
    if (name && (status === "planned" || status === "shipped"))
      statuses.set(name[1], status);
  }
  return statuses;
}

export function findPlannedUse(statuses, sources) {
  const hits = [];
  for (const { file, text } of sources) {
    const re = /(label(?:Map|For))\(\s*"([a-z_]+)"/g;
    let match;
    while ((match = re.exec(text))) {
      const namespace = match[2];
      if (statuses.get(namespace) !== "planned") continue;
      if (hits.some((hit) => hit.file === file && hit.namespace === namespace))
        continue;
      hits.push({
        file,
        line: text.slice(0, match.index).split("\n").length,
        accessor: match[1],
        namespace,
      });
    }
  }
  return hits;
}

function readSources(dir) {
  const sources = [];
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (
        !/\.(ts|tsx)$/.test(entry.name) ||
        /\.test\.(ts|tsx)$/.test(entry.name)
      )
        continue;
      sources.push({
        file: path.relative(root, full).replace(/\\/g, "/"),
        text: fs.readFileSync(full, "utf8"),
      });
    }
  };
  walk(dir);
  return sources;
}

const glossary = fs.readFileSync(glossaryPath, "utf8");
const planned = findPlannedUse(
  parseStatuses(glossary),
  readSources(path.join(root, "src")),
);
if (planned.length > 0) {
  for (const hit of planned) {
    console.error(
      `labels: ${hit.file}:${hit.line} renders ${hit.accessor}("${hit.namespace}"), but the glossary marks ${hit.namespace} as planned. Mark it shipped.`,
    );
  }
  process.exit(1);
}

const tree = parseGlossary(glossary);
const next = renderRegistry(tree);
const count = [...tree.values()].reduce((sum, labels) => sum + labels.size, 0);
const summary = `${tree.size} namespaces, ${count} labels`;

if (process.argv.includes("--check")) {
  const current = fs.existsSync(registryPath)
    ? fs.readFileSync(registryPath, "utf8").replace(/\r\n/g, "\n")
    : "";
  if (current !== next) {
    const held = current.split("\n");
    const wanted = next.split("\n");
    const index = Math.max(
      0,
      held.findIndex((line, i) => line !== wanted[i]),
    );
    console.error(
      `labels: ${path.relative(root, registryPath)} does not match the glossary at line ${index + 1}`,
    );
    console.error(`  glossary: ${JSON.stringify(wanted[index] ?? "")}`);
    console.error(`  file:     ${JSON.stringify(held[index] ?? "")}`);
    console.error("Run: pnpm labels");
    process.exit(1);
  }
  console.log(`labels: ${summary}`);
} else {
  fs.writeFileSync(registryPath, next, "utf8");
  console.log(`labels: wrote ${summary}`);
}
