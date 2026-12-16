import type { LoaderFunction } from "react-router";

import {
  apiAuthEpoch,
  apiTransport,
  apiWriteEpoch,
  ResponseError,
} from "./read-json.ts";

type Entry = {
  value?: unknown;
  pending?: Promise<unknown>;
  refreshedAt: number;
};

const entries = new Map<string, Entry>();
const CAPACITY = 24;
const FRESH_MS = 1_000;
let transport: typeof fetch;
let epoch = -1;
let writeEpoch = -1;

export function clearScreenCache(): void {
  entries.clear();
}

function isAccessDenied(value: unknown): boolean {
  return (
    ((value instanceof Response || value instanceof ResponseError) &&
      (value.status === 401 ||
        value.status === 403 ||
        (value instanceof Response &&
          ["/sign-in", "/change-password"].includes(
            value.headers.get("location") ?? "",
          )))) ||
    (typeof value === "object" &&
      value !== null &&
      (("allowed" in value && value.allowed === false) ||
        ("screen" in value && value.screen === "refused")))
  );
}

export function cacheScreenLoader(
  loader: LoaderFunction,
  onRefresh: (url: URL, denied?: boolean) => void,
): LoaderFunction {
  return async (args) => {
    const currentTransport = apiTransport();
    const currentEpoch = apiAuthEpoch();
    const currentWriteEpoch = apiWriteEpoch();
    if (
      transport !== currentTransport ||
      epoch !== currentEpoch ||
      writeEpoch !== currentWriteEpoch
    ) {
      entries.clear();
      transport = currentTransport;
      epoch = currentEpoch;
      writeEpoch = currentWriteEpoch;
    }

    const url = new URL(args.request.url);
    const key = url.pathname + url.search;
    const entry = entries.get(key) ?? { refreshedAt: 0 };
    entries.delete(key);
    entries.set(key, entry);
    if (entries.size > CAPACITY) {
      const oldest = entries.keys().next().value;
      if (oldest !== undefined) entries.delete(oldest);
    }

    if (
      entry.pending === undefined &&
      Date.now() - entry.refreshedAt >= FRESH_MS
    ) {
      const hasCachedValue = entry.value !== undefined;
      const denyAccess = (value: unknown) => {
        if (!isAccessDenied(value) || entries.get(key) !== entry) return false;
        clearScreenCache();
        if (hasCachedValue) onRefresh(url, true);
        return true;
      };
      entry.pending = Promise.resolve()
        .then(() => loader(args))
        .then(
          (value: unknown) => {
            if (
              denyAccess(value) ||
              entries.get(key) !== entry ||
              apiAuthEpoch() !== currentEpoch ||
              apiWriteEpoch() !== currentWriteEpoch
            )
              return value;
            delete entry.pending;
            if (value instanceof Response) {
              entries.delete(key);
            } else {
              entry.value = value;
              entry.refreshedAt = Date.now();
            }
            if (hasCachedValue) onRefresh(url);
            return value;
          },
          (error: unknown) => {
            if (!denyAccess(error) && entries.get(key) === entry) {
              delete entry.pending;
              if (entry.value === undefined) entries.delete(key);
            }
            throw error;
          },
        );
      void entry.pending.catch(() => undefined);
    }

    return entry.value ?? entry.pending;
  };
}
