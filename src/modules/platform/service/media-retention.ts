import type { Env } from "./auth.ts";

export const MEDIA_RETENTION_DAYS_DEFAULT = 730;

export const MEDIA_RETENTION_DAYS_MIN = 30;

export const DESIGN_FILE_RETENTION_DAYS = 1095;

const DESIGN_FILE_KEY_PREFIX = "design-file-";
const R2_DELETE_BATCH_SIZE = 1000;

export function isDesignFileKey(value: string): boolean {
  return value.startsWith(DESIGN_FILE_KEY_PREFIX);
}

export type RetentionSummary = {
  retentionDays: number;
  designRetentionDays: number;
  cutoff: string;
  designCutoff: string;
  checked: number;
  deleted: number;
  kept: number;
};

export function resolveRetentionDays(env: Env, override?: number): number {
  const fromEnv =
    env.MEDIA_RETENTION_DAYS === undefined
      ? Number.NaN
      : Number(env.MEDIA_RETENTION_DAYS);
  const wanted = override ?? fromEnv;
  const days = Number.isFinite(wanted)
    ? Math.floor(wanted)
    : MEDIA_RETENTION_DAYS_DEFAULT;
  return Math.max(MEDIA_RETENTION_DAYS_MIN, days);
}

export function resolveDesignRetentionDays(
  env: Env,
  override?: number,
): number {
  return Math.max(
    DESIGN_FILE_RETENTION_DAYS,
    resolveRetentionDays(env, override),
  );
}

export async function purgeExpiredMedia(
  env: Env,
  options?: { retentionDays?: number; now?: number },
): Promise<RetentionSummary> {
  const retentionDays = resolveRetentionDays(env, options?.retentionDays);
  const designRetentionDays = resolveDesignRetentionDays(
    env,
    options?.retentionDays,
  );
  const now = options?.now ?? Date.now();
  const cutoff = now - retentionDays * 86400_000;
  const designCutoff = now - designRetentionDays * 86400_000;
  let checked = 0;
  let deleted = 0;
  let kept = 0;
  let cursor: string | undefined;
  for (;;) {
    const page = await env.MEDIA.list(
      cursor === undefined ? undefined : { cursor },
    );
    const expiredKeys: string[] = [];
    for (const object of page.objects) {
      checked += 1;
      const expired =
        object.uploaded.getTime() <
        (isDesignFileKey(object.key) ? designCutoff : cutoff);
      if (expired) {
        expiredKeys.push(object.key);
      } else {
        kept += 1;
      }
    }
    for (
      let index = 0;
      index < expiredKeys.length;
      index += R2_DELETE_BATCH_SIZE
    ) {
      const chunk = expiredKeys.slice(index, index + R2_DELETE_BATCH_SIZE);
      await env.MEDIA.delete(chunk);
      deleted += chunk.length;
    }
    if (page.truncated !== true || page.cursor === undefined) break;
    cursor = page.cursor;
  }
  return {
    retentionDays,
    designRetentionDays,
    cutoff: new Date(cutoff).toISOString(),
    designCutoff: new Date(designCutoff).toISOString(),
    checked,
    deleted,
    kept,
  };
}
