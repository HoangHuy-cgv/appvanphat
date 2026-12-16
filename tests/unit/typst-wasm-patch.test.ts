import { describe, expect, it } from "vitest";
import {
  patchTypstGlue,
  SAFE_WASM_DISPATCHER_PREAMBLE,
} from "../../scripts/typst-wasm-patch.mjs";

const COMPILER_ID =
  "/repo/node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler.mjs";
const RENDERER_ID =
  "/repo/node_modules/@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer.mjs";

const ONE_ARG_CALL = "new Function(getStringFromWasm0(arg0, arg1))";
const TWO_ARG_CALL =
  "new Function(getStringFromWasm0(arg0, arg1), getStringFromWasm0(arg2, arg3))";

describe("patchTypstGlue", () => {
  it("patches both call shapes in the compiler glue with one preamble", () => {
    const result = patchTypstGlue(
      `const a = ${ONE_ARG_CALL};\nconst b = ${TWO_ARG_CALL};\n`,
      COMPILER_ID,
    );
    expect(result?.replacements).toBe(2);
    expect(result?.code.startsWith(SAFE_WASM_DISPATCHER_PREAMBLE)).toBe(true);
    expect(
      (result?.code ?? "").split("const __safeWasmFunc =").length - 1,
    ).toBe(1);
    expect(result?.code).toContain(
      "__safeWasmFunc(getStringFromWasm0(arg0, arg1))",
    );
    expect(result?.code).toContain(
      "__safeWasmFunc2(getStringFromWasm0(arg0, arg1), getStringFromWasm0(arg2, arg3))",
    );
    expect(result?.code).not.toContain("new Function(");
  });

  it("counts every occurrence, not only every pattern", () => {
    const result = patchTypstGlue(
      [
        `const a = ${ONE_ARG_CALL};`,
        `const b = ${ONE_ARG_CALL};`,
        `const c = ${TWO_ARG_CALL};`,
      ].join("\n"),
      COMPILER_ID,
    );
    expect(result?.replacements).toBe(3);
  });

  it("throws when the compiler glue has only one of the two call shapes", () => {
    expect(() =>
      patchTypstGlue(`const a = ${ONE_ARG_CALL};\n`, COMPILER_ID),
    ).toThrow(/@myriaddreamin\/typst-ts-web-compiler/);
    expect(() =>
      patchTypstGlue(`const a = ${ONE_ARG_CALL};\n`, COMPILER_ID),
    ).toThrow(/typst_ts_web_compiler\.mjs/);
    expect(() =>
      patchTypstGlue(`const b = ${TWO_ARG_CALL};\n`, COMPILER_ID),
    ).toThrow(/@myriaddreamin\/typst-ts-web-compiler/);
  });

  it("throws with the package name when the glue shape drifted upstream", () => {
    expect(() =>
      patchTypstGlue(
        "const a = new Function(getStringFromWasm9(arg0, arg1));\n",
        COMPILER_ID,
      ),
    ).toThrow(/@myriaddreamin\/typst-ts-web-compiler/);
    expect(() =>
      patchTypstGlue(
        "const a = new Function(getStringFromWasm9(arg0, arg1));\n",
        COMPILER_ID,
      ),
    ).toThrow(/typst_ts_web_compiler\.mjs/);
  });

  it("throws when an extra mutated new Function call remains after patching", () => {
    expect(() =>
      patchTypstGlue(
        [
          `const a = ${ONE_ARG_CALL};`,
          `const b = ${TWO_ARG_CALL};`,
          "const c = new Function(getStringFromWasm9(arg0, arg1));",
        ].join("\n"),
        COMPILER_ID,
      ),
    ).toThrow(/@myriaddreamin\/typst-ts-web-compiler/);
  });

  it("patches the renderer glue, whose current shape is the one-arg call only", () => {
    const result = patchTypstGlue(`const a = ${ONE_ARG_CALL};\n`, RENDERER_ID);
    expect(result?.replacements).toBe(1);
    expect(result?.code).toContain(
      "__safeWasmFunc(getStringFromWasm0(arg0, arg1))",
    );
    expect(result?.code).not.toContain("new Function(");
  });

  it("throws when the renderer glue lost its one-arg call", () => {
    expect(() =>
      patchTypstGlue(`const b = ${TWO_ARG_CALL};\n`, RENDERER_ID),
    ).toThrow(/@myriaddreamin\/typst-ts-renderer/);
    expect(() => patchTypstGlue("const a = 1;\n", RENDERER_ID)).toThrow(
      /typst_ts_renderer\.mjs/,
    );
  });

  it("still patches a typst glue id carrying a query suffix", () => {
    const result = patchTypstGlue(
      `const a = ${ONE_ARG_CALL};\nconst b = ${TWO_ARG_CALL};\n`,
      `${COMPILER_ID}?v=123`,
    );
    expect(result?.replacements).toBe(2);
  });

  it("returns null for unrelated files untouched", () => {
    expect(
      patchTypstGlue(`const a = ${ONE_ARG_CALL};\n`, "/repo/src/app.ts"),
    ).toBeNull();
    expect(
      patchTypstGlue(
        `const a = ${ONE_ARG_CALL};\n`,
        "/repo/node_modules/some-other-pkg/index.mjs",
      ),
    ).toBeNull();
  });
});
