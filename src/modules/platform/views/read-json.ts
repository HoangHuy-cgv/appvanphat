type ApiRequestInit = Omit<RequestInit, "body"> & {
  body?: BodyInit | null;
  json?: unknown;
};

let authEpoch = 0;
let writeEpoch = 0;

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
    if (response.status === 401 || response.status === 409) authEpoch += 1;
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
