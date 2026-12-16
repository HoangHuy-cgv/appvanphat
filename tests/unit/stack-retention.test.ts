import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import type { Env } from "../../src/modules/platform/public.ts";
import {
  DESIGN_FILE_RETENTION_DAYS,
  MEDIA_RETENTION_DAYS_DEFAULT,
  MEDIA_RETENTION_DAYS_MIN,
  purgeExpiredMedia,
} from "../../src/modules/platform/public.ts";

const root = path.resolve(import.meta.dirname, "..", "..");
const DAY = 86400_000;
const now = new Date("2026-12-08T00:00:00.000Z").getTime();

function mockEnv(
  objects: Array<{ key: string; ageDays: number }>,
  deleted: string[],
): Env {
  return {
    MEDIA: {
      async list() {
        return {
          objects: objects.map(({ key, ageDays }) => ({
            key,
            uploaded: new Date(now - ageDays * DAY),
          })),
          truncated: false,
          cursor: undefined,
        };
      },
      async delete(keys: string | string[]) {
        deleted.push(...(Array.isArray(keys) ? keys : [keys]));
      },
    },
  } as unknown as Env;
}

describe("stack retention docs", () => {
  it("runs the sweep weekly, not nightly", () => {
    const config = readFileSync(
      path.join(root, "cloudflare.config.ts"),
      "utf8",
    );
    expect(config).toContain('schedule: "0 3 * * 1"');
  });

  it("pins the retention windows the stack doc names", () => {
    expect(MEDIA_RETENTION_DAYS_DEFAULT).toBe(730);
    expect(MEDIA_RETENTION_DAYS_MIN).toBe(30);
    expect(DESIGN_FILE_RETENTION_DAYS).toBe(1095);
  });

  it("keeps design files younger than 3 years while purging other expired media", async () => {
    const deleted: string[] = [];
    const summary = await purgeExpiredMedia(
      mockEnv(
        [
          {
            key: "delivery-photo-11111111-1111-4111-8111-111111111111.png",
            ageDays: 800,
          },
          {
            key: "design-file-22222222-2222-4222-8222-222222222222.pdf",
            ageDays: 800,
          },
          {
            key: "delivery-photo-33333333-3333-4333-8333-333333333333.png",
            ageDays: 10,
          },
        ],
        deleted,
      ),
      { now },
    );
    expect(deleted).toEqual([
      "delivery-photo-11111111-1111-4111-8111-111111111111.png",
    ]);
    expect(summary).toMatchObject({
      checked: 3,
      deleted: 1,
      kept: 2,
      retentionDays: 730,
      designRetentionDays: 1095,
    });
  });

  it("purges design files only once older than 3 years", async () => {
    const deleted: string[] = [];
    const summary = await purgeExpiredMedia(
      mockEnv(
        [
          {
            key: "design-file-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png",
            ageDays: 1095,
          },
          {
            key: "design-file-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.png",
            ageDays: 1096,
          },
          {
            key: "delivery-photo-cccccccc-cccc-4ccc-8ccc-cccccccccccc.png",
            ageDays: 731,
          },
          {
            key: "delivery-photo-dddddddd-dddd-4ddd-8ddd-dddddddddddd.png",
            ageDays: 730,
          },
        ],
        deleted,
      ),
      { now },
    );
    expect(deleted.sort()).toEqual([
      "delivery-photo-cccccccc-cccc-4ccc-8ccc-cccccccccccc.png",
      "design-file-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.png",
    ]);
    expect(summary).toMatchObject({ checked: 4, deleted: 2, kept: 2 });
  });
});
