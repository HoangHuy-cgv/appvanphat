export type VersionDocument = {
  commit: string;
  builtAt: string;
};

export declare function versionDocument(input: {
  commit: string;
  now: Date;
}): VersionDocument;

export declare function versionFile(input: {
  commit: string;
  now: Date;
}): string;
