import { asc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import {
  InputError,
  isInputError,
  listChanges,
  recordFields,
  staleEditResponse,
  type ChangeRecord,
  type Env,
} from "../../platform/public.ts";
import {
  parsePrintToolCreateInput,
  parsePrintToolEditInput,
  printToolChanges,
  refusePrintToolStockDocument,
  PrintToolError,
  type PrintToolRow,
} from "../model/print-tool.ts";
import { partner, printTool } from "../schema.ts";
import { updatedAtOf } from "./products.ts";
import {
  forbidden,
  json,
  mayManageCatalog,
  readJson,
  sessionFor,
  unauthorized,
} from "./session.ts";

const ENTITY = "print_tool";

function dbFor(env: Env) {
  return drizzle(env.DB, { schema: { partner, printTool } });
}

function toRow(row: typeof printTool.$inferSelect): PrintToolRow {
  return {
    id: row.id,
    code: row.code,
    product: row.product,
    partnerId: row.partnerId,
    location: row.location,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function failed(error: PrintToolError | InputError): Response {
  if (isInputError(error)) return json({ error: error.code }, 400);
  return json({ error: error.code }, 400);
}

async function customerHoldsRole(
  env: Env,
  partnerId: string,
): Promise<boolean> {
  const row = await dbFor(env)
    .select({ isCustomer: partner.isCustomer })
    .from(partner)
    .where(eq(partner.id, partnerId))
    .get();
  return row?.isCustomer === true;
}

export async function listPrintToolMaster(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayManageCatalog(session.role)) return forbidden();
  const rows = await dbFor(env)
    .select()
    .from(printTool)
    .orderBy(asc(printTool.code));
  return json({ printTools: rows.map(toRow) }, 200);
}

export async function createPrintToolMaster(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayManageCatalog(session.role)) return forbidden();
  try {
    const input = parsePrintToolCreateInput(await readJson(request));
    if (!(await customerHoldsRole(env, input.partnerId))) {
      throw new PrintToolError(
        "invalid_print_tool_customer",
        "a print tool needs a customer",
      );
    }
    const db = dbFor(env);
    const existing = await db
      .select({ id: printTool.id })
      .from(printTool)
      .where(sql`upper(${printTool.code}) = ${input.code}`)
      .get();
    if (existing) {
      throw new PrintToolError(
        "duplicate_print_tool_code",
        `print tool code ${input.code} is already in use`,
      );
    }
    const id = crypto.randomUUID();
    const now = new Date();
    try {
      await db.insert(printTool).values({
        id,
        code: input.code,
        partnerId: input.partnerId,
        product: input.product,
        location: input.location,
        createdAt: now,
        updatedAt: now,
      });
    } catch (error) {
      if (/unique constraint failed: print_tool\.code/i.test(String(error))) {
        throw new PrintToolError(
          "duplicate_print_tool_code",
          `print tool code ${input.code} is already in use`,
        );
      }
      throw error;
    }
    const row = await db
      .select()
      .from(printTool)
      .where(eq(printTool.id, id))
      .get();
    return json({ printTool: row ? toRow(row) : null }, 201);
  } catch (error) {
    if (error instanceof PrintToolError) return failed(error);
    if (isInputError(error)) return failed(error);
    throw error;
  }
}

export async function updatePrintToolMaster(
  env: Env,
  request: Request,
  printToolId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayManageCatalog(session.role)) return forbidden();
  const db = dbFor(env);
  const current = await db
    .select()
    .from(printTool)
    .where(eq(printTool.id, printToolId))
    .get();
  if (!current) return json({ error: "print_tool_not_found" }, 404);
  try {
    const raw = await readJson(request);
    const stale = staleEditResponse(updatedAtOf(raw), current.updatedAt);
    if (stale) return stale;
    const input = parsePrintToolEditInput(raw, toRow(current));
    if (
      input.partnerId !== null &&
      input.partnerId !== current.partnerId &&
      !(await customerHoldsRole(env, input.partnerId))
    ) {
      throw new PrintToolError(
        "invalid_print_tool_customer",
        "a print tool needs a customer",
      );
    }
    const clash = await db
      .select({ id: printTool.id })
      .from(printTool)
      .where(sql`upper(${printTool.code}) = ${input.code}`)
      .get();
    if (clash && clash.id !== printToolId) {
      throw new PrintToolError(
        "duplicate_print_tool_code",
        `print tool code ${input.code} is already in use`,
      );
    }
    const changes = printToolChanges(toRow(current), input);
    if (changes.length === 0)
      return json({ printTool: toRow(current), changed: 0 }, 200);
    await db
      .update(printTool)
      .set({
        code: input.code,
        product: input.product,
        partnerId: input.partnerId,
        location: input.location,
        updatedAt: new Date(),
      })
      .where(eq(printTool.id, printToolId));
    await recordFields(env, session.actor, ENTITY, printToolId, changes);
    const updated = await db
      .select()
      .from(printTool)
      .where(eq(printTool.id, printToolId))
      .get();
    return json(
      { printTool: updated ? toRow(updated) : null, changed: changes.length },
      200,
    );
  } catch (error) {
    if (error instanceof PrintToolError) return failed(error);
    if (isInputError(error)) return failed(error);
    throw error;
  }
}

export async function printToolHistory(
  env: Env,
  request: Request,
  printToolId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayManageCatalog(session.role)) return forbidden();
  const history: ChangeRecord[] = await listChanges(env, ENTITY, printToolId);
  return json({ history }, 200);
}

export async function postPrintToolStock(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  try {
    refusePrintToolStockDocument(await readJson(request));
  } catch (error) {
    if (error instanceof PrintToolError) return failed(error);
    if (isInputError(error)) return failed(error);
    throw error;
  }
}
