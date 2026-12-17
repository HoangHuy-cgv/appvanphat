import { and, asc, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import type { ActionCode } from "../../access/public.ts";
import {
  isInputError,
  allocateCode,
  isRecord,
  listChanges,
  recordChange,
  recordFields,
  staleEditResponse,
  type ChangeRecord,
  type Env,
} from "../../platform/public.ts";
import { isNameKeyConflict, nameKey } from "../model/name.ts";
import { externalName, shortName } from "../model/naming.ts";
import {
  MATERIAL_ATTRIBUTE_KEYS,
  MaterialError,
  materialChanges,
  parseMaterialInput,
  type MaterialInput,
  type MaterialRow,
} from "../model/material.ts";
import { material } from "../schema.ts";
import { updatedAtOf } from "./products.ts";
import {
  allowed,
  forbidden,
  json,
  mayManageCatalog,
  readJson,
  sessionFor,
  unauthorized,
} from "./session.ts";

const ENTITY = "material";
const CREATE_ACTION: ActionCode =
  "create_or_edit_partner_supplier_role_or_material";

function dbFor(env: Env) {
  return drizzle(env.DB, { schema: { material } });
}

function toRow(row: typeof material.$inferSelect): MaterialRow {
  return {
    id: row.id,
    code: row.code,
    name: shortName(row.name, row.fullName),
    fullName: externalName(row.fullName, "") || null,
    group: row.materialGroup,
    spec: row.materialSpec,
    unit: row.materialUnit,
    widthMm: row.widthMm,
    thicknessMic: row.thicknessMic,
    isOffcut: row.isOffcut,
    kind: row.kind,
    packKg: row.packKg,
    mixNote: row.mixNote,
    sizeMm: row.sizeMm,
    colour: row.colour,
    lengthMm: row.lengthMm,
    heightMm: row.heightMm,
    ply: row.ply,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function inputOf(row: typeof material.$inferSelect): MaterialInput {
  return {
    name: shortName(row.name, row.fullName),
    fullName: externalName(row.fullName, "") || null,
    group: row.materialGroup,
    spec: row.materialSpec,
    unit: row.materialUnit,
    widthMm: row.widthMm,
    thicknessMic: row.thicknessMic,
    isOffcut: row.isOffcut,
    kind: row.kind,
    packKg: row.packKg,
    mixNote: row.mixNote,
    sizeMm: row.sizeMm,
    colour: row.colour,
    lengthMm: row.lengthMm,
    heightMm: row.heightMm,
    ply: row.ply,
  };
}

function patchOver(row: typeof material.$inferSelect, raw: unknown): unknown {
  if (raw === null || typeof raw !== "object") return raw;
  if (!isRecord(raw)) return { ...inputOf(row) };
  const base: Record<string, unknown> = { ...inputOf(row) };
  const nextGroup = "group" in raw ? raw.group || null : row.materialGroup;
  if (nextGroup !== row.materialGroup) {
    for (const key of MATERIAL_ATTRIBUTE_KEYS) delete base[key];
  }
  return { ...base, ...raw };
}

function toValues(input: MaterialInput) {
  return {
    name: input.name,
    nameKey: nameKey(input.name),
    fullName: input.fullName ?? null,
    materialGroup: input.group,
    materialSpec: input.spec ?? null,
    materialUnit: input.unit ?? null,
    widthMm: input.widthMm ?? null,
    thicknessMic: input.thicknessMic ?? null,
    isOffcut: input.isOffcut ?? false,
    kind: input.kind ?? null,
    packKg: input.packKg ?? null,
    mixNote: input.mixNote ?? null,
    sizeMm: input.sizeMm ?? null,
    colour: input.colour ?? null,
    lengthMm: input.lengthMm ?? null,
    heightMm: input.heightMm ?? null,
    ply: input.ply ?? null,
  };
}

export async function listMaterialMaster(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayManageCatalog(session.role)) return forbidden();
  const rows = await dbFor(env)
    .select()
    .from(material)
    .orderBy(asc(material.code));
  const activeOnly = new URL(request.url).searchParams.get("active") === "true";
  return json(
    {
      materials: rows
        .filter((row) => !activeOnly || row.status === "active")
        .map(toRow),
    },
    200,
  );
}

export async function createMaterialMaster(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowed(session, CREATE_ACTION)) return forbidden();
  try {
    const input = parseMaterialInput(await readJson(request));
    const id = crypto.randomUUID();
    const allocated = await allocateCode(env, {
      request: { kind: "master", prefix: "NVL" },
      requestId: `material:${id}`,
    });
    const now = new Date();
    await dbFor(env)
      .insert(material)
      .values({
        id,
        code: allocated.code,
        ...toValues(input),
        createdAt: now,
        updatedAt: now,
      });
    const row = await dbFor(env)
      .select()
      .from(material)
      .where(eq(material.id, id))
      .get();
    return json({ material: row ? toRow(row) : null }, 201);
  } catch (error) {
    if (error instanceof MaterialError) return json({ error: error.code }, 400);
    if (isNameKeyConflict(error)) return json({ error: "duplicate_name" }, 409);
    if (isInputError(error)) return json({ error: error.code }, 400);
    throw error;
  }
}

export async function updateMaterialMaster(
  env: Env,
  request: Request,
  materialId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowed(session, CREATE_ACTION)) return forbidden();
  const db = dbFor(env);
  const current = await db
    .select()
    .from(material)
    .where(eq(material.id, materialId))
    .get();
  if (!current) return json({ error: "material_not_found" }, 404);
  try {
    const raw = await readJson(request);
    const stale = staleEditResponse(updatedAtOf(raw), current.updatedAt);
    if (stale) return stale;
    const input = parseMaterialInput(patchOver(current, raw));
    const changes = materialChanges(inputOf(current), input);
    if (changes.length === 0)
      return json({ material: toRow(current), changed: 0 }, 200);
    await db
      .update(material)
      .set({ ...toValues(input), updatedAt: new Date() })
      .where(eq(material.id, materialId));
    await recordFields(env, session.actor, ENTITY, materialId, changes);
    const updated = await db
      .select()
      .from(material)
      .where(eq(material.id, materialId))
      .get();
    return json(
      { material: updated ? toRow(updated) : null, changed: changes.length },
      200,
    );
  } catch (error) {
    if (error instanceof MaterialError) return json({ error: error.code }, 400);
    if (isNameKeyConflict(error)) return json({ error: "duplicate_name" }, 409);
    if (isInputError(error)) return json({ error: error.code }, 400);
    throw error;
  }
}

export async function materialHistory(
  env: Env,
  request: Request,
  materialId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayManageCatalog(session.role)) return forbidden();
  const history: ChangeRecord[] = await listChanges(env, ENTITY, materialId);
  return json({ history }, 200);
}

export async function deactivateMaterialMaster(
  env: Env,
  request: Request,
  materialId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowed(session, "deactivate_material")) return forbidden();
  const db = dbFor(env);
  const current = await db
    .select()
    .from(material)
    .where(eq(material.id, materialId))
    .get();
  if (!current) return json({ error: "material_not_found" }, 404);
  if (current.status === "inactive")
    return json({ material: toRow(current), changed: 0 }, 200);
  await db
    .update(material)
    .set({ status: "inactive", updatedAt: new Date() })
    .where(eq(material.id, materialId));
  await recordChange(env, session.actor, {
    entity: ENTITY,
    entityId: materialId,
    field: "status",
    before: current.status,
    after: "inactive",
  });
  const updated = await db
    .select()
    .from(material)
    .where(eq(material.id, materialId))
    .get();
  return json({ material: updated ? toRow(updated) : null, changed: 1 }, 200);
}

function slitFilmName(
  sourceName: string,
  sourceWidthMm: number | null,
  targetWidthMm: number,
  isOffcut: boolean,
): string {
  const stripped = sourceName.replace(/\s*\(Cuộn dư\s+\d+mm\)\s*$/i, "").trim();
  const base =
    sourceWidthMm !== null &&
    new RegExp(`\\b${sourceWidthMm}mm\\b`, "i").test(stripped)
      ? stripped.replace(
          new RegExp(`\\b${sourceWidthMm}mm\\b`, "gi"),
          `${targetWidthMm}mm`,
        )
      : `${stripped} ${targetWidthMm}mm`;
  return isOffcut ? `${base} (Cuộn dư ${targetWidthMm}mm)` : base;
}

export async function findOrCreateSlitFilmMaterial(
  env: Env,
  input: {
    sourceMaterialId: string;
    widthMm: number;
    isOffcut: boolean;
    now?: Date;
  },
): Promise<{ id: string; code: string; name: string }> {
  const db = dbFor(env);
  const source = await db
    .select()
    .from(material)
    .where(eq(material.id, input.sourceMaterialId))
    .get();
  if (!source) {
    throw new MaterialError(
      "invalid_material_attr",
      "source material not found",
    );
  }
  const conditions = [
    eq(material.materialGroup, "film"),
    eq(material.status, "active"),
    eq(material.widthMm, input.widthMm),
    eq(material.isOffcut, input.isOffcut),
    source.thicknessMic === null
      ? isNull(material.thicknessMic)
      : eq(material.thicknessMic, source.thicknessMic),
    source.materialSpec === null
      ? isNull(material.materialSpec)
      : eq(material.materialSpec, source.materialSpec),
  ];
  const findMatching = () =>
    db
      .select()
      .from(material)
      .where(and(...conditions))
      .orderBy(asc(material.code))
      .get();
  const existing = await findMatching();
  if (existing) {
    return {
      id: existing.id,
      code: existing.code,
      name: shortName(existing.name, existing.fullName),
    };
  }
  const id = crypto.randomUUID();
  const allocated = await allocateCode(env, {
    request: { kind: "master", prefix: "NVL" },
    requestId: `material:${id}`,
  });
  const baseSourceName = shortName(source.name, source.fullName);
  const candidateName = slitFilmName(
    baseSourceName,
    source.widthMm,
    input.widthMm,
    input.isOffcut,
  );
  const full = source.fullName
    ? slitFilmName(
        source.fullName,
        source.widthMm,
        input.widthMm,
        input.isOffcut,
      )
    : candidateName;
  const now = input.now ?? new Date();
  const values = {
    id,
    code: allocated.code,
    name: candidateName,
    nameKey: nameKey(candidateName),
    fullName: full,
    materialGroup: "film",
    materialSpec: source.materialSpec,
    materialUnit: source.materialUnit ?? "meter",
    widthMm: input.widthMm,
    thicknessMic: source.thicknessMic,
    isOffcut: input.isOffcut,
    status: "active",
    createdAt: now,
    updatedAt: now,
  } as const;
  const inserted = await db
    .insert(material)
    .values(values)
    .onConflictDoNothing({ target: material.nameKey })
    .returning({ id: material.id })
    .get();
  if (inserted) return { id, code: allocated.code, name: candidateName };

  const winner = await findMatching();
  if (winner) {
    return {
      id: winner.id,
      code: winner.code,
      name: shortName(winner.name, winner.fullName),
    };
  }

  const uniqueName = `${candidateName} ${allocated.code}`;
  await db.insert(material).values({
    ...values,
    name: uniqueName,
    nameKey: nameKey(uniqueName),
    fullName: source.fullName ? full : uniqueName,
  });
  return { id, code: allocated.code, name: uniqueName };
}
