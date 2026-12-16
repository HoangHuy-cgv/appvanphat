export interface TypstGluePatchResult {
  code: string;
  replacements: number;
}

export declare const SAFE_WASM_DISPATCHER_PREAMBLE: string;
export declare function patchTypstGlue(
  code: string,
  fileName: string,
): TypstGluePatchResult | null;
