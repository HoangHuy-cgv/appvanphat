import { and, asc, eq, gte, lt, inArray, isNotNull, sql } from "drizzle-orm";

import {
  ProductError,
  checkProductNameExists,
  isNameKeyConflict,
  listCustomers,
  mintOrPriceCatalogProductFromQuote,
  parseProductInput,
  readCatalogSnapshot,
  readCustomer,
  readProducts,
  type CatalogPartner,
} from "../../catalog/public.ts";
import { canOpenScreen, listSalespeople } from "../../access/public.ts";
import {
  HISTORY_PERIODS,
  periodSeconds,
  InputError,
  isInputError,
  allocateCode,
  listChanges,
  readBody,
  recordFields,
  staleEditResponse,
  textOrNull,
  type Env,
} from "../../platform/public.ts";
import {
  matchQuotationOffcuts,
  readAvailableFilmStock,
} from "../../supply/public.ts";
import { quotation, quotationLine } from "../schema.ts";
import {
  isCustomOwnedGroup,
  type PrintType,
  type ProductGroup,
} from "../model/order.ts";
import {
  QuotationError,
  expiresAtFromPriced,
  isQuotationExpired,
  parseNonNegIntTool,
  parseQuotationState,
  parseQuoteMoqMicros,
  parseQuotePrintType,
  parseQuoteProductGroup,
  parseQuoteQuantityMicros,
  parseQuoteUnitPrice,
  quotationFilmWidthMm,
  stockSteeringLines,
  type QuotationView,
} from "../model/quotation.ts";
import { parseQuotePayload } from "./quotation-payload.ts";
import {
  buildQuotationView,
  loadQuotationBundle,
  parseJsonSpec,
  type QuotationViewLookups,
} from "./quotation-bundle.ts";
import { optionCustomers, optionProducts } from "./extras.ts";
import { dbFor, persistOrderRecord, readOrderCodes } from "./orders.ts";
import { ownOrder } from "./session.ts";
import {
  allowedOnQuotations,
  forbidden,
  json,
  jsonRecord,
  mayOpenQuotations,
  readJsonRecord,
  sessionFor,
  unauthorized,
  type SalesSession,
} from "./session.ts";

function quotationFail(error: QuotationError | InputError): Response {
  if (isInputError(error)) return json({ error: error.code }, 400);
  if (error.code === "quotation_not_found")
    return json({ error: error.code }, 404);
  if (error.code === "duplicate_name") return json({ error: error.code }, 409);
  return json({ error: error.code }, 400);
}

const D1_MAX_PARAMS = 100;

async function buildQuotationViews(
  env: Env,
  session: SalesSession,
  rows: (typeof quotation.$inferSelect)[],
  customers: CatalogPartner[],
  people: { id: string; name: string }[],
): Promise<QuotationView[]> {
  const db = dbFor(env);
  const byCustomer = new Map(customers.map((entry) => [entry.id, entry]));

  const visible: typeof rows = [];
  for (const row of [...rows].reverse()) {
    const customer = byCustomer.get(row.customerId);
    if (
      !ownOrder(
        session.role,
        session.employeeId,
        customer?.salespersonId ?? null,
      )
    )
      continue;
    visible.push(row);
  }
  const now = new Date();
  const expiring = visible.filter(
    (row) =>
      row.state !== "expired" &&
      isQuotationExpired(parseQuotationState(row.state), row.expiresAt, now),
  );
  if (expiring.length > 0) {
    await db
      .update(quotation)
      .set({ state: "expired", updatedAt: now })
      .where(
        and(
          eq(quotation.state, "priced"),
          isNotNull(quotation.expiresAt),
          sql`${quotation.expiresAt} * 1000 < ${now.getTime()}`,
          ...(session.role === "sales"
            ? [
                sql`${quotation.customerId} in (select id from partner where is_customer = 1 and salesperson_id = ${session.employeeId})`,
              ]
            : []),
        ),
      );
    for (const row of expiring) row.state = "expired";
  }
  const linesByQuotation = new Map<
    string,
    (typeof quotationLine.$inferSelect)[]
  >();
  const convertedOrderIds: string[] = [];
  for (const row of visible) {
    if (row.convertedOrderId !== null)
      convertedOrderIds.push(row.convertedOrderId);
  }
  if (visible.length > 0) {
    for (let start = 0; start < visible.length; start += D1_MAX_PARAMS) {
      const chunk = visible.slice(start, start + D1_MAX_PARAMS);
      const allLines = await db
        .select()
        .from(quotationLine)
        .where(
          inArray(
            quotationLine.quotationId,
            chunk.map((row) => row.id),
          ),
        )
        .all();
      for (const line of allLines) {
        const group = linesByQuotation.get(line.quotationId);
        if (group) group.push(line);
        else linesByQuotation.set(line.quotationId, [line]);
      }
    }
  }
  const lookups: QuotationViewLookups = {
    customersById: byCustomer,
    salespersonNameById: new Map(people.map((entry) => [entry.id, entry.name])),
    convertedOrderCodeById: await readOrderCodes(env, convertedOrderIds),
  };

  const out: QuotationView[] = [];
  for (const row of visible) {
    out.push(
      await buildQuotationView(
        env,
        row,
        linesByQuotation.get(row.id) ?? [],
        lookups,
      ),
    );
  }
  return out;
}

export async function listQuotations(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpenQuotations(session.role)) return forbidden();

  const db = dbFor(env);
  const [rows, customers, people] = await Promise.all([
    db.select().from(quotation).orderBy(asc(quotation.createdAt)).all(),
    listCustomers(env),
    listSalespeople(env),
  ]);
  return json(
    {
      quotations: await buildQuotationViews(
        env,
        session,
        rows,
        customers,
        people,
      ),
    },
    200,
  );
}

export async function quotationsScreen(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpenQuotations(session.role)) return forbidden();

  const db = dbFor(env);
  const bounds = periodSeconds(
    new URL(request.url).searchParams,
    HISTORY_PERIODS,
  );
  const dateFilter =
    bounds === null
      ? undefined
      : and(
          gte(quotation.createdAt, new Date(bounds.from * 1000)),
          lt(quotation.createdAt, new Date(bounds.until * 1000)),
        );
  const [rows, snapshot, people] = await Promise.all([
    db
      .select()
      .from(quotation)
      .where(dateFilter)
      .orderBy(asc(quotation.createdAt))
      .all(),
    readCatalogSnapshot(env),
    listSalespeople(env),
  ]);
  const quotations = await buildQuotationViews(
    env,
    session,
    rows,
    snapshot.customers,
    people,
  );
  const candidates =
    canOpenScreen(session.role, "inventory") &&
    allowedOnQuotations(session, "price_or_reject_quotation")
      ? quotations.flatMap((quote) =>
          quote.effectiveState === "pending_price"
            ? stockSteeringLines(quote).flatMap((line) => {
                const targetWidth = quotationFilmWidthMm(
                  quote.productGroup,
                  line.spec,
                );
                return targetWidth > 0 ? [{ line, targetWidth }] : [];
              })
            : [],
        )
      : [];
  const stock = candidates.length > 0 ? await readAvailableFilmStock(env) : [];
  const offcutHints = Object.fromEntries(
    candidates.flatMap(({ line, targetWidth }) => {
      const structure =
        typeof line.spec.materialSpec === "string"
          ? line.spec.materialSpec
          : "";
      const materials = [
        ...new Set(
          structure
            .toUpperCase()
            .split(/[/+]/)
            .flatMap(
              (part) =>
                part
                  .trim()
                  .match(
                    /^(PET|MPET|OPP|BOPP|AL|PA|PE|LDPE|HDPE|HD|PP|CPP|MCPP)(?=$|\s|\d)/,
                  )?.[1] ?? [],
            ),
        ),
      ];
      const count = matchQuotationOffcuts(stock, targetWidth, materials).length;
      return count > 0 ? [[line.id, { targetWidth, materials, count }]] : [];
    }),
  );
  return json(
    {
      quotations,
      offcutHints,
      customers: optionCustomers(snapshot.customers, session),
      products: optionProducts(snapshot.products),
    },
    200,
  );
}

export async function getQuotation(
  env: Env,
  request: Request,
  quotationId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpenQuotations(session.role)) return forbidden();

  const bundle = await loadQuotationBundle(env, quotationId);
  if (!bundle)
    return quotationFail(
      new QuotationError("quotation_not_found", quotationId),
    );
  const customer = await readCustomer(env, bundle.row.customerId);
  if (
    !ownOrder(session.role, session.employeeId, customer?.salespersonId ?? null)
  ) {
    return forbidden();
  }
  return json(
    { quotation: await buildQuotationView(env, bundle.row, bundle.lines) },
    200,
  );
}

export async function quotationHistory(
  env: Env,
  request: Request,
  quotationId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpenQuotations(session.role)) return forbidden();

  const bundle = await loadQuotationBundle(env, quotationId);
  if (!bundle)
    return quotationFail(
      new QuotationError("quotation_not_found", quotationId),
    );
  const customer = await readCustomer(env, bundle.row.customerId);
  if (
    !ownOrder(session.role, session.employeeId, customer?.salespersonId ?? null)
  ) {
    return forbidden();
  }
  const history = await listChanges(env, "quotation", quotationId);
  const lines = [];
  for (const line of bundle.lines) {
    lines.push({
      lineId: line.id,
      history: await listChanges(env, "quotation_line", line.id),
    });
  }
  return json({ history, lines }, 200);
}

export async function createQuotation(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowedOnQuotations(session, "create_or_edit_quotation"))
    return forbidden();

  try {
    const raw = await readBody(request);
    if (session.role === "sales" && typeof raw.customerId === "string") {
      const probe = await readCustomer(env, raw.customerId);
      if (
        probe &&
        probe.active &&
        !ownOrder(session.role, session.employeeId, probe.salespersonId)
      ) {
        return forbidden();
      }
    }
    const parsed = await parseQuotePayload(env, session, raw);
    const id = crypto.randomUUID();
    const allocated = await allocateCode(env, {
      request: { kind: "document", prefix: "BG" },
      requestId: `quotation:${id}`,
    });
    const now = new Date();
    const db = dbFor(env);
    await db.insert(quotation).values({
      id,
      code: allocated.code,
      customerId: parsed.customer.id,
      brand: parsed.brand,
      productGroup: parsed.productGroup,
      printType: parsed.printType,
      hasCylinder: parsed.hasCylinder,
      colorCount: parsed.colorCount,
      cylinderQuantity: 0,
      cylinderUnitPrice: 0,
      plateFee: 0,
      designFileKey: parsed.designFileKey,
      note: parsed.note,
      state: "pending_price",
      rejectionReason: null,
      pricedBy: null,
      pricedAt: null,
      expiresAt: null,
      convertedOrderId: null,
      createdBy: session.employeeId,
      createdAt: now,
      updatedAt: now,
    });
    for (const line of parsed.parsedLines) {
      await db.insert(quotationLine).values({
        id: crypto.randomUUID(),
        quotationId: id,
        productId: line.productId,
        productName: line.productName,
        quantityMicros: line.quantityMicros,
        moqMicros: null,
        unitPrice: null,
        specJson: JSON.stringify(line.specInput),
        convertedProductId: null,
        createdAt: now,
        updatedAt: now,
      });
    }
    await recordFields(env, session.actor, "quotation", id, [
      { field: "state", before: null, after: "pending_price" },
    ]);
    const bundle = await loadQuotationBundle(env, id);
    if (!bundle) throw new QuotationError("quotation_not_found", id);
    return json(
      { quotation: await buildQuotationView(env, bundle.row, bundle.lines) },
      201,
    );
  } catch (error) {
    if (error instanceof QuotationError) return quotationFail(error);
    if (isInputError(error)) return quotationFail(error);
    throw error;
  }
}

export async function updateQuotation(
  env: Env,
  request: Request,
  quotationId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowedOnQuotations(session, "create_or_edit_quotation"))
    return forbidden();

  try {
    const bundle = await loadQuotationBundle(env, quotationId);
    if (!bundle) throw new QuotationError("quotation_not_found", quotationId);
    const currentCustomer = await readCustomer(env, bundle.row.customerId);
    if (
      !ownOrder(
        session.role,
        session.employeeId,
        currentCustomer?.salespersonId ?? null,
      )
    ) {
      return forbidden();
    }
    if (bundle.row.state !== "pending_price") {
      throw new QuotationError(
        "invalid_quotation_state",
        "only pending_price quotations can be edited",
      );
    }
    const raw = await readBody(request);
    const staleQuotation = staleEditResponse(
      raw.updatedAt,
      bundle.row.updatedAt,
    );
    if (staleQuotation) return staleQuotation;
    if (session.role === "sales" && typeof raw.customerId === "string") {
      const nextProbe = await readCustomer(env, raw.customerId);
      if (
        nextProbe &&
        nextProbe.active &&
        !ownOrder(session.role, session.employeeId, nextProbe.salespersonId)
      ) {
        return forbidden();
      }
    }
    const parsed = await parseQuotePayload(env, session, raw);
    const now = new Date();
    const db = dbFor(env);
    await db
      .update(quotation)
      .set({
        customerId: parsed.customer.id,
        brand: parsed.brand,
        productGroup: parsed.productGroup,
        printType: parsed.printType,
        hasCylinder: parsed.hasCylinder,
        colorCount: parsed.colorCount,
        designFileKey: parsed.designFileKey,
        note: parsed.note,
        updatedAt: now,
      })
      .where(eq(quotation.id, quotationId));
    await db
      .delete(quotationLine)
      .where(eq(quotationLine.quotationId, quotationId));
    for (const line of parsed.parsedLines) {
      await db.insert(quotationLine).values({
        id: crypto.randomUUID(),
        quotationId,
        productId: line.productId,
        productName: line.productName,
        quantityMicros: line.quantityMicros,
        moqMicros: null,
        unitPrice: null,
        specJson: JSON.stringify(line.specInput),
        convertedProductId: null,
        createdAt: now,
        updatedAt: now,
      });
    }
    await recordFields(env, session.actor, "quotation", quotationId, [
      {
        field: "spec_lines",
        before: String(bundle.lines.length),
        after: String(parsed.parsedLines.length),
      },
    ]);
    const fresh = await loadQuotationBundle(env, quotationId);
    if (!fresh) throw new QuotationError("quotation_not_found", quotationId);
    return json(
      { quotation: await buildQuotationView(env, fresh.row, fresh.lines) },
      200,
    );
  } catch (error) {
    if (error instanceof QuotationError) return quotationFail(error);
    if (isInputError(error)) return quotationFail(error);
    throw error;
  }
}

export async function priceQuotation(
  env: Env,
  request: Request,
  quotationId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowedOnQuotations(session, "price_or_reject_quotation"))
    return forbidden();

  try {
    const bundle = await loadQuotationBundle(env, quotationId);
    if (!bundle) throw new QuotationError("quotation_not_found", quotationId);
    if (bundle.row.state !== "pending_price") {
      throw new QuotationError(
        "invalid_quotation_state",
        "only pending_price quotations can be priced",
      );
    }
    const raw = await readBody(request);
    const productGroup: ProductGroup = parseQuoteProductGroup(
      bundle.row.productGroup,
    );
    const printType: PrintType = parseQuotePrintType(bundle.row.printType);

    const rawLines = Array.isArray(raw.lines) ? raw.lines : [];
    const byLineId = new Map<
      string,
      { unitPrice: number; moqMicros: number }
    >();
    if (rawLines.length === 0 && raw.unitPrice !== undefined) {
      const uniformPrice = parseQuoteUnitPrice(raw.unitPrice);
      const uniformMoq = parseQuoteMoqMicros(raw.moq, productGroup);
      for (const storedLine of bundle.lines) {
        byLineId.set(storedLine.id, {
          unitPrice: uniformPrice,
          moqMicros: uniformMoq,
        });
      }
    } else {
      for (const item of rawLines) {
        if (item === null || typeof item !== "object") continue;
        const line = jsonRecord(item) ?? {};
        const lineId =
          typeof line.lineId === "string"
            ? line.lineId
            : typeof line.id === "string"
              ? line.id
              : "";
        if (lineId === "") continue;
        byLineId.set(lineId, {
          unitPrice: parseQuoteUnitPrice(line.unitPrice),
          moqMicros: parseQuoteMoqMicros(line.moq, productGroup),
        });
      }
    }
    for (const storedLine of bundle.lines) {
      if (!byLineId.has(storedLine.id)) {
        throw new QuotationError(
          "line_missing_price",
          `line ${storedLine.productName} needs unitPrice and moq`,
        );
      }
    }
    if (isCustomOwnedGroup(productGroup) && bundle.lines.length > 1) {
      const baseline = byLineId.get(bundle.lines[0]!.id)!;
      for (let i = 1; i < bundle.lines.length; i += 1) {
        const current = byLineId.get(bundle.lines[i]!.id)!;
        if (
          current.unitPrice !== baseline.unitPrice ||
          current.moqMicros !== baseline.moqMicros
        ) {
          throw new QuotationError(
            "invalid_spec",
            "custom variant lines sharing one physical spec must share the same unitPrice and MOQ",
          );
        }
      }
    }

    let cylinderQuantity = 0;
    let cylinderUnitPrice = 0;
    let plateFee = 0;
    if (printType === "rotogravure") {
      if (bundle.row.hasCylinder === false) {
        const defaultQty = bundle.row.colorCount ?? 1;
        cylinderQuantity =
          raw.cylinderQuantity !== undefined &&
          raw.cylinderQuantity !== null &&
          raw.cylinderQuantity !== ""
            ? parseNonNegIntTool(raw.cylinderQuantity, "cylinderQuantity")
            : defaultQty;
        if (cylinderQuantity < 1) {
          throw new QuotationError(
            "invalid_tool_charge",
            "rotogravure without cylinder requires >= 1 cylinder",
          );
        }
        cylinderUnitPrice = parseNonNegIntTool(
          raw.cylinderUnitPrice,
          "cylinderUnitPrice",
        );
      } else {
        if (
          parseNonNegIntTool(raw.cylinderUnitPrice, "cylinderUnitPrice") > 0 ||
          parseNonNegIntTool(raw.cylinderQuantity, "cylinderQuantity") > 0
        ) {
          throw new QuotationError(
            "invalid_tool_charge",
            "re-order rotogravure quote with existing cylinder takes zero cylinder fee",
          );
        }
      }
      if (parseNonNegIntTool(raw.plateFee, "plateFee") > 0) {
        throw new QuotationError(
          "invalid_tool_charge",
          "rotogravure quote never carries plate fee",
        );
      }
    } else if (printType === "offset") {
      if (
        parseNonNegIntTool(raw.cylinderUnitPrice, "cylinderUnitPrice") > 0 ||
        parseNonNegIntTool(raw.cylinderQuantity, "cylinderQuantity") > 0
      ) {
        throw new QuotationError(
          "invalid_tool_charge",
          "offset quote never carries cylinder fee",
        );
      }
      plateFee = parseNonNegIntTool(raw.plateFee, "plateFee");
    } else {
      if (
        parseNonNegIntTool(raw.cylinderUnitPrice, "cylinderUnitPrice") > 0 ||
        parseNonNegIntTool(raw.cylinderQuantity, "cylinderQuantity") > 0 ||
        parseNonNegIntTool(raw.plateFee, "plateFee") > 0
      ) {
        throw new QuotationError(
          "invalid_tool_charge",
          `${printType} takes zero cylinder/plate fees`,
        );
      }
    }

    const now = new Date();
    const expiresAt = expiresAtFromPriced(now);
    const db = dbFor(env);
    for (const storedLine of bundle.lines) {
      const pricing = byLineId.get(storedLine.id);
      if (!pricing) continue;
      await db
        .update(quotationLine)
        .set({
          unitPrice: pricing.unitPrice,
          moqMicros: pricing.moqMicros,
          updatedAt: now,
        })
        .where(eq(quotationLine.id, storedLine.id));
      await recordFields(env, session.actor, "quotation_line", storedLine.id, [
        { field: "unit_price", before: null, after: String(pricing.unitPrice) },
        { field: "moq_micros", before: null, after: String(pricing.moqMicros) },
      ]);
    }
    await db
      .update(quotation)
      .set({
        state: "priced",
        cylinderQuantity,
        cylinderUnitPrice,
        plateFee,
        pricedBy: session.employeeId,
        pricedAt: now,
        expiresAt,
        updatedAt: now,
      })
      .where(eq(quotation.id, quotationId));
    await recordFields(env, session.actor, "quotation", quotationId, [
      { field: "state", before: "pending_price", after: "priced" },
    ]);
    const fresh = await loadQuotationBundle(env, quotationId);
    if (!fresh) throw new QuotationError("quotation_not_found", quotationId);
    return json(
      { quotation: await buildQuotationView(env, fresh.row, fresh.lines) },
      200,
    );
  } catch (error) {
    if (error instanceof QuotationError) return quotationFail(error);
    if (isInputError(error)) return quotationFail(error);
    throw error;
  }
}

export async function rejectQuotation(
  env: Env,
  request: Request,
  quotationId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpenQuotations(session.role)) return forbidden();

  try {
    const bundle = await loadQuotationBundle(env, quotationId);
    if (!bundle) throw new QuotationError("quotation_not_found", quotationId);
    const customer = await readCustomer(env, bundle.row.customerId);
    if (
      !ownOrder(
        session.role,
        session.employeeId,
        customer?.salespersonId ?? null,
      )
    ) {
      return forbidden();
    }
    if (bundle.row.state === "pending_price") {
      if (!allowedOnQuotations(session, "price_or_reject_quotation"))
        return forbidden();
    } else if (bundle.row.state === "priced") {
      if (!allowedOnQuotations(session, "decline_or_cancel_quotation"))
        return forbidden();
    } else {
      throw new QuotationError(
        "invalid_quotation_state",
        "quotation cannot be rejected in current state",
      );
    }
    const raw = await readJsonRecord(request);
    const reason = raw === null ? null : textOrNull(raw.reason);
    if (reason === null) {
      throw new QuotationError("missing_reason", "rejection requires a reason");
    }
    const now = new Date();
    await dbFor(env)
      .update(quotation)
      .set({ state: "rejected", rejectionReason: reason, updatedAt: now })
      .where(eq(quotation.id, quotationId));
    await recordFields(
      env,
      session.actor,
      "quotation",
      quotationId,
      [{ field: "state", before: bundle.row.state, after: "rejected" }],
      reason,
    );
    const fresh = await loadQuotationBundle(env, quotationId);
    if (!fresh) throw new QuotationError("quotation_not_found", quotationId);
    return json(
      { quotation: await buildQuotationView(env, fresh.row, fresh.lines) },
      200,
    );
  } catch (error) {
    if (error instanceof QuotationError) return quotationFail(error);
    if (isInputError(error)) return quotationFail(error);
    throw error;
  }
}

export async function cancelQuotation(
  env: Env,
  request: Request,
  quotationId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowedOnQuotations(session, "decline_or_cancel_quotation"))
    return forbidden();

  try {
    const bundle = await loadQuotationBundle(env, quotationId);
    if (!bundle) throw new QuotationError("quotation_not_found", quotationId);
    const customer = await readCustomer(env, bundle.row.customerId);
    if (
      !ownOrder(
        session.role,
        session.employeeId,
        customer?.salespersonId ?? null,
      )
    ) {
      return forbidden();
    }
    if (bundle.row.state !== "pending_price" && bundle.row.state !== "priced") {
      throw new QuotationError(
        "invalid_quotation_state",
        "only unconverted quotations can cancel",
      );
    }
    const raw = await readJsonRecord(request);
    const reason = raw === null ? null : textOrNull(raw.reason);
    const now = new Date();
    await dbFor(env)
      .update(quotation)
      .set({ state: "cancel", updatedAt: now })
      .where(eq(quotation.id, quotationId));
    await recordFields(
      env,
      session.actor,
      "quotation",
      quotationId,
      [{ field: "state", before: bundle.row.state, after: "cancel" }],
      reason,
    );
    const fresh = await loadQuotationBundle(env, quotationId);
    if (!fresh) throw new QuotationError("quotation_not_found", quotationId);
    return json(
      { quotation: await buildQuotationView(env, fresh.row, fresh.lines) },
      200,
    );
  } catch (error) {
    if (error instanceof QuotationError) return quotationFail(error);
    if (isInputError(error)) return quotationFail(error);
    throw error;
  }
}

export async function convertQuotation(
  env: Env,
  request: Request,
  quotationId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowedOnQuotations(session, "convert_quotation")) return forbidden();

  try {
    const bundle = await loadQuotationBundle(env, quotationId);
    if (!bundle) throw new QuotationError("quotation_not_found", quotationId);
    const customer = await readCustomer(env, bundle.row.customerId);
    if (
      !ownOrder(
        session.role,
        session.employeeId,
        customer?.salespersonId ?? null,
      )
    ) {
      return forbidden();
    }
    if (!customer || !customer.active) {
      throw new QuotationError(
        "invalid_customer",
        "customer does not exist or is inactive",
      );
    }
    if (bundle.row.state !== "priced") {
      throw new QuotationError(
        "quotation_not_convertible",
        "quotation must be priced and unexpired to convert",
      );
    }

    const raw = (await readJsonRecord(request)) ?? {};
    const productGroup = parseQuoteProductGroup(bundle.row.productGroup);
    const printType = parseQuotePrintType(bundle.row.printType);
    const isCustomGroup = isCustomOwnedGroup(productGroup);
    const brand = isCustomGroup
      ? null
      : (textOrNull(raw.brand) ?? bundle.row.brand);
    if (!isCustomGroup && brand === null) {
      throw new QuotationError(
        "missing_brand",
        "bulk stock quotation needs brand before conversion",
      );
    }

    const qtyOverrides = Array.isArray(raw.quantities)
      ? {}
      : (jsonRecord(raw.quantities) ?? {});
    const lineQuantities = new Map<string, number>();
    for (const line of bundle.lines) {
      if (line.unitPrice === null || line.moqMicros === null) {
        throw new QuotationError(
          "quotation_not_convertible",
          "line lacks price or MOQ",
        );
      }
      const requested =
        line.id in qtyOverrides
          ? parseQuoteQuantityMicros(qtyOverrides[line.id], productGroup)
          : line.quantityMicros;
      if (requested < line.moqMicros) {
        throw new QuotationError(
          "below_moq",
          `${line.productName} ordered qty is below quoted MOQ`,
        );
      }
      lineQuantities.set(line.id, requested);
    }

    for (const line of bundle.lines) {
      if (
        line.productId === null &&
        (await checkProductNameExists(env, line.productName))
      ) {
        throw new QuotationError(
          "duplicate_name",
          `product name "${line.productName}" already exists`,
        );
      }
    }

    const db = dbFor(env);
    const linkedProductIds = bundle.lines
      .map((line) => line.productId)
      .filter((id): id is string => id !== null);
    const linkedProducts =
      linkedProductIds.length === 0
        ? new Map<string, { fullName: string | null }>()
        : await readProducts(env, linkedProductIds);
    const createdProducts: {
      line: (typeof bundle.lines)[number];
      productId: string;
    }[] = [];
    for (let index = 0; index < bundle.lines.length; index += 1) {
      const line = bundle.lines[index]!;
      const rawSpec = parseJsonSpec(line.specJson);
      const linked =
        line.productId === null
          ? undefined
          : linkedProducts.get(line.productId);
      const specInput = parseProductInput({
        ...rawSpec,
        name: line.productName,
        fullName: linked?.fullName?.trim() || line.productName,
        productGroup,
        printType,
        sellingPrice: line.unitPrice,
        customerId: isCustomGroup ? customer.id : null,
        pendingPlateFee:
          index === 0 && printType === "offset" ? bundle.row.plateFee : 0,
      });
      const productRef = await mintOrPriceCatalogProductFromQuote(
        env,
        session.actor,
        {
          existingProductId: line.productId,
          specInput,
          sellingPrice: line.unitPrice!,
          pendingPlateFee:
            index === 0 && printType === "offset" ? bundle.row.plateFee : 0,
          reason: bundle.row.code,
        },
      );
      createdProducts.push({ line, productId: productRef.id });
    }

    const now = new Date();
    const orderType =
      printType === "no_print"
        ? null
        : printType === "rotogravure" && bundle.row.hasCylinder === true
          ? "reprint"
          : "new_print";
    const cylinderQuantity =
      printType === "rotogravure" && bundle.row.hasCylinder === false
        ? bundle.row.cylinderQuantity
        : 0;
    const cylinderUnitPrice =
      printType === "rotogravure" && bundle.row.hasCylinder === false
        ? bundle.row.cylinderUnitPrice
        : 0;
    const plateFee = printType === "offset" ? bundle.row.plateFee : 0;

    const lineDesignOverrides = Array.isArray(raw.designFileKeys)
      ? {}
      : (jsonRecord(raw.designFileKeys) ?? {});
    const { id: orderId, code: orderCode } = await persistOrderRecord(
      env,
      {
        quotationId: bundle.row.id,
        customerId: customer.id,
        brand,
        paymentMode: customer.paymentMode,
        orderType,
        designFileKey: bundle.row.designFileKey,
        note: bundle.row.note,
        tool: { cylinderQuantity, cylinderUnitPrice, plateFee },
        lines: createdProducts.map((item) => {
          const qtyMicros =
            lineQuantities.get(item.line.id) ?? item.line.quantityMicros;
          const lineDesign =
            printType === "no_print"
              ? null
              : (textOrNull(lineDesignOverrides[item.line.id]) ??
                bundle.row.designFileKey);
          return {
            productId: item.productId,
            productName: item.line.productName,
            productGroup,
            printType,
            quantityMicros: qtyMicros,
            unitPrice: item.line.unitPrice,
            deliveryDate: null,
            designFileKey: lineDesign,
            specJson: JSON.stringify({
              strictSize: false,
              ...parseJsonSpec(item.line.specJson),
            }),
          };
        }),
      },
      now,
    );
    for (const item of createdProducts) {
      await db
        .update(quotationLine)
        .set({ convertedProductId: item.productId, updatedAt: now })
        .where(eq(quotationLine.id, item.line.id));
    }

    await db
      .update(quotation)
      .set({ state: "converted", convertedOrderId: orderId, updatedAt: now })
      .where(eq(quotation.id, quotationId));
    await recordFields(env, session.actor, "quotation", quotationId, [
      { field: "state", before: "priced", after: "converted" },
      { field: "converted_order_id", before: null, after: orderCode },
    ]);

    const fresh = await loadQuotationBundle(env, quotationId);
    if (!fresh) throw new QuotationError("quotation_not_found", quotationId);
    return json(
      {
        quotation: await buildQuotationView(env, fresh.row, fresh.lines),
        orderId,
        orderCode,
      },
      201,
    );
  } catch (error) {
    if (error instanceof QuotationError) return quotationFail(error);
    if (error instanceof ProductError) return json({ error: error.code }, 400);
    if (isNameKeyConflict(error)) return json({ error: "duplicate_name" }, 409);
    if (isInputError(error)) return quotationFail(error);
    throw error;
  }
}
