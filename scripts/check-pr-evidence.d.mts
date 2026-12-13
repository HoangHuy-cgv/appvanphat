export declare const DEFAULT_REPO: string;

export declare function checkEvidence(
  body: string | { body?: string; ui?: boolean; repo?: string },
  options?: { ui?: boolean; repo?: string; expectedRepo?: string },
): string[];
