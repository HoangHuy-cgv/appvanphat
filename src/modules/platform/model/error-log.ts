import { isRecord } from "./record.ts";

export type ErrorSource = "server" | "client";

export type StructuredErrorLog = {
  level: "error";
  source: ErrorSource;
  timestamp: string;
  requestId: string;
  method: string;
  path: string;
  status: number;
  name: string;
  code: string;
  message: string;
  stack?: string;
};

export type ClientErrorReport = {
  message: string;
  stack?: string;
  path: string;
};

const MAX_MESSAGE_LENGTH = 500;
const MAX_STACK_LENGTH = 2000;
const MAX_PATH_LENGTH = 200;

const SECRET_PAIR_PATTERN =
  /(password|passwd|secret|api[-_]?key|token|auth[-_]?token|access[-_]?token|refresh[-_]?token|authorization|cookie|set-cookie|session|phone|email)(\s*[:=]\s*)(?:Bearer\s+|Basic\s+)?("[^"]*"|'[^']*'|[^\s,};&)]+)/gi;

const BEARER_PATTERN = /\b(Bearer\s+)[^\s"'};,]+/gi;

const CODE_PATTERN = /^[a-z][a-z0-9_]{2,}$/;

export function redactSecrets(value: string): string {
  return value
    .replace(SECRET_PAIR_PATTERN, "$1$2[redacted]")
    .replace(BEARER_PATTERN, "$1[redacted]");
}

export function truncateText(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength)}…(truncated)`;
}

function errorNameOf(error: unknown): string {
  if (isRecord(error)) {
    const name = error.name;
    if (typeof name === "string" && name.trim() !== "") return name;
  }
  return "UnknownError";
}

function errorCodeOf(error: unknown): string {
  if (isRecord(error)) {
    const code = error.code;
    if (typeof code === "string" && CODE_PATTERN.test(code)) return code;
  }
  return "internal_error";
}

function errorMessageOf(error: unknown): string {
  if (isRecord(error)) {
    const message = error.message;
    if (typeof message === "string" && message !== "") return message;
  }
  return String(error);
}

function errorStackOf(error: unknown): string | undefined {
  if (isRecord(error)) {
    const stack = error.stack;
    if (typeof stack === "string" && stack.trim() !== "") return stack;
  }
  return undefined;
}

export function buildServerErrorLog(input: {
  method: string;
  path: string;
  requestId: string;
  status: number;
  error: unknown;
  timestamp?: string;
}): StructuredErrorLog {
  const stack = errorStackOf(input.error);
  return {
    level: "error",
    source: "server",
    timestamp: input.timestamp ?? new Date().toISOString(),
    requestId: input.requestId,
    method: input.method,
    path: truncateText(input.path, MAX_PATH_LENGTH),
    status: input.status,
    name: errorNameOf(input.error),
    code: errorCodeOf(input.error),
    message: truncateText(
      redactSecrets(errorMessageOf(input.error)),
      MAX_MESSAGE_LENGTH,
    ),
    ...(stack === undefined
      ? {}
      : { stack: truncateText(redactSecrets(stack), MAX_STACK_LENGTH) }),
  };
}

function reportPathOf(value: unknown): string {
  if (typeof value !== "string" || value.trim() === "") return "/";
  try {
    const parsed = new URL(value, "http://localhost");
    return truncateText(parsed.pathname, MAX_PATH_LENGTH);
  } catch {
    return "/";
  }
}

export function parseClientErrorReport(
  body: unknown,
): ClientErrorReport | null {
  if (!isRecord(body)) {
    return null;
  }
  const candidate = body;
  if (
    typeof candidate.message !== "string" ||
    candidate.message.trim() === ""
  ) {
    return null;
  }
  const report: ClientErrorReport = {
    message: truncateText(redactSecrets(candidate.message), MAX_MESSAGE_LENGTH),
    path: reportPathOf(
      typeof candidate.path === "string"
        ? candidate.path
        : typeof candidate.url === "string"
          ? candidate.url
          : "/",
    ),
  };
  if (typeof candidate.stack === "string" && candidate.stack.trim() !== "") {
    report.stack = truncateText(
      redactSecrets(candidate.stack),
      MAX_STACK_LENGTH,
    );
  }
  return report;
}

export function buildClientErrorLog(input: {
  report: ClientErrorReport;
  requestId: string;
  timestamp?: string;
}): StructuredErrorLog {
  return {
    level: "error",
    source: "client",
    timestamp: input.timestamp ?? new Date().toISOString(),
    requestId: input.requestId,
    method: "POST",
    path: input.report.path,
    status: 500,
    name: "ClientError",
    code: "client_error",
    message: input.report.message,
    ...(input.report.stack === undefined ? {} : { stack: input.report.stack }),
  };
}

const MAX_REQUEST_ID_LENGTH = 100;

export function resolveRequestId(request: Request): string {
  const incoming = request.headers.get("x-request-id")?.trim();
  if (incoming) return incoming.slice(0, MAX_REQUEST_ID_LENGTH);
  try {
    return crypto.randomUUID();
  } catch {
    return String(Date.now());
  }
}
