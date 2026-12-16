import { jsonResponse } from "../route.ts";
import {
  buildClientErrorLog,
  parseClientErrorReport,
  resolveRequestId,
} from "../model/error-log.ts";
import { parseDeclaredLength, readBoundedBytes } from "./uploads.ts";

const MAX_CLIENT_BODY_BYTES = 8192;

function ok(): Response {
  return jsonResponse({ ok: true }, 200);
}

export async function handleClientError(request: Request): Promise<Response> {
  const declared = parseDeclaredLength(request);
  if (declared !== null && declared > MAX_CLIENT_BODY_BYTES) return ok();
  let text: string;
  try {
    const bytes = await readBoundedBytes(request, MAX_CLIENT_BODY_BYTES);
    text = new TextDecoder().decode(bytes);
  } catch {
    return ok();
  }
  if (text.trim() === "") return ok();
  let body: unknown = null;
  try {
    body = JSON.parse(text) as unknown;
  } catch {
    return ok();
  }
  const report = parseClientErrorReport(body);
  if (report === null) return ok();
  console.error(
    JSON.stringify(
      buildClientErrorLog({ report, requestId: resolveRequestId(request) }),
    ),
  );
  return ok();
}
