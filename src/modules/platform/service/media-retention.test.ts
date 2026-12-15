import { describe, expect, it } from "vitest";

import type { Env } from "./auth.ts";
import {
  DESIGN_FILE_RETENTION_DAYS,
  MEDIA_RETENTION_DAYS_DEFAULT,
  MEDIA_RETENTION_DAYS_MIN,
  purgeExpiredMedia,
  resolveDesignRetentionDays,
  resolveRetentionDays,
} from "./media-retention.ts";

const DAY = 86400_000;

type StoredObject = { uploaded: Date };

function mockEnv(
  objects: Record<string, StoredObject>,
  deleted: string[],
  options?: { pageSize?: number; deleteBatches?: string[][] },
): Env {
  const pageSize = options?.pageSize ?? 2;
  return {
    MEDIA: {
      async list(listOptions?: { cursor?: string }) {
        const keys = Object.keys(objects).sort();
        const start =
          listOptions?.cursor === undefined ? 0 : Number(listOptions.cursor);
        const page = keys.slice(start, start + pageSize);
        const next = start + pageSize;
        return {
          objects: page.map((key) => ({
            key,
            uploaded: (objects[key] as StoredObject).uploaded,
          })),
          truncated: next < keys.length,
          cursor: next < keys.length ? String(next) : undefined,
        };
      },
      async delete(keys: string | string[]) {
        const list = Array.isArray(keys) ? keys : [keys];
        options?.deleteBatches?.push(list);
        deleted.push(...list);
      },
    },
  } as unknown as Env;
}

describe("resolveRetentionDays", () => {
  it("defaults to 730 days", () => {
    expect(resolveRetentionDays({} as Env)).toBe(MEDIA_RETENTION_DAYS_DEFAULT);
    expect(MEDIA_RETENTION_DAYS_DEFAULT).toBe(730);
  });

  it("enforces the 30-day safety floor", () => {
    expect(MEDIA_RETENTION_DAYS_MIN).toBe(30);
    expect(resolveRetentionDays({ MEDIA_RETENTION_DAYS: "7" } as Env)).toBe(30);
    expect(resolveRetentionDays({} as Env, 1)).toBe(30);
  });

  it("honours an explicit override above the floor", () => {
    expect(resolveRetentionDays({} as Env, 90)).toBe(90);
    expect(resolveRetentionDays({ MEDIA_RETENTION_DAYS: "365" } as Env)).toBe(
      365,
    );
  });
});

describe("resolveDesignRetentionDays", () => {
  it("keeps design files for 3 years", () => {
    expect(DESIGN_FILE_RETENTION_DAYS).toBe(1095);
    expect(resolveDesignRetentionDays({} as Env)).toBe(1095);
  });

  it("never drops below 3 years, even with a hostile configured window", () => {
    expect(
      resolveDesignRetentionDays({ MEDIA_RETENTION_DAYS: "7" } as Env),
    ).toBe(1095);
    expect(resolveDesignRetentionDays({} as Env, 1)).toBe(1095);
  });

  it("honours a longer explicit window above 3 years", () => {
    expect(resolveDesignRetentionDays({} as Env, 1500)).toBe(1500);
    expect(
      resolveDesignRetentionDays({ MEDIA_RETENTION_DAYS: "1500" } as Env),
    ).toBe(1500);
  });
});

describe("purgeExpiredMedia", () => {
  const now = new Date("2026-12-03T00:00:00.000Z").getTime();

  it("deletes objects older than the cutoff and keeps the rest", async () => {
    const deleted: string[] = [];
    const env = mockEnv(
      {
        "old-design": { uploaded: new Date(now - 800 * DAY) },
        "edge-design": { uploaded: new Date(now - 700 * DAY) },
        "new-photo": { uploaded: new Date(now - 10 * DAY) },
      },
      deleted,
    );
    const summary = await purgeExpiredMedia(env, { retentionDays: 730, now });
    expect(deleted).toEqual(["old-design"]);
    expect(summary).toMatchObject({
      checked: 3,
      deleted: 1,
      kept: 2,
      retentionDays: 730,
    });
  });

  it("pages through the whole bucket", async () => {
    const deleted: string[] = [];
    const objects: Record<string, StoredObject> = {};
    for (let index = 0; index < 5; index += 1) {
      objects[`old-${index}`] = { uploaded: new Date(now - 800 * DAY) };
    }
    const env = mockEnv(objects, deleted);
    const summary = await purgeExpiredMedia(env, { retentionDays: 730, now });
    expect(deleted.sort()).toEqual([
      "old-0",
      "old-1",
      "old-2",
      "old-3",
      "old-4",
    ]);
    expect(summary).toMatchObject({ checked: 5, deleted: 5, kept: 0 });
  });

  it("never wipes recent media even with a hostile configured window", async () => {
    const deleted: string[] = [];
    const env = mockEnv(
      { "fresh-photo": { uploaded: new Date(now - 10 * DAY) } },
      deleted,
    );
    const summary = await purgeExpiredMedia(env, { retentionDays: 1, now });
    expect(summary.retentionDays).toBe(30);
    expect(deleted).toEqual([]);
    expect(summary).toMatchObject({ checked: 1, deleted: 0, kept: 1 });
  });

  it("keeps design files under a hostile window while purging other expired media", async () => {
    const deleted: string[] = [];
    const env = mockEnv(
      {
        "design-file-11111111-1111-4111-8111-111111111111.png": {
          uploaded: new Date(now - 40 * DAY),
        },
        "return-photo-22222222-2222-4222-8222-222222222222.png": {
          uploaded: new Date(now - 40 * DAY),
        },
      },
      deleted,
    );
    const summary = await purgeExpiredMedia(env, { retentionDays: 1, now });
    expect(summary.retentionDays).toBe(30);
    expect(summary.designRetentionDays).toBe(1095);
    expect(deleted).toEqual([
      "return-photo-22222222-2222-4222-8222-222222222222.png",
    ]);
    expect(summary).toMatchObject({ checked: 2, deleted: 1, kept: 1 });
  });

  it("batches multiple expired objects per page into a single R2 delete call", async () => {
    const deleted: string[] = [];
    const deleteBatches: string[][] = [];
    const env = mockEnv(
      {
        "old-a": { uploaded: new Date(now - 800 * DAY) },
        "old-b": { uploaded: new Date(now - 750 * DAY) },
        "old-c": { uploaded: new Date(now - 740 * DAY) },
        "fresh-a": { uploaded: new Date(now - 10 * DAY) },
      },
      deleted,
      { pageSize: 10, deleteBatches },
    );
    const summary = await purgeExpiredMedia(env, { retentionDays: 730, now });
    expect(deleteBatches).toEqual([["old-a", "old-b", "old-c"]]);
    expect(deleted).toEqual(["old-a", "old-b", "old-c"]);
    expect(summary).toMatchObject({ checked: 4, deleted: 3, kept: 1 });
  });

  it("chunks batched deletes at 1,000 keys per R2 delete call", async () => {
    const deleted: string[] = [];
    const deleteBatches: string[][] = [];
    const objects: Record<string, StoredObject> = {};
    for (let index = 0; index < 1005; index += 1) {
      objects[`old-${String(index).padStart(4, "0")}`] = {
        uploaded: new Date(now - 800 * DAY),
      };
    }
    const env = mockEnv(objects, deleted, { pageSize: 2000, deleteBatches });
    const summary = await purgeExpiredMedia(env, { retentionDays: 730, now });
    expect(deleteBatches.map((batch) => batch.length)).toEqual([1000, 5]);
    expect(deleted).toHaveLength(1005);
    expect(summary).toMatchObject({ checked: 1005, deleted: 1005, kept: 0 });
  });
});
