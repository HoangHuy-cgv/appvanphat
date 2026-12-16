import type { ChildProcess } from "node:child_process";

export declare class PortTakenError extends Error {
  port: number;
}

export declare function isPortFree(port: number): Promise<boolean>;

export declare function stopProcessTree(
  child: ChildProcess | null | undefined,
  graceMs?: number,
): Promise<void>;

export declare function dbInfo(
  baseUrl: string,
  name?: string,
): Promise<{ name: string; uuid: string } | null>;

export declare function waitForDatabase(
  baseUrl: string,
  child: ChildProcess | null | undefined,
  name?: string,
  options?: {
    timeoutMs?: number;
    isShuttingDown?: () => boolean;
    label?: string;
  },
): Promise<{ name: string; uuid: string }>;

export declare function runDbMigrate(
  root: string,
  baseUrl: string,
  options?: {
    trackChild?: (child: ChildProcess) => ChildProcess;
    isShuttingDown?: () => boolean;
    stdio?: "inherit" | "pipe" | "ignore";
    onStdout?: (chunk: Buffer | string) => void;
    onStderr?: (chunk: Buffer | string) => void;
    label?: string;
  },
): Promise<void>;

export declare function resolveSafeStateDir(
  root: string,
  stateDir: string,
  label?: string,
): string;

export declare function startViteServer(options: {
  root: string;
  port: number;
  stateDir: string;
  baseUrl: string;
  trackChild?: (child: ChildProcess) => ChildProcess;
  isShuttingDown?: () => boolean;
  onStdout?: (chunk: Buffer | string) => void;
  onStderr?: (chunk: Buffer | string) => void;
  label?: string;
  timeoutMs?: number;
}): Promise<ChildProcess>;

export declare function bootIsolatedServer(options: {
  root: string;
  startPort?: number;
  stateDir: string;
  databaseName?: string;
  fresh?: boolean;
  trackChild?: (child: ChildProcess) => ChildProcess;
  isShuttingDown?: () => boolean;
  onStdout?: (chunk: Buffer | string) => void;
  onStderr?: (chunk: Buffer | string) => void;
  migrateStdio?: "inherit" | "pipe" | "ignore";
  label?: string;
  timeoutMs?: number;
}): Promise<{
  port: number;
  baseUrl: string;
  stateDir: string;
  child: ChildProcess;
  database: { name: string; uuid: string };
  stop: (graceMs?: number) => Promise<void>;
}>;

export declare function readDevSeedKey(
  root: string,
  env?: NodeJS.ProcessEnv,
): string;

export declare function ensureDevSeeded(
  baseUrl: string,
  options: {
    root: string;
    phone?: string;
    env?: NodeJS.ProcessEnv;
  },
): Promise<{ seeded: boolean; alreadySeeded: boolean }>;
