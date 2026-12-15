import { asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { listSalespeople, type ActionCode } from "../../access/public.ts";
import {
  InputError,
  isInputError,
  allocateCode,
  listChanges,
  recordFields,
  staleEditResponse,
  type ChangeRecord,
  type Env,
} from "../../platform/public.ts";
import { isNameKeyConflict, nameKey } from "../model/name.ts";
import { externalName, shortName } from "../model/naming.ts";
import {
  PartnerError,
  fieldOwner,
  holdsAnyRoleAction,
  holdsEveryRoleAction,
  parsePartnerInput,
  partnerChanges,
  refusedChanges,
  resolvePartnerPatchRaw,
  rolesOf,
  statusChange,
  type PartnerInput,
  type PartnerRow,
  type PartnerSnapshot,
  type RoleActions,
} from "../model/partner.ts";
import { partner } from "../schema.ts";
import { updatedAtOf } from "./products.ts";
import {
  allowed,
  forbidden,
  json,
  mayOpen,
  readJson,
  sessionFor,
  unauthorized,
} from "./session.ts";

const ENTITY = "partner";
const CUSTOMER_ACTION: ActionCode = "create_or_edit_partner_customer_role";
const SUPPLIER_ACTION: ActionCode =
  "create_or_edit_partner_supplier_role_or_material";
const DEACTIVATE_ACTION: ActionCode = "deactivate_partner";

function dbFor(env: Env) {
  return drizzle(env.DB, { schema: { partner } });
}

function failed(error: PartnerError | InputError): Response {
  if (isInputError(error)) return json({ error: error.code }, 400);
  return json({ error: error.code }, 400);
}

function toRow(
  row: typeof partner.$inferSelect,
  redactSupplier = false,
): PartnerRow {
  return {
    id: row.id,
    code: row.code,
    name: shortName(row.name, row.fullName),
    fullName: externalName(row.fullName, "") || null,
    taxCode: row.taxCode,
    contactName: row.contactName,
    contactPhone: row.contactPhone,
    shippingAddress: row.shippingAddress,
    brands: Array.isArray(row.brandsJson) ? row.brandsJson : [],
    status: row.status,
    updatedAt: row.updatedAt.toISOString(),
    paymentMode: row.paymentMode ?? "prepaid",
    customer: row.isCustomer
      ? {
          salespersonId: row.salespersonId,
        }
      : null,
    supplier:
      !redactSupplier && row.isSupplier && row.supplierKind !== null
        ? { kind: row.supplierKind }
        : null,
  };
}

function snapshotOf(row: typeof partner.$inferSelect): PartnerSnapshot {
  const mapped = toRow(row);
  return {
    name: mapped.name,
    fullName: mapped.fullName,
    taxCode: mapped.taxCode,
    contactName: mapped.contactName,
    contactPhone: mapped.contactPhone,
    shippingAddress: mapped.shippingAddress,
    brands: mapped.brands,
    paymentMode: mapped.paymentMode,
    customer: mapped.customer,
    supplier: mapped.supplier,
  };
}

function needsDeferredGate(
  input: PartnerInput,
  before: PartnerSnapshot | null,
): boolean {
  if (input.customer === null) return false;
  if (input.paymentMode !== "postpaid" && input.paymentMode !== "credit") {
    return false;
  }
  if (input.supplier?.kind === "silk") return false;
  if (before === null || before.customer === null) return true;
  return before.paymentMode !== input.paymentMode;
}

function actionsFor(
  session: NonNullable<Awaited<ReturnType<typeof sessionFor>>>,
): RoleActions {
  return {
    customer: allowed(session, CUSTOMER_ACTION),
    supplier: allowed(session, SUPPLIER_ACTION),
  };
}

async function assertSalesperson(
  env: Env,
  salespersonId: string | null,
): Promise<void> {
  if (salespersonId === null) return;
  const people = await listSalespeople(env);
  if (!people.some((person) => person.id === salespersonId)) {
    throw new PartnerError(
      "invalid_salesperson",
      `${salespersonId} is not an active salesperson`,
    );
  }
}

function toValues(input: PartnerInput) {
  return {
    name: input.name,
    nameKey: nameKey(input.name),
    fullName: input.fullName,
    taxCode: input.taxCode,
    contactName: input.contactName,
    contactPhone: input.contactPhone,
    shippingAddress: input.shippingAddress,
    brandsJson: input.brands,
    paymentMode: input.paymentMode,
    isCustomer: input.customer !== null,
    salespersonId: input.customer?.salespersonId ?? null,
    isSupplier: input.supplier !== null,
    supplierKind: input.supplier?.kind ?? null,
  };
}

export async function listPartnerMaster(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpen(session.role)) return forbidden();
  const rows = await dbFor(env)
    .select()
    .from(partner)
    .where(eq(partner.status, "active"))
    .orderBy(asc(partner.code));
  const salespeople = await listSalespeople(env);
  if (session.role === "sales") {
    const own = rows.filter(
      (row) => row.isCustomer && row.salespersonId === session.employeeId,
    );
    return json(
      {
        partners: own.map((row) => toRow(row, true)),
        salespeople: salespeople.filter(
          (person) => person.id === session.employeeId,
        ),
      },
      200,
    );
  }
  return json({ partners: rows.map((row) => toRow(row)), salespeople }, 200);
}

export async function createPartnerMaster(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpen(session.role)) return forbidden();
  try {
    const parsedInput = parsePartnerInput(await readJson(request));
    const input: typeof parsedInput =
      session.role === "sales" && parsedInput.customer !== null
        ? {
            ...parsedInput,
            customer: {
              ...parsedInput.customer,
              salespersonId:
                parsedInput.customer.salespersonId ?? session.employeeId,
            },
          }
        : parsedInput;
    const wanted = rolesOf(input);
    if (!holdsEveryRoleAction(wanted, actionsFor(session))) return forbidden();
    if (
      session.role === "sales" &&
      (input.customer === null ||
        input.customer.salespersonId !== session.employeeId)
    ) {
      return forbidden();
    }
    if (
      needsDeferredGate(input, null) &&
      !allowed(session, "set_customer_to_postpaid")
    ) {
      return forbidden();
    }
    await assertSalesperson(env, input.customer?.salespersonId ?? null);
    const id = crypto.randomUUID();
    const allocated = await allocateCode(env, {
      request: { kind: "master", prefix: "DT" },
      requestId: `partner:${id}`,
    });
    const now = new Date();
    const db = dbFor(env);
    await db.insert(partner).values({
      id,
      code: allocated.code,
      ...toValues(input),
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
    const row = await db.select().from(partner).where(eq(partner.id, id)).get();
    return json(
      { partner: row ? toRow(row, session.role === "sales") : null },
      201,
    );
  } catch (error) {
    if (error instanceof PartnerError) return failed(error);
    if (isNameKeyConflict(error)) return json({ error: "duplicate_name" }, 409);
    if (isInputError(error)) return failed(error);
    throw error;
  }
}

export async function updatePartnerMaster(
  env: Env,
  request: Request,
  partnerId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpen(session.role)) return forbidden();
  const db = dbFor(env);
  const current = await db
    .select()
    .from(partner)
    .where(eq(partner.id, partnerId))
    .get();
  if (!current || current.status !== "active")
    return json({ error: "partner_not_found" }, 404);
  if (
    session.role === "sales" &&
    (!current.isCustomer || current.salespersonId !== session.employeeId)
  ) {
    return forbidden();
  }
  try {
    const actions = actionsFor(session);
    const before = snapshotOf(current);
    const raw = await readJson(request);
    const stale = staleEditResponse(updatedAtOf(raw), current.updatedAt);
    if (stale) return stale;
    const resolvedRaw = resolvePartnerPatchRaw(raw, before, actions);
    const input = parsePartnerInput(resolvedRaw);
    if (
      session.role === "sales" &&
      (input.customer === null ||
        input.customer.salespersonId !== session.employeeId)
    ) {
      return forbidden();
    }
    await assertSalesperson(env, input.customer?.salespersonId ?? null);
    const changes = partnerChanges(before, input);
    if (changes.length === 0) {
      return json(
        { partner: toRow(current, session.role === "sales"), changed: 0 },
        200,
      );
    }
    const heldRoles = [...new Set([...rolesOf(before), ...rolesOf(input)])];
    if (!holdsAnyRoleAction(heldRoles, actions)) return forbidden();
    if (refusedChanges(changes, actions).length > 0) return forbidden();
    if (
      changes.some((change) => change.field === "payment_mode") &&
      !holdsEveryRoleAction(heldRoles, actions)
    ) {
      return forbidden();
    }
    if (
      needsDeferredGate(input, before) &&
      !allowed(session, "set_customer_to_postpaid")
    ) {
      return forbidden();
    }
    await db
      .update(partner)
      .set({ ...toValues(input), updatedAt: new Date() })
      .where(eq(partner.id, partnerId));
    await recordFields(env, session.actor, ENTITY, partnerId, changes);
    const updated = await db
      .select()
      .from(partner)
      .where(eq(partner.id, partnerId))
      .get();
    return json(
      {
        partner: updated ? toRow(updated, session.role === "sales") : null,
        changed: changes.length,
      },
      200,
    );
  } catch (error) {
    if (error instanceof PartnerError) return failed(error);
    if (isNameKeyConflict(error)) return json({ error: "duplicate_name" }, 409);
    if (isInputError(error)) return failed(error);
    throw error;
  }
}

export async function deactivatePartnerMaster(
  env: Env,
  request: Request,
  partnerId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowed(session, DEACTIVATE_ACTION)) return forbidden();
  const db = dbFor(env);
  const current = await db
    .select()
    .from(partner)
    .where(eq(partner.id, partnerId))
    .get();
  if (!current) return json({ error: "partner_not_found" }, 404);
  const change = statusChange(current.status, "inactive");
  if (change === null)
    return json({ partner: toRow(current), changed: 0 }, 200);
  await db
    .update(partner)
    .set({ status: "inactive", updatedAt: new Date() })
    .where(eq(partner.id, partnerId));
  await recordFields(env, session.actor, ENTITY, partnerId, [change]);
  const updated = await db
    .select()
    .from(partner)
    .where(eq(partner.id, partnerId))
    .get();
  return json({ partner: updated ? toRow(updated) : null, changed: 1 }, 200);
}

export async function partnerHistory(
  env: Env,
  request: Request,
  partnerId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpen(session.role)) return forbidden();
  if (session.role === "sales") {
    const current = await dbFor(env)
      .select()
      .from(partner)
      .where(eq(partner.id, partnerId))
      .get();
    if (
      !current ||
      !current.isCustomer ||
      current.salespersonId !== session.employeeId
    ) {
      return forbidden();
    }
    const history: ChangeRecord[] = (
      await listChanges(env, ENTITY, partnerId)
    ).filter((entry) => fieldOwner(entry.field) !== "supplier");
    return json({ history }, 200);
  }
  const history: ChangeRecord[] = await listChanges(env, ENTITY, partnerId);
  return json({ history }, 200);
}
