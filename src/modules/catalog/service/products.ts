import { asc, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import type { ActionCode } from "../../access/public.ts";
import {
  InputError,
  isInputError,
  allocateCode,
  isRecord,
  listChanges,
  prepareChangeStatement,
  recordChange,
  recordFields,
  staleEditResponse,
  type Actor,
  type ChangeRecord,
  type Env,
} from "../../platform/public.ts";
import { isNameKeyConflict, nameKey } from "../model/name.ts";
import { externalName, shortName } from "../model/naming.ts";
import {
  BomError,
  formatBomQuantity,
  parseBomLines,
  reconcileBom,
  type BomLineChange,
  type BomLineRow,
} from "../model/bom.ts";
import {
  accessorySteps,
  lanesOf,
  isDuplicateStockProduct,
  parseProductInput,
  assertProductStructureImmutable,
  productSavePlan,
  type FieldChange,
  type ProductInput,
  type ProductRow,
  ProductError,
} from "../model/product.ts";
import { material, partner, product, productComponent } from "../schema.ts";
import {
  allowed,
  forbidden,
  json,
  mayManageCatalog,
  readJson,
  sessionFor,
  unauthorized,
} from "./session.ts";

const ENTITY = "product";
const SPEC_ACTION: ActionCode = "create_or_edit_product_spec_or_bom";
const PRICE_ACTION: ActionCode = "set_product_selling_price";
const DEACTIVATE_ACTION: ActionCode = "deactivate_product";

function dbFor(env: Env) {
  return drizzle(env.DB, {
    schema: { material, partner, product, productComponent },
  });
}

export function updatedAtOf(raw: unknown): unknown {
  return isRecord(raw) ? raw.updatedAt : undefined;
}

type ComponentRow = typeof productComponent.$inferSelect;
type MaterialLookup = Map<string, { code: string; name: string }>;

function bomFailed(error: BomError | InputError): Response {
  if (isInputError(error)) return json({ error: error.code }, 400);
  return json({ error: error.code }, 400);
}

async function materialLookup(
  env: Env,
  ids: string[],
): Promise<MaterialLookup> {
  if (ids.length === 0) return new Map();
  const rows = await dbFor(env)
    .select({
      id: material.id,
      code: material.code,
      name: material.name,
      fullName: material.fullName,
    })
    .from(material)
    .where(inArray(material.id, ids))
    .all();
  return new Map(
    rows.map((row) => [
      row.id,
      { code: row.code, name: shortName(row.name, row.fullName) },
    ]),
  );
}

function toBom(rows: ComponentRow[], materials: MaterialLookup): BomLineRow[] {
  return rows
    .map((row) => {
      const known = materials.get(row.materialId);
      return {
        materialId: row.materialId,
        code: known?.code ?? "",
        name: known?.name ?? "",
        quantityMicros: row.quantityMicros,
        quantity: formatBomQuantity(row.quantityMicros),
      };
    })
    .sort((left, right) => left.code.localeCompare(right.code));
}

async function bomForProducts(
  env: Env,
  productIds: string[],
): Promise<Map<string, readonly BomLineRow[]>> {
  if (productIds.length === 0) return new Map();
  const rows = await dbFor(env)
    .select()
    .from(productComponent)
    .where(inArray(productComponent.productId, productIds))
    .all();
  const materials = await materialLookup(env, [
    ...new Set(rows.map((row) => row.materialId)),
  ]);
  const byProduct = new Map<string, ComponentRow[]>();
  for (const row of rows) {
    const list = byProduct.get(row.productId) ?? [];
    list.push(row);
    byProduct.set(row.productId, list);
  }
  return new Map(
    productIds.map((id) => [id, toBom(byProduct.get(id) ?? [], materials)]),
  );
}

async function bomForProduct(
  env: Env,
  productId: string,
): Promise<readonly BomLineRow[]> {
  return (await bomForProducts(env, [productId])).get(productId) ?? [];
}

function failed(error: ProductError | InputError): Response {
  if (isInputError(error)) return json({ error: error.code }, 400);
  const status = error.code === "duplicate_stock_product" ? 409 : 400;
  return json({ error: error.code }, status);
}

function inputOf(row: typeof product.$inferSelect): ProductInput {
  return {
    name: shortName(row.name, row.fullName),
    fullName: externalName(row.fullName, "") || null,
    productGroup: row.productGroup,
    printType: row.printType,
    pouchStyle: row.pouchStyle,
    sealType: row.sealType,
    closure: row.closure,
    spoutMm: null,
    features: row.features,
    handleType: row.handleType,
    cutPitchMm: row.cutPitchMm,
    webWidthMm: row.webWidthMm,
    finishedWidthMm: row.finishedWidthMm,
    lengthMm: row.lengthMm,
    widthMm: row.widthMm,
    thicknessMic: row.thicknessMic,
    bottomGussetMm: row.bottomGussetMm,
    sideGussetMm: row.sideGussetMm,
    sizeClass: row.sizeClass,
    colour: row.colour,
    materialSpec: row.materialSpec ?? null,
    sellingPrice: row.sellingPrice,
    silkPrintPrice: row.silkPrintPrice ?? null,
    customerId: row.customerId ?? null,
    pendingPlateFee: row.pendingPlateFee ?? 0,
  };
}

function toRow(
  row: typeof product.$inferSelect,
  bom: readonly BomLineRow[],
): ProductRow {
  const input = inputOf(row);
  return {
    id: row.id,
    code: row.code,
    ...input,
    lanes: lanesOf(input),
    accessorySteps: accessorySteps(input),
    status: row.status === "inactive" ? "inactive" : "active",
    bom,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toValues(input: ProductInput) {
  return {
    name: input.name,
    fullName: input.fullName,
    nameKey: nameKey(input.name),
    productGroup: input.productGroup,
    printType: input.printType,
    pouchStyle: input.pouchStyle,
    sealType: input.sealType,
    closure: input.closure,
    features: input.features,
    handleType: input.handleType,
    cutPitchMm: input.cutPitchMm,
    webWidthMm: input.webWidthMm,
    finishedWidthMm: input.finishedWidthMm,
    lengthMm: input.lengthMm,
    widthMm: input.widthMm,
    thicknessMic: input.thicknessMic,
    bottomGussetMm: input.bottomGussetMm,
    sideGussetMm: input.sideGussetMm,
    sizeClass: input.sizeClass,
    colour: input.colour,
    materialSpec: input.materialSpec,
    sellingPrice: input.sellingPrice,
    silkPrintPrice: input.silkPrintPrice,
    customerId: input.customerId,
    pendingPlateFee: input.pendingPlateFee,
  };
}

async function assertCustomerOwner(
  env: Env,
  customerId: string | null,
): Promise<void> {
  if (customerId === null) return;
  const row = await dbFor(env)
    .select({
      id: partner.id,
      isCustomer: partner.isCustomer,
      status: partner.status,
    })
    .from(partner)
    .where(eq(partner.id, customerId))
    .get();
  if (!row || !row.isCustomer || row.status !== "active") {
    throw new ProductError(
      "invalid_customer",
      `${customerId} is not an active customer`,
    );
  }
}

async function assertNoStockDuplicate(
  env: Env,
  input: ProductInput,
  exceptId: string | null = null,
): Promise<void> {
  if (input.productGroup !== "tui_ngcs") return;
  const rows = await dbFor(env)
    .select({
      id: product.id,
      productGroup: product.productGroup,
      sizeClass: product.sizeClass,
      colour: product.colour,
    })
    .from(product)
    .where(eq(product.productGroup, "tui_ngcs"))
    .all();
  if (isDuplicateStockProduct(rows, input, exceptId)) {
    throw new ProductError(
      "duplicate_stock_product",
      "a stock product already holds this group, size class, and colour",
    );
  }
}

function uniqueRefusal(error: unknown, input: ProductInput): Response | null {
  if (
    !(error instanceof Error) ||
    !/UNIQUE constraint failed/.test(error.message)
  )
    return null;
  if (isNameKeyConflict(error)) return json({ error: "duplicate_name" }, 409);
  if (input.productGroup === "tui_ngcs") {
    return json({ error: "duplicate_stock_product" }, 409);
  }
  return null;
}

export async function listProductMaster(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayManageCatalog(session.role) && session.role !== "sales")
    return forbidden();
  const allRows = await dbFor(env)
    .select()
    .from(product)
    .orderBy(asc(product.code));
  const rows =
    session.role === "sales"
      ? allRows.filter((row) => row.status === "active")
      : allRows;
  const boms =
    session.role === "sales"
      ? new Map<string, readonly BomLineRow[]>()
      : await bomForProducts(
          env,
          rows.map((row) => row.id),
        );
  return json(
    { products: rows.map((row) => toRow(row, boms.get(row.id) ?? [])) },
    200,
  );
}

export async function createProductMaster(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowed(session, SPEC_ACTION)) return forbidden();
  try {
    const input = parseProductInput(await readJson(request));
    if (
      (input.sellingPrice !== null || input.silkPrintPrice !== null) &&
      !allowed(session, PRICE_ACTION)
    ) {
      return forbidden();
    }
    await assertCustomerOwner(env, input.customerId);
    await assertNoStockDuplicate(env, input);
    const id = crypto.randomUUID();
    const allocated = await allocateCode(env, {
      request: { kind: "master", prefix: "SP" },
      requestId: `product:${id}`,
    });
    const now = new Date();
    try {
      await dbFor(env)
        .insert(product)
        .values({
          id,
          code: allocated.code,
          ...toValues(input),
          status: "active",
          createdAt: now,
          updatedAt: now,
        });
    } catch (error) {
      const refusal = uniqueRefusal(error, input);
      if (refusal) return refusal;
      throw error;
    }
    const row = await dbFor(env)
      .select()
      .from(product)
      .where(eq(product.id, id))
      .get();
    return json(
      {
        product: row ? toRow(row, []) : null,
        changed: 0,
      },
      201,
    );
  } catch (error) {
    if (error instanceof ProductError) return failed(error);
    if (isInputError(error)) return failed(error);
    throw error;
  }
}

export async function updateProductMaster(
  env: Env,
  request: Request,
  productId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayManageCatalog(session.role)) return forbidden();
  const db = dbFor(env);
  const current = await db
    .select()
    .from(product)
    .where(eq(product.id, productId))
    .get();
  if (!current) return json({ error: "product_not_found" }, 404);
  try {
    const raw = await readJson(request);
    const stale = staleEditResponse(updatedAtOf(raw), current.updatedAt);
    if (stale) return stale;
    if (raw === null || typeof raw !== "object") {
      throw new ProductError("invalid_name", "a product save is an object");
    }
    const input = parseProductInput({
      ...inputOf(current),
      ...(isRecord(raw) ? raw : {}),
    });
    assertProductStructureImmutable(inputOf(current), input);
    const plan = productSavePlan(inputOf(current), input, {
      spec: allowed(session, SPEC_ACTION),
      price: allowed(session, PRICE_ACTION),
    });
    if (plan.priceRefused) return json({ error: "price_refused" }, 400);
    if (plan.specRefused) return forbidden();
    if (plan.changes.length === 0) {
      return json(
        {
          product: toRow(current, await bomForProduct(env, productId)),
          changed: 0,
        },
        200,
      );
    }
    await assertCustomerOwner(env, input.customerId);
    await assertNoStockDuplicate(env, input, productId);
    const toStore: ProductInput = input;
    try {
      await db
        .update(product)
        .set({ ...toValues(toStore), updatedAt: new Date() })
        .where(eq(product.id, productId));
    } catch (error) {
      const refusal = uniqueRefusal(error, toStore);
      if (refusal) return refusal;
      throw error;
    }
    await recordFields(env, session.actor, ENTITY, productId, plan.changes);
    const updated = await db
      .select()
      .from(product)
      .where(eq(product.id, productId))
      .get();
    return json(
      {
        product: updated
          ? toRow(updated, await bomForProduct(env, productId))
          : null,
        changed: plan.changes.length,
      },
      200,
    );
  } catch (error) {
    if (error instanceof ProductError) return failed(error);
    if (isInputError(error)) return failed(error);
    throw error;
  }
}

async function productOrNull(env: Env, productId: string) {
  return dbFor(env)
    .select()
    .from(product)
    .where(eq(product.id, productId))
    .get();
}

export async function listProductBom(
  env: Env,
  request: Request,
  productId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayManageCatalog(session.role)) return forbidden();
  const current = await productOrNull(env, productId);
  if (!current) return json({ error: "product_not_found" }, 404);
  return json({ bom: await bomForProduct(env, productId) }, 200);
}

function bomLineText(code: string, micros: number): string {
  return `${code} ${formatBomQuantity(micros)}`;
}

export async function saveProductBom(
  env: Env,
  request: Request,
  productId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowed(session, SPEC_ACTION)) return forbidden();
  const db = dbFor(env);
  const current = await productOrNull(env, productId);
  if (!current) return json({ error: "product_not_found" }, 404);
  try {
    const lines = parseBomLines(await readJson(request));
    const known = await db
      .select({ id: material.id })
      .from(material)
      .where(
        inArray(
          material.id,
          lines.map((line) => line.materialId),
        ),
      )
      .all();
    if (known.length !== lines.length) {
      throw new BomError(
        "unknown_material",
        "a BOM line links a stored material",
      );
    }
    const stored = await db
      .select({
        id: productComponent.id,
        materialId: productComponent.materialId,
        quantityMicros: productComponent.quantityMicros,
      })
      .from(productComponent)
      .where(eq(productComponent.productId, productId))
      .all();
    const plan = reconcileBom(stored, lines);
    if (plan.kind === "unchanged") {
      return json(
        {
          product: toRow(current, await bomForProduct(env, productId)),
          changed: 0,
        },
        200,
      );
    }
    const codes = await materialLookup(
      env,
      plan.changes.map((change) => change.materialId),
    );
    const at = Math.floor(Date.now() / 1000);
    const statements = plan.changes.flatMap((change) =>
      bomStatements(env, productId, session.actor.userId, at, change, codes),
    );
    await env.DB.batch(statements);
    const updated = await productOrNull(env, productId);
    return json(
      {
        product: updated
          ? toRow(updated, await bomForProduct(env, productId))
          : null,
        changed: plan.changes.length,
      },
      200,
    );
  } catch (error) {
    if (error instanceof BomError) return bomFailed(error);
    if (isInputError(error)) return failed(error);
    throw error;
  }
}

function bomStatements(
  env: Env,
  productId: string,
  actorId: string,
  at: number,
  change: BomLineChange,
  codes: MaterialLookup,
): ReturnType<Env["DB"]["prepare"]>[] {
  const code = codes.get(change.materialId)?.code ?? "";
  const log = (before: string | null, after: string | null) =>
    prepareChangeStatement(
      env,
      actorId,
      {
        entity: "product",
        entityId: productId,
        field: "bom_line",
        before,
        after,
      },
      at,
    );
  switch (change.kind) {
    case "insert":
      return [
        env.DB.prepare(
          "insert into product_component (id, product_id, material_id, quantity_micros, created_at) " +
            "values (?, ?, ?, ?, ?)",
        ).bind(
          crypto.randomUUID(),
          productId,
          change.materialId,
          change.quantityMicros,
          at,
        ),
        log(null, bomLineText(code, change.quantityMicros)),
      ];
    case "update":
      return [
        env.DB.prepare(
          "update product_component set quantity_micros = ? where id = ?",
        ).bind(change.quantityMicros, change.id),
        log(
          bomLineText(code, change.beforeMicros),
          bomLineText(code, change.quantityMicros),
        ),
      ];
    case "remove":
      return [
        env.DB.prepare("delete from product_component where id = ?").bind(
          change.id,
        ),
        log(bomLineText(code, change.beforeMicros), null),
      ];
    default: {
      const unreachable: never = change;
      return unreachable;
    }
  }
}

export async function productHistory(
  env: Env,
  request: Request,
  productId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayManageCatalog(session.role)) return forbidden();
  const history: ChangeRecord[] = await listChanges(env, ENTITY, productId);
  return json({ history }, 200);
}

export async function deactivateProductMaster(
  env: Env,
  request: Request,
  productId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowed(session, DEACTIVATE_ACTION)) return forbidden();
  const db = dbFor(env);
  const current = await productOrNull(env, productId);
  if (!current) return json({ error: "product_not_found" }, 404);
  if (current.status === "inactive") {
    return json(
      {
        product: toRow(current, await bomForProduct(env, productId)),
        changed: 0,
      },
      200,
    );
  }
  await db
    .update(product)
    .set({ status: "inactive", updatedAt: new Date() })
    .where(eq(product.id, productId));
  await recordFields(env, session.actor, ENTITY, productId, [
    { field: "status", before: current.status, after: "inactive" },
  ]);
  const updated = await productOrNull(env, productId);
  return json(
    {
      product: updated
        ? toRow(updated, await bomForProduct(env, productId))
        : null,
      changed: 1,
    },
    200,
  );
}

export async function checkProductNameExists(
  env: Env,
  name: string,
): Promise<boolean> {
  const key = nameKey(name);
  const found = await dbFor(env)
    .select({ id: product.id })
    .from(product)
    .where(eq(product.nameKey, key))
    .get();
  return found !== undefined;
}

export async function mintOrPriceCatalogProductFromQuote(
  env: Env,
  actor: Actor,
  params: {
    existingProductId: string | null;
    specInput: ProductInput;
    sellingPrice: number;
    pendingPlateFee: number;
    reason: string;
  },
): Promise<{ id: string; code: string; name: string }> {
  const db = dbFor(env);
  if (params.existingProductId !== null) {
    const existing = await productOrNull(env, params.existingProductId);
    if (!existing || existing.status !== "active") {
      throw new ProductError(
        "invalid_name",
        `${params.existingProductId} names no active product`,
      );
    }
    const now = new Date();
    const updates: Partial<typeof product.$inferInsert> = {
      sellingPrice: params.sellingPrice,
      pendingPlateFee:
        params.pendingPlateFee > 0
          ? params.pendingPlateFee
          : existing.pendingPlateFee,
      updatedAt: now,
    };
    await db.update(product).set(updates).where(eq(product.id, existing.id));
    const changes: FieldChange[] = [];
    if (existing.sellingPrice !== params.sellingPrice) {
      changes.push({
        field: "selling_price",
        before:
          existing.sellingPrice === null ? null : String(existing.sellingPrice),
        after: String(params.sellingPrice),
      });
    }
    if (
      params.pendingPlateFee > 0 &&
      existing.pendingPlateFee !== params.pendingPlateFee
    ) {
      changes.push({
        field: "pending_plate_fee",
        before: String(existing.pendingPlateFee),
        after: String(params.pendingPlateFee),
      });
    }
    if (changes.length > 0) {
      for (const change of changes) {
        await recordChange(env, actor, {
          entity: ENTITY,
          entityId: existing.id,
          field: change.field,
          before: change.before,
          after: change.after,
          reason: params.reason,
        });
      }
    }
    return { id: existing.id, code: existing.code, name: existing.name };
  }

  const input: ProductInput = {
    ...params.specInput,
    sellingPrice: params.sellingPrice,
    pendingPlateFee: params.pendingPlateFee,
  };
  await assertCustomerOwner(env, input.customerId);
  await assertNoStockDuplicate(env, input);
  const id = crypto.randomUUID();
  const allocated = await allocateCode(env, {
    request: { kind: "master", prefix: "SP" },
    requestId: `quote-product:${id}`,
  });
  const now = new Date();
  await db.insert(product).values({
    id,
    code: allocated.code,
    ...toValues(input),
    status: "active",
    createdAt: now,
    updatedAt: now,
  });
  await recordChange(env, actor, {
    entity: ENTITY,
    entityId: id,
    field: "status",
    before: null,
    after: "active",
    reason: params.reason,
  });
  return { id, code: allocated.code, name: input.name };
}

export async function clearProductPendingPlateFees(
  env: Env,
  actor: Actor,
  productIds: string[],
  reason: string,
): Promise<void> {
  if (productIds.length === 0) return;
  const db = dbFor(env);
  const rows = await db
    .select()
    .from(product)
    .where(inArray(product.id, productIds))
    .all();
  const now = new Date();
  for (const row of rows) {
    if (row.pendingPlateFee > 0) {
      await db
        .update(product)
        .set({ pendingPlateFee: 0, updatedAt: now })
        .where(eq(product.id, row.id));
      await recordChange(env, actor, {
        entity: ENTITY,
        entityId: row.id,
        field: "pending_plate_fee",
        before: String(row.pendingPlateFee),
        after: "0",
        reason,
      });
    }
  }
}

export async function bindCustomProductCustomerIfNull(
  env: Env,
  actor: Actor,
  productIds: string[],
  customerId: string,
): Promise<void> {
  if (productIds.length === 0) return;
  const db = dbFor(env);
  const rows = await db
    .select()
    .from(product)
    .where(inArray(product.id, productIds))
    .all();
  const now = new Date();
  for (const row of rows) {
    if (
      (row.productGroup === "laminated_pouch" ||
        row.productGroup === "laminated_roll") &&
      row.customerId === null
    ) {
      await db
        .update(product)
        .set({ customerId, updatedAt: now })
        .where(eq(product.id, row.id));
      await recordChange(env, actor, {
        entity: ENTITY,
        entityId: row.id,
        field: "customer_id",
        before: null,
        after: customerId,
      });
    }
  }
}
