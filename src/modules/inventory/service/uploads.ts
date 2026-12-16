import type { Env } from "../../platform/public.ts";
import {
  BodyTooLargeError,
  inlineDisposition,
  parseDeclaredLength,
  readBoundedBytes,
} from "../../platform/public.ts";
import {
  findDeliveryByPhotoKey,
  isDeliveryPhotoKey,
  scopedBundle,
} from "../../sales/public.ts";
import { SupplyError } from "../../supply/public.ts";
import { allowed, json, withSession } from "./session.ts";

const PHOTO_LIMIT_BYTES = 5 * 1024 * 1024;

const PHOTO_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function photoUrl(key: string): string {
  return `/api/inventory/photos/${encodeURIComponent(key)}`;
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
  return null;
}

async function readUploadBytes(request: Request): Promise<Uint8Array> {
  try {
    return await readBoundedBytes(request, PHOTO_LIMIT_BYTES);
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      throw new SupplyError(
        "photo_too_large",
        "a delivery photo is at most 5 MiB",
      );
    }
    throw error;
  }
}

export function uploadDeliveryPhoto(
  env: Env,
  request: Request,
): Promise<Response> {
  return withSession(env, request, { screen: false }, async (session) => {
    if (!allowed(session, "draft_delivery_note_with_one_photo")) {
      return json({ error: "no_permission" }, 403);
    }
    const declared = parseDeclaredLength(request);
    if (declared !== null && declared > PHOTO_LIMIT_BYTES) {
      throw new SupplyError(
        "photo_too_large",
        "a delivery photo is at most 5 MiB",
      );
    }
    const bytes = await readUploadBytes(request);
    const type =
      (request.headers.get("content-type") ?? "")
        .split(";")[0]
        ?.trim()
        .toLowerCase() ?? "";
    const extension = PHOTO_TYPES[type];
    if (
      extension === undefined ||
      bytes.byteLength === 0 ||
      sniff(bytes) !== type
    ) {
      throw new SupplyError(
        "invalid_photo",
        "a delivery photo is a JPEG, PNG, or WebP image",
      );
    }
    const key = `delivery-photo-${crypto.randomUUID()}.${extension}`;
    await env.MEDIA.put(key, bytes, {
      httpMetadata: { contentType: type },
      customMetadata: { uploadedBy: session.employeeId },
    });
    return json({ key, url: photoUrl(key) }, 201);
  });
}

export function readDeliveryPhoto(
  env: Env,
  request: Request,
  key: string,
): Promise<Response> {
  return withSession(env, request, { screen: false }, async (session) => {
    if (!allowed(session, "draft_delivery_note_with_one_photo")) {
      return json({ error: "no_permission" }, 403);
    }
    if (!isDeliveryPhotoKey(key))
      return json({ error: "missing_proof_photo" }, 404);
    const object = await env.MEDIA.get(key);
    if (object === null) return json({ error: "missing_proof_photo" }, 404);
    const linked = await findDeliveryByPhotoKey(env, key);
    if (linked === null) {
      const uploadedBy = object.customMetadata?.uploadedBy ?? null;
      if (uploadedBy === null || uploadedBy !== session.employeeId) {
        return json({ error: "missing_proof_photo" }, 404);
      }
    } else if (
      linked.photoUploadedBy !== session.employeeId &&
      linked.createdBy !== session.employeeId
    ) {
      const scoped = await scopedBundle(env, session, linked.salesOrderId);
      if (scoped.kind !== "ok")
        return json({ error: "missing_proof_photo" }, 404);
    }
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
  });
}
