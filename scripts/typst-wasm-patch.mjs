export const SAFE_WASM_DISPATCHER_PREAMBLE = `const __safeWasmFunc = (body) => {
  if (body === "return this") return () => globalThis;
  if (body === "return 0") return () => 0;
  if (body === "return true") return () => true;
  const errMatch = /^throw new Error\\(['"](.+?)['"]\\)$/.exec(body);
  if (errMatch) {
    const msg = errMatch[1];
    return () => { throw new Error(msg); };
  }
  throw new Error(\`Disallowed wasm-bindgen dynamic function: \${body}\`);
};
const __safeWasmFunc2 = (param, body) => {
  if (body === \`return \${param}\`) return (p) => p;
  throw new Error(\`Disallowed wasm-bindgen dynamic function(\${param}): \${body}\`);
};
`;

const REPLACEMENTS = [
  {
    id: "two-arg",
    search:
      "new Function(getStringFromWasm0(arg0, arg1), getStringFromWasm0(arg2, arg3))",
    replacement:
      "__safeWasmFunc2(getStringFromWasm0(arg0, arg1), getStringFromWasm0(arg2, arg3))",
  },
  {
    id: "one-arg",
    search: "new Function(getStringFromWasm0(arg0, arg1))",
    replacement: "__safeWasmFunc(getStringFromWasm0(arg0, arg1))",
  },
];

const GLUE_FILES = [
  {
    suffix: "typst_ts_web_compiler.mjs",
    packageName: "@myriaddreamin/typst-ts-web-compiler",
    required: ["one-arg", "two-arg"],
  },
  {
    suffix: "typst_ts_renderer.mjs",
    packageName: "@myriaddreamin/typst-ts-renderer",
    required: ["one-arg"],
  },
];

function countOccurrences(code, search) {
  return code.split(search).length - 1;
}

export function patchTypstGlue(code, fileName) {
  const cleanId = fileName.split("?")[0] ?? "";
  const glueFile = GLUE_FILES.find((file) => cleanId.endsWith(file.suffix));
  if (!glueFile) return null;
  const counts = new Map(
    REPLACEMENTS.map((pattern) => [
      pattern.id,
      countOccurrences(code, pattern.search),
    ]),
  );
  const missing = REPLACEMENTS.filter(
    (pattern) =>
      glueFile.required.includes(pattern.id) &&
      (counts.get(pattern.id) ?? 0) === 0,
  );
  if (missing.length > 0) {
    throw new Error(
      `typst-wasm-patch: missing expected wasm-bindgen glue pattern(s) in ${glueFile.packageName} (${fileName}): ${missing.map((pattern) => pattern.search).join("; ")}`,
    );
  }
  let next = code;
  let replacements = 0;
  for (const pattern of REPLACEMENTS) {
    const count = counts.get(pattern.id) ?? 0;
    if (count === 0) continue;
    next = next.replaceAll(pattern.search, pattern.replacement);
    replacements += count;
  }
  if (next.includes("new Function(")) {
    throw new Error(
      `typst-wasm-patch: unpatched new Function( remains in ${glueFile.packageName} (${fileName}) after replacing expected patterns; upstream glue may have drifted`,
    );
  }
  return {
    code: `${SAFE_WASM_DISPATCHER_PREAMBLE}${next}`,
    replacements,
  };
}
