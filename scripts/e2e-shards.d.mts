export declare const E2E_SHARDS: string[][];
export declare function shardSpecs(index: number): string[];
export declare function allSpecFiles(root: string): string[];

export interface ShardCoverage {
  missing: string[];
  duplicates: string[];
  unknown: string[];
}

export declare function checkCoverage(root: string): ShardCoverage;
