export declare function evaluatePr(pr: {
  state?: string;
  mergeable?: string;
  statusCheckRollup?: Array<{
    name?: string;
    context?: string;
    conclusion?: string;
    state?: string;
    status?: string;
  }>;
}): string[];
