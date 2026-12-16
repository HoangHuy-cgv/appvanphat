type ApiRequestInit = Omit<RequestInit, "body"> & {
  body?: BodyInit | null;
  json?: unknown;
};

let authEpoch = 0;
let sessionEpoch = 0;
let writeEpoch = 0;
const SESSION_EVENT_KEY = "v3:session-change";
type SessionChange = "signed-in" | "signed-out";
const authListeners = new Set<(change: SessionChange) => void>();

function invalidateApiAuth(): void {
  sessionEpoch += 1;
  authEpoch += 1;
}

export function watchApiAuth(
  onInvalid: (change: SessionChange) => void,
): () => void {
  authListeners.add(onInvalid);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== SESSION_EVENT_KEY) return;
    const change = event.newValue?.split(":")[0];
    if (change !== "signed-in" && change !== "signed-out") return;
    invalidateApiAuth();
    onInvalid(change);
  };
  window.addEventListener("storage", onStorage);
  return () => {
    authListeners.delete(onInvalid);
    window.removeEventListener("storage", onStorage);
  };
}

function publishSessionChange(change: SessionChange): void {
  invalidateApiAuth();
  try {
    window.localStorage.setItem(
      SESSION_EVENT_KEY,
      change + ":" + crypto.randomUUID(),
    );
  } catch {
    // Browsers can deny localStorage access when site storage is disabled.
  }
}

export function notifyApiSignOut(): void {
  publishSessionChange("signed-out");
  for (const listener of authListeners) listener("signed-out");
}

export function apiWriteEpoch(): number {
  return writeEpoch;
}

export function apiAuthEpoch(): number {
  return authEpoch;
}

export function apiTransport(): typeof fetch {
  return fetch;
}

export function apiFetch(
  input: string,
  init: ApiRequestInit = {},
): Promise<Response> {
  const { json, headers, body, ...rest } = init;
  const resolvedHeaders =
    json !== undefined
      ? { "content-type": "application/json", ...headers }
      : headers;
  const requestEpoch = sessionEpoch;
  return fetch(input, {
    credentials: "include",
    ...rest,
    ...(resolvedHeaders === undefined ? {} : { headers: resolvedHeaders }),
    ...(json !== undefined
      ? { body: JSON.stringify(json) }
      : body === undefined
        ? {}
        : { body }),
  }).then((response) => {
    if (input === "/api/auth/sign-in/phone-number") {
      if (response.ok) publishSessionChange("signed-in");
    } else if (response.status === 401 && sessionEpoch === requestEpoch) {
      notifyApiSignOut();
    }
    if (response.status === 409) authEpoch += 1;
    if (
      rest.method !== undefined &&
      !["GET", "HEAD"].includes(rest.method.toUpperCase())
    )
      writeEpoch += 1;
    return response;
  });
}

export class ResponseError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`the request failed with status ${String(status)}`);
    this.name = "ResponseError";
    this.status = status;
  }
}

export async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw new ResponseError(response.status);
  return (await response.json()) as T;
}

export async function tryReadJson<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}
