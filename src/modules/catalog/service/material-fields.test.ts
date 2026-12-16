import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role } | null,
}));

vi.mock("./session.ts", async () => {
  const actual =
    await vi.importActual<typeof import("./session.ts")>("./session.ts");
  return {
    ...actual,
    sessionFor: async () => holders.session,
  };
});

import {
  createMaterialMaster,
  listMaterialMaster,
  materialHistory,
  updateMaterialMaster,
} from "./material.ts";

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
  };
}

function openDatabase(): { db: DatabaseSync; env: Env } {
  const { db, env } = freshDatabase("v3-material-fields-");
  db.exec("pragma foreign_keys = on");
  return { db, env };
}

function post(body: unknown): Request {
  const payload =
    typeof body === "object" &&
    body !== null &&
    "name" in body &&
    typeof body.name === "string" &&
    !("fullName" in body)
      ? { ...body, fullName: body.name }
      : body;
  return new Request("http://local/api/catalog/materials", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

function patch(id: string, body: unknown): Request {
  return new Request(`http://local/api/catalog/materials/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function get(url: string): Request {
  return new Request(url, { method: "GET" });
}

type MaterialBody = {
  id: string;
  code: string;
  name: string;
  fullName: string | null;
  group: string;
  spec: string | null;
  unit: string | null;
  widthMm: number | null;
  thicknessMic: number | null;
  kind: string | null;
  packKg: number | null;
  mixNote: string | null;
  sizeMm: number | null;
  colour: string | null;
  lengthMm: number | null;
  heightMm: number | null;
  ply: number | null;
};

async function readError(response: Response): Promise<string> {
  const payload = (await response.json()) as { error?: string };
  return payload.error ?? "";
}

describe("material detail fields", () => {
  let env: Env;

  beforeEach(() => {
    holders.session = null;
    env = openDatabase().env;
  });

  it("stores and returns the three fields on create and list", async () => {
    signIn("accountant");
    const created = await createMaterialMaster(
      env,
      post({ name: "Màng PET", group: "film", spec: "khổ 560", unit: "roll" }),
    );
    expect(created.status).toBe(201);
    const body = (await created.json()) as { material: MaterialBody };
    expect(body.material.code).toMatch(/^NVL-\d{5}$/);
    expect(body.material.group).toBe("film");
    expect(body.material.spec).toBe("khổ 560");
    expect(body.material.unit).toBe("roll");

    const listed = await listMaterialMaster(
      env,
      get("http://local/api/catalog/materials"),
    );
    expect(listed.status).toBe(200);
    const listedBody = (await listed.json()) as { materials: MaterialBody[] };
    expect(listedBody.materials).toEqual([body.material]);
  });

  it("refuses a create without a group and stores empty spec/unit as no value", async () => {
    signIn("accountant");
    for (const attempt of [
      { body: { name: "Thiếu nhóm" }, error: "invalid_material_group" },
      {
        body: { name: "Nhóm rỗng", group: "" },
        error: "invalid_material_group",
      },
      {
        body: { name: "Nhóm trắng", group: "   " },
        error: "invalid_material_group",
      },
      {
        body: { name: "Sai nhóm", group: "fabric" },
        error: "invalid_material_group",
      },
      {
        body: { name: "Sai quy cách", group: "film", spec: "s".repeat(201) },
        error: "invalid_material_spec",
      },
      {
        body: { name: "Sai đơn vị", group: "film", unit: "box" },
        error: "invalid_material_unit",
      },
    ]) {
      const refused = await createMaterialMaster(env, post(attempt.body));
      expect(refused.status).toBe(400);
      expect(await readError(refused)).toBe(attempt.error);
    }

    const created = await createMaterialMaster(
      env,
      post({ name: "Màng PET", group: "film" }),
    );
    expect(created.status).toBe(201);
    const body = (await created.json()) as { material: MaterialBody };
    expect(body.material.code).toBe("NVL-00001");
    expect(body.material.group).toBe("film");
    expect(body.material.spec).toBeNull();
    expect(body.material.unit).toBeNull();

    const next = await createMaterialMaster(
      env,
      post({ name: "Keo dán", group: "chemical", kind: "adhesive" }),
    );
    expect(next.status).toBe(201);
    const nextBody = (await next.json()) as { material: MaterialBody };
    expect(nextBody.material.code).toBe("NVL-00002");
  });

  it("writes one change-log row per changed field on edit", async () => {
    signIn("accountant");
    const created = await createMaterialMaster(
      env,
      post({ name: "Màng PET", group: "film" }),
    );
    const body = (await created.json()) as { material: MaterialBody };

    const updated = await updateMaterialMaster(
      env,
      patch(body.material.id, {
        name: "Màng PET",
        group: "film",
        spec: "khổ 560",
        unit: "roll",
      }),
      body.material.id,
    );
    expect(updated.status).toBe(200);
    const updatedBody = (await updated.json()) as {
      material: MaterialBody;
      changed: number;
    };
    expect(updatedBody.changed).toBe(2);
    expect(updatedBody.material.group).toBe("film");

    const history = await materialHistory(
      env,
      get(`http://local/api/catalog/materials/${body.material.id}/history`),
      body.material.id,
    );
    expect(history.status).toBe(200);
    const historyBody = (await history.json()) as {
      history: { field: string; before: string | null; after: string | null }[];
    };
    expect(
      historyBody.history
        .map((row) => ({
          field: row.field,
          before: row.before,
          after: row.after,
        }))
        .sort((a, b) => (a.field < b.field ? -1 : 1)),
    ).toEqual([
      { field: "spec", before: null, after: "khổ 560" },
      { field: "unit", before: null, after: "roll" },
    ]);
  });

  it("refuses an update that clears the group", async () => {
    signIn("accountant");
    const created = await createMaterialMaster(
      env,
      post({ name: "Màng PET", group: "film", unit: "roll" }),
    );
    const body = (await created.json()) as { material: MaterialBody };

    for (const group of ["", "   ", null]) {
      const refused = await updateMaterialMaster(
        env,
        patch(body.material.id, {
          name: "Màng PET",
          group,
          unit: "roll",
        }),
        body.material.id,
      );
      expect(refused.status).toBe(400);
      expect(await readError(refused)).toBe("invalid_material_group");
    }

    const kept = await updateMaterialMaster(
      env,
      patch(body.material.id, {
        name: "Màng PET",
        group: "film",
        unit: "roll",
      }),
      body.material.id,
    );
    expect(kept.status).toBe(200);
  });

  it("keeps structured attributes when the screen posts only name, group, spec, and unit", async () => {
    signIn("accountant");
    const created = await createMaterialMaster(
      env,
      post({
        name: "PE K460 60mic",
        group: "film",
        spec: "K460 60mic",
        unit: "roll",
        widthMm: 460,
        thicknessMic: 60,
      }),
    );
    const body = (await created.json()) as { material: MaterialBody };

    const same = await updateMaterialMaster(
      env,
      patch(body.material.id, {
        name: "PE K460 60mic",
        group: "film",
        spec: "K460 60mic",
        unit: "roll",
      }),
      body.material.id,
    );
    const sameBody = (await same.json()) as {
      material: MaterialBody;
      changed: number;
    };
    expect(sameBody.changed).toBe(0);
    expect(sameBody.material.widthMm).toBe(460);
    expect(sameBody.material.thicknessMic).toBe(60);

    const regrouped = await updateMaterialMaster(
      env,
      patch(body.material.id, {
        name: "PE K460 60mic",
        group: "scrap",
        spec: "K460 60mic",
        unit: "kg",
      }),
      body.material.id,
    );
    expect(regrouped.status).toBe(200);
    const regroupedBody = (await regrouped.json()) as {
      material: MaterialBody;
    };
    expect(regroupedBody.material.widthMm).toBeNull();
    expect(regroupedBody.material.thicknessMic).toBeNull();
  });

  it("stores structured film attributes and records history with snake_case fields", async () => {
    signIn("accountant");
    const created = await createMaterialMaster(
      env,
      post({
        name: "Màng PET",
        group: "film",
        spec: "khổ 560",
        unit: "roll",
        widthMm: 560,
        thicknessMic: 12,
      }),
    );
    expect(created.status).toBe(201);
    const body = (await created.json()) as { material: MaterialBody };
    expect(body.material.widthMm).toBe(560);
    expect(body.material.thicknessMic).toBe(12);

    const updated = await updateMaterialMaster(
      env,
      patch(body.material.id, {
        name: "Màng PET",
        group: "film",
        spec: "khổ 560",
        unit: "roll",
        widthMm: 580,
        thicknessMic: 12,
      }),
      body.material.id,
    );
    const updatedBody = (await updated.json()) as { changed: number };
    expect(updatedBody.changed).toBe(1);

    const history = await materialHistory(
      env,
      get(`http://local/api/catalog/materials/${body.material.id}/history`),
      body.material.id,
    );
    const historyBody = (await history.json()) as {
      history: { field: string; before: string | null; after: string | null }[];
    };
    expect(
      historyBody.history.map((row) => ({
        field: row.field,
        before: row.before,
        after: row.after,
      })),
    ).toContainEqual({
      field: "width_mm",
      before: "560",
      after: "580",
    });
  });

  it("refuses structured attributes outside the material group", async () => {
    signIn("accountant");
    const refused = await createMaterialMaster(
      env,
      post({ name: "Keo", group: "chemical", kind: "adhesive", widthMm: 10 }),
    );
    expect(refused.status).toBe(400);
    expect(await readError(refused)).toBe("invalid_material_attr");
  });

  it("keeps duplicate_name whole on a clashing rename", async () => {
    signIn("accountant");
    await createMaterialMaster(env, post({ name: "Màng PET", group: "film" }));
    const second = await createMaterialMaster(
      env,
      post({ name: "Keo dán", group: "chemical", kind: "adhesive" }),
    );
    const secondBody = (await second.json()) as { material: MaterialBody };

    const clash = await updateMaterialMaster(
      env,
      patch(secondBody.material.id, {
        name: "màng  pet",
        group: "chemical",
        spec: null,
        unit: null,
      }),
      secondBody.material.id,
    );
    expect(clash.status).toBe(409);
    expect(await readError(clash)).toBe("duplicate_name");
  });

  it("refuses an id that names no material", async () => {
    const { env } = openDatabase();
    signIn("accountant");
    const edited = await updateMaterialMaster(
      env,
      patch("material-missing", { name: "Không có" }),
      "material-missing",
    );
    expect(edited.status).toBe(404);
    expect(await readError(edited)).toBe("material_not_found");
  });
});

describe("optimistic locking on material edits", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    holders.session = null;
    const opened = openDatabase();
    db = opened.db;
    env = opened.env;
  });

  it("accepts a fresh token, rejects a stale token with 409, and lets an omitted token through", async () => {
    signIn("accountant");
    const created = await createMaterialMaster(
      env,
      post({ name: "Màng PET", group: "film" }),
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { material: MaterialBody };
    const materialId = createdBody.material.id;
    const fresh = new Date(
      (
        db
          .prepare("select updated_at as updatedAt from material where id = ?")
          .get(materialId) as { updatedAt: number }
      ).updatedAt * 1000,
    ).toISOString();

    const saved = await updateMaterialMaster(
      env,
      patch(materialId, { name: "Màng PET mới", updatedAt: fresh }),
      materialId,
    );
    expect(saved.status).toBe(200);

    db.prepare("update material set updated_at = ? where id = ?").run(
      Date.parse(fresh) / 1000 + 60,
      materialId,
    );
    const stale = await updateMaterialMaster(
      env,
      patch(materialId, { name: "Tên cũ", updatedAt: fresh }),
      materialId,
    );
    expect(stale.status).toBe(409);
    expect(await readError(stale)).toBe("concurrent_edit");

    const legacy = await updateMaterialMaster(
      env,
      patch(materialId, { name: "Tên không token" }),
      materialId,
    );
    expect(legacy.status).toBe(200);
  });
});
