export declare function checkEvidence(
  body: string | undefined,
  options?: {
    ui?: boolean;
    repo?: string;
    token?: string;
    fetchImage?: (url: URL, init: RequestInit) => Promise<Response>;
  },
): Promise<string[]>;
