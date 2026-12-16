export interface CheckStep {
  name: string;
  command: string;
  docsOnly?: boolean;
  heavy?: boolean;
  after?: string;
  env?: Record<string, string>;
}

export const PARALLEL_LIMIT: number;

export function planSteps(options?: { docsOnly?: boolean; fast?: boolean }): {
  sequential: CheckStep[];
  parallel: CheckStep[];
  afterParallel: CheckStep[];
};
