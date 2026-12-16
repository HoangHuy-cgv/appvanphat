import { apiFetch } from "./read-json.ts";

export type ClientErrorInfo = {
  message: string;
  stack?: string;
  path?: string;
};

const MAX_REPORTS_PER_LOAD = 5;

let sentCount = 0;

export function resetClientErrorBudget(): void {
  sentCount = 0;
}

export async function reportClientError(info: ClientErrorInfo): Promise<void> {
  try {
    if (sentCount >= MAX_REPORTS_PER_LOAD) return;
    sentCount += 1;
    const message = info.message.slice(0, 500);
    if (message.trim() === "") return;
    await apiFetch("/api/client-errors", {
      method: "POST",
      json: {
        message,
        ...(info.stack === undefined
          ? {}
          : { stack: info.stack.slice(0, 2000) }),
        path:
          info.path ??
          (typeof window === "undefined" ? "/" : window.location.pathname),
      },
      keepalive: true,
    }).catch(() => null);
  } catch {
    return;
  }
}
