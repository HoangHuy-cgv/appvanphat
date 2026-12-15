import { redirect } from "react-router";

import type { Me } from "./me.ts";
import {
  apiAuthEpoch,
  apiFetch,
  apiTransport,
  readJson,
} from "../../platform/public.ts";

type MeEntry = {
  transport: typeof fetch;
  epoch: number;
  promise: Promise<Me>;
};

let entry: MeEntry | null = null;

export function clearMeCache(): void {
  entry = null;
}

export function readMe(): Promise<Me> {
  const transport = apiTransport();
  const epoch = apiAuthEpoch();
  if (
    entry === null ||
    entry.transport !== transport ||
    entry.epoch !== epoch
  ) {
    const promise = fetchMe();
    entry = { transport, epoch, promise };
    promise.catch(() => {
      if (entry?.promise === promise) entry = null;
    });
  }
  return entry.promise;
}

async function fetchMe(): Promise<Me> {
  const response = await apiFetch("/api/access/me");
  if (response.status === 401) throw redirect("/sign-in");
  if (response.status === 409) throw redirect("/change-password");
  if (!response.ok) throw new Response(null, { status: response.status });
  return readJson<Me>(response);
}
