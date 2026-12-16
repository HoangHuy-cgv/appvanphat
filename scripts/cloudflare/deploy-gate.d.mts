export type GateCheckRun = {
  name: string;
  conclusion: string | null;
  started_at: string;
};

export type GatePullRequest = {
  number: number;
  merged_at: string | null;
  merge_commit_sha: string | null;
  head: { sha: string };
};

export declare const REQUIRED_GATE_CHECKS: string[];

export declare function namedCheckFailures(runs: GateCheckRun[]): string[];

export declare function browserShardFailures(runs: GateCheckRun[]): string[];

export declare function findMergedPr(
  get: (path: string) => Promise<GatePullRequest[]>,
  owner: string,
  repo: string,
  sha: string,
): Promise<GatePullRequest | undefined>;
