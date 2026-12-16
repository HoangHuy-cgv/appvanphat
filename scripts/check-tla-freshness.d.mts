export const COVERED_FILES: string[];
export const MODEL_DIRS: string[];
export const TLC_RUNS: string[][];

export function collectModels(rootDir?: string): string[];
export function collectCoveredFiles(): string[];
export function checkFreshness(rootDir?: string): string[];
export function runTlc(jar: string): void;
