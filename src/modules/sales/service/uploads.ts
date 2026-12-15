import type { Env } from "../../platform/public.ts";
import {
  BodyTooLargeError,
  inlineDisposition,
  parseDeclaredLength,
  readBoundedBytes,
} from "../../platform/public.ts";
import { SalesError } from "../model/order.ts";
import {
  allowed,
  forbidden,
  json,
  mayOpen,
  mayOpenQuotations,
  sessionFor,
  unauthorized,
} from "./session.ts";
import { authorizeDesignFileRead } from "./design-ownership.ts";

const DESIGN_FILE_LIMIT_BYTES = 10 * 1024 * 1024;

const DESIGN_FILE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

const DESIGN_FILE_KEY_PATTERN =
  /^design-file-[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/;

const DESIGN_ACTION = "attach_or_replace_design_file" as const;

export function designFileKeyPattern(): RegExp {
  return DESIGN_FILE_KEY_PATTERN;
}

export function isDesignFileKey(value: string): boolean {
  return value.startsWith("design-file-");
}

function sniff(bytes: Uint8Array): string | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  )
    return "image/jpeg";
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  )
    return "image/png";
  if (bytes.length >= 12) {
    const riff = String.fromCharCode(
      bytes[0] ?? 0,
      bytes[1] ?? 0,
      bytes[2] ?? 0,
      bytes[3] ?? 0,
    );
    const webp = String.fromCharCode(
      bytes[8] ?? 0,
      bytes[9] ?? 0,
      bytes[10] ?? 0,
      bytes[11] ?? 0,
    );
    if (riff === "RIFF" && webp === "WEBP") return "image/webp";
  }
  if (bytes.length >= 5) {
    const pdf = String.fromCharCode(
      bytes[0] ?? 0,
      bytes[1] ?? 0,
      bytes[2] ?? 0,
      bytes[3] ?? 0,
      bytes[4] ?? 0,
    );
    if (pdf === "%PDF-") return "application/pdf";
  }
  return null;
}

export function designFileUrl(key: string): string {
  return `/api/sales/designs/${key}`;
}

export async function assertDesignFileStored(
  env: Env,
  key: string,
): Promise<void> {
  if (
    !DESIGN_FILE_KEY_PATTERN.test(key) ||
    (await env.MEDIA.head(key)) === null
  ) {
    throw new SalesError(
      "invalid_design_file",
      `${key} is not an uploaded design file`,
    );
  }
}

export async function resolveDesignFileKey(
  env: Env,
  value: string | null,
): Promise<string | null> {
  if (value === null || value.trim() === "") return null;
  const key = value.trim();
  if (!isDesignFileKey(key)) return key;
  await assertDesignFileStored(env, key);
  return key;
}

export async function uploadDesignFile(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowed(session, DESIGN_ACTION)) return forbidden();
  try {
    const declared = parseDeclaredLength(request);
    if (declared !== null && declared > DESIGN_FILE_LIMIT_BYTES) {
      throw new SalesError(
        "design_file_too_large",
        "a design file is at most 10 MiB",
      );
    }
    const bytes = await readUploadBytes(request, DESIGN_FILE_LIMIT_BYTES);
    if (bytes.byteLength === 0)
      throw new SalesError("invalid_design_file", "a design file is not empty");
    const type =
      (request.headers.get("content-type") ?? "")
        .split(";")[0]
        ?.trim()
        .toLowerCase() ?? "";
    const extension = DESIGN_FILE_TYPES[type];
    if (extension === undefined || sniff(bytes) !== type) {
      throw new SalesError(
        "invalid_design_file",
        "a design file is a PNG, JPG, WebP, or PDF file",
      );
    }
    const key = `design-file-${crypto.randomUUID()}.${extension}`;
    await env.MEDIA.put(key, bytes, {
      httpMetadata: { contentType: type },
      customMetadata: { uploadedBy: session.employeeId },
    });
    return json({ key, url: designFileUrl(key) }, 201);
  } catch (error) {
    if (error instanceof SalesError)
      return json({ error: error.code }, error.status);
    throw error;
  }
}

async function readUploadBytes(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array> {
  try {
    return await readBoundedBytes(request, maxBytes);
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      throw new SalesError(
        "design_file_too_large",
        "a design file is at most 10 MiB",
      );
    }
    throw error;
  }
}

export async function readDesignFile(
  env: Env,
  request: Request,
  key: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpen(session.role) && !mayOpenQuotations(session.role))
    return forbidden();
  if (!DESIGN_FILE_KEY_PATTERN.test(key))
    return json({ error: "invalid_design_file" }, 404);
  const object = await env.MEDIA.get(key);
  if (object === null) return json({ error: "invalid_design_file" }, 404);
  const decision = await authorizeDesignFileRead(
    env,
    session,
    key,
    object.customMetadata?.uploadedBy ?? null,
  );
  if (!decision.ok)
    return json({ error: "invalid_design_file" }, decision.status);
  return new Response(object.body, {
    status: 200,
    headers: {
      "content-type":
        object.httpMetadata?.contentType ?? "application/octet-stream",
      "cache-control": "private, max-age=31536000, immutable",
      "content-disposition": inlineDisposition(key),
      "x-content-type-options": "nosniff",
    },
  });
}
