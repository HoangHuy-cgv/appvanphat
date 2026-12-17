import type { ActionCode } from "../../access/public.ts";
import { listSupplierAllocations } from "../../cash/public.ts";
import {
  externalName,
  listMaterials,
  readBomLines,
  readPartner,
  readProducts,
  type CatalogMaterial,
  type CatalogPartner,
} from "../../catalog/public.ts";
import type { Env } from "../../platform/public.ts";
import { staleEditResponse } from "../../platform/public.ts";
import { syncPrintedFilmPrep } from "../../production/public.ts";
import { loadOrderView, type OrderView } from "../../sales/public.ts";
import {
  cancelPurchaseOrderRecord,
  closePurchaseOrderRecord,
  createPurchaseOrderRecord,
  editPurchaseOrderRecord,
  member,
  ORIGIN_LINE_KINDS,
  parseMicros,
  parsePrice,
  PURCHASE_LINE_KINDS,
  PURCHASE_ORIGINS,
  PURCHASE_UNITS,
  readAvailableFilmStock,
  readPurchaseOrderRecord,
  setPurchaseOrderInvoiced,
  STOCK_UNITS,
  SupplyError,
  type AvailableFilmStock,
  type PurchaseLineInput,
  type PurchaseOrderRecord,
  type PurchaseOrigin,
  type PurchaseUnit,
  type StockUnit,
} from "../../supply/public.ts";
import {
  filmMaterials,
  needOf,
  printedFilmNames,
  suggestLines,
} from "./suggest.ts";
import {
  allowed,
  isRecord,
  json,
  optionalText,
  readBody,
  requiredReason,
  withSession,
  type PurchaseSession,
} from "./session.ts";
import { loadViewContext, purchaseOrderView } from "./views.ts";

export function originAction(origin: PurchaseOrigin): ActionCode {
  return origin === "order"
    ? "create_order_driven_purchase_order"
    : "create_stock_driven_purchase_order";
}

export async function respondWithOrder(
  env: Env,
  id: string,
  status = 200,
): Promise<Response> {
  const record = await readPurchaseOrderRecord(env, id);
  if (!record) throw new SupplyError("purchase_order_not_found", id);
  const context = await loadViewContext(
    env,
    record.salesOrderId === null ? [] : [record.salesOrderId],
    [],
    record.lines.flatMap((line) =>
      line.salesOrderLineId === null ? [] : [line.salesOrderLineId],
    ),
  );
  return json({ order: purchaseOrderView(record, context) }, status);
}

export async function loadPurchaseOrder(
  env: Env,
  id: string,
): Promise<PurchaseOrderRecord> {
  const record = await readPurchaseOrderRecord(env, id);
  if (!record)
    throw new SupplyError(
      "purchase_order_not_found",
      `${id} names no purchase order`,
    );
  return record;
}

async function assertPurchaseSupplier(
  env: Env,
  supplierId: unknown,
  origin: PurchaseOrigin,
): Promise<string> {
  const id = optionalText(supplierId);
  if (id === null)
    throw new SupplyError(
      "invalid_partner",
      "a purchase order names its supplier",
    );
  const partner = await readPartner(env, id);
  const kindOk =
    origin === "order"
      ? partner?.supplierKind === "printed_film" ||
        partner?.supplierKind === "material"
      : partner?.supplierKind === "material";
  if (!partner || !partner.active || !partner.isSupplier || !kindOk) {
    throw new SupplyError(
      "invalid_partner",
      `${id} is no active supplier for an ${origin} purchase`,
    );
  }
  return partner.id;
}

type LineContext = {
  origin: PurchaseOrigin;
  order: OrderView | null;
  materials: Map<string, CatalogMaterial>;
  bom: Map<string, { materialId: string; quantityMicros: number }[]>;
  stockProducts: Map<string, { name: string; group: string }>;
};

function lineFail(message: string): never {
  throw new SupplyError("invalid_purchase_line", message);
}

function parseLine(raw: unknown, context: LineContext): PurchaseLineInput {
  if (!isRecord(raw)) lineFail("a purchase line is an object");
  const item = raw;
  if (
    !member(PURCHASE_LINE_KINDS, item.kind) ||
    !ORIGIN_LINE_KINDS[context.origin].includes(item.kind)
  ) {
    lineFail(`${String(item.kind)} is not a ${context.origin} purchase line`);
  }
  const kind = item.kind;
  const id = optionalText(item.id);
  let fullName = optionalText(item.fullName);
  const unitPrice = parsePrice(item.unitPrice);
  const materialId = optionalText(item.materialId);
  const productId = optionalText(item.productId);
  let unit: StockUnit;
  let salesOrderLineId: string | null = null;
  let name = optionalText(item.name);

  if (context.origin === "order") {
    const order = context.order;
    const salesLine = order?.lines.find(
      (line) => line.id === optionalText(item.salesOrderLineId),
    );
    if (!order || !salesLine)
      lineFail("an order purchase line names a line of its sales order");
    if (productId !== null && productId !== salesLine.productId)
      lineFail("the product follows the sales line");
    const need = needOf(salesLine);
    if (need.kind === "missing_route")
      throw new SupplyError("missing_route", `${order.code} has no route yet`);
    if (need.kind !== kind)
      lineFail(`${salesLine.productName} takes a ${need.kind} line`);
    unit = need.unit;
    salesOrderLineId = salesLine.id;
    if (kind === "printed_film") {
      const films = filmMaterials(
        context.bom.get(salesLine.productId) ?? [],
        context.materials,
      );
      if (
        materialId === null ||
        !films.some((film) => film.id === materialId)
      ) {
        lineFail("printed film selects a film of the product's BOM");
      }
    } else if (materialId !== null) {
      lineFail("a pouch line carries no material");
    }
    name ??= salesLine.productName;
    if (fullName === null) {
      if (kind === "pouch") {
        fullName = externalName(
          salesLine.productFullName,
          salesLine.productName,
        );
      } else {
        const film =
          materialId === null ? undefined : context.materials.get(materialId);
        fullName =
          film === undefined
            ? externalName(salesLine.productFullName, salesLine.productName)
            : printedFilmNames(film, {
                name: salesLine.productName,
                fullName: salesLine.productFullName,
              }).fullName;
      }
    }
    return {
      id,
      kind,
      materialId: kind === "printed_film" ? materialId : null,
      productId: salesLine.productId,
      salesOrderLineId,
      name,
      fullName,
      unit,
      quantityMicros: parseMicros(item.quantity, unit),
      unitPrice,
    };
  }

  const material =
    materialId === null ? undefined : context.materials.get(materialId);
  if (!material || !material.active)
    lineFail("a stock purchase line names an active material");
  if (kind === "printed_film") {
    const product =
      productId === null ? undefined : context.stockProducts.get(productId);
    if (!product || product.group !== "tui_ngcs")
      lineFail("stock printed film belongs to a tui_ngcs product");
    const films = filmMaterials(
      context.bom.get(productId ?? "") ?? [],
      context.materials,
    );
    if (!films.some((film) => film.id === material.id))
      lineFail("printed film selects a film of the product's BOM");
  } else if (productId !== null) {
    lineFail(`a ${kind} line carries no product`);
  }
  if (kind === "plain_film" && material.group !== "film")
    lineFail("plain film names a film material");
  if (kind === "accessory" && material.group === "film")
    lineFail("an accessory line names a non-film material");
  const rawUnit = item.unit ?? material.unit;
  if (!member(STOCK_UNITS, rawUnit))
    lineFail("a stock purchase line names its unit");
  unit = rawUnit;
  return {
    id,
    kind,
    materialId: material.id,
    productId: kind === "printed_film" ? productId : null,
    salesOrderLineId: null,
    name: name ?? material.name,
    fullName: fullName ?? externalName(material.fullName, material.name),
    unit,
    quantityMicros: parseMicros(item.quantity, unit),
    unitPrice,
  };
}

async function lineContext(
  env: Env,
  origin: PurchaseOrigin,
  order: OrderView | null,
  rawLines: unknown[],
): Promise<LineContext> {
  const materials = new Map(
    (await listMaterials(env)).map((material) => [material.id, material]),
  );
  const productIds = new Set<string>();
  for (const line of order?.lines ?? []) productIds.add(line.productId);
  for (const raw of rawLines) {
    if (isRecord(raw)) {
      const id = optionalText(raw.productId);
      if (id !== null) productIds.add(id);
    }
  }
  const [bom, products] = await Promise.all([
    readBomLines(env, [...productIds]),
    readProducts(env, [...productIds]),
  ]);
  const stockProducts = new Map(
    [...products.values()]
      .filter((product) => product.active)
      .map((product) => [
        product.id,
        { name: product.name, group: product.productGroup },
      ]),
  );
  return { origin, order, materials, bom, stockProducts };
}

async function linkedOrder(
  env: Env,
  salesOrderId: string | null,
): Promise<OrderView | null> {
  if (salesOrderId === null) return null;
  const order = await loadOrderView(env, salesOrderId);
  if (!order)
    throw new SupplyError(
      "order_not_found",
      `${salesOrderId} names no sales order`,
    );
  if (order.state !== "sale")
    throw new SupplyError(
      "invalid_order_state",
      `${order.code} is not confirmed`,
    );
  if (order.lines.some((line) => needOf(line).kind === "missing_route")) {
    throw new SupplyError("missing_route", `${order.code} has no route yet`);
  }
  return order;
}

function rawLinesOf(body: Record<string, unknown>): unknown[] {
  if (!Array.isArray(body.lines) || body.lines.length === 0) {
    throw new SupplyError(
      "invalid_purchase_line",
      "a purchase order carries at least one line",
    );
  }
  return body.lines;
}

function purchaseUnitFor(
  origin: PurchaseOrigin,
  lines: readonly PurchaseLineInput[],
  materials: Map<string, CatalogMaterial>,
): PurchaseUnit {
  if (origin === "order") return "van_phat";
  let resin = false;
  let other = false;
  for (const line of lines) {
    const material =
      line.materialId === null ? undefined : materials.get(line.materialId);
    if (material?.kind === "resin" || material?.kind === "additive")
      resin = true;
    else other = true;
  }
  if (resin && other) {
    throw new SupplyError(
      "invalid_unit",
      "a stock purchase mixes resin with another warehouse",
    );
  }
  return resin ? "blowing_machine" : "van_phat";
}

export function createPurchaseOrder(
  env: Env,
  request: Request,
): Promise<Response> {
  return withSession(env, request, { screen: true }, async (session) => {
    const body = await readBody(request);
    if (!member(PURCHASE_ORIGINS, body.origin))
      throw new SupplyError("invalid_origin", "origin is order or stock");
    const origin = body.origin;
    if (!allowed(session, originAction(origin)))
      return json({ error: "no_permission" }, 403);
    const salesOrderId = optionalText(body.salesOrderId);
    if ((origin === "order") !== (salesOrderId !== null)) {
      throw new SupplyError(
        "invalid_origin",
        "an order purchase links one sales order and a stock purchase none",
      );
    }
    const requestedUnit = body.unit ?? null;
    if (requestedUnit !== null && !member(PURCHASE_UNITS, requestedUnit)) {
      throw new SupplyError(
        "invalid_unit",
        "unit is van_phat or blowing_machine",
      );
    }
    const supplierId = await assertPurchaseSupplier(
      env,
      body.supplierId,
      origin,
    );
    const order = await linkedOrder(env, salesOrderId);
    const rawLines = rawLinesOf(body);
    const context = await lineContext(env, origin, order, rawLines);
    const lines = rawLines.map((raw) => ({
      ...parseLine(raw, context),
      id: null,
    }));
    const unit = purchaseUnitFor(origin, lines, context.materials);
    if (requestedUnit !== null && requestedUnit !== unit) {
      const which =
        origin === "order" ? "an order purchase" : "a stock purchase";
      throw new SupplyError(
        "invalid_unit",
        `${which} with these lines books to ${unit}`,
      );
    }
    const record = await createPurchaseOrderRecord(
      env,
      session.actor,
      session.employeeId,
      {
        origin,
        salesOrderId,
        supplierId,
        unit,
        note: optionalText(body.note),
        lines,
      },
    );
    const printedLineIds = record.lines
      .filter(
        (line) =>
          line.kind === "printed_film" && line.salesOrderLineId !== null,
      )
      .flatMap((line) =>
        line.salesOrderLineId === null ? [] : [line.salesOrderLineId],
      );
    if (printedLineIds.length > 0) {
      await syncPrintedFilmPrep(env, {
        purchaseOrderId: record.id,
        salesOrderLineIds: printedLineIds,
        status: "ordered",
      });
    }
    return respondWithOrder(env, record.id, 201);
  });
}

export function getPurchaseOrder(
  env: Env,
  request: Request,
  id: string,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "see_supplier_prices_and_payables" },
    async () => respondWithOrder(env, (await loadPurchaseOrder(env, id)).id),
  );
}

async function guarded(
  env: Env,
  request: Request,
  id: string,
  run: (
    session: PurchaseSession,
    record: PurchaseOrderRecord,
    body: Record<string, unknown>,
  ) => Promise<void>,
  opts?: { staleEdit?: boolean },
): Promise<Response> {
  return withSession(env, request, { screen: true }, async (session) => {
    const record = await loadPurchaseOrder(env, id);
    if (!allowed(session, originAction(record.origin)))
      return json({ error: "no_permission" }, 403);
    const body = await readBody(request);
    if (opts?.staleEdit === true) {
      const stale = staleEditResponse(body.updatedAt, record.updatedAt);
      if (stale) return stale;
    }
    await run(session, record, body);
    return respondWithOrder(env, record.id);
  });
}

export function editPurchaseOrder(
  env: Env,
  request: Request,
  id: string,
): Promise<Response> {
  return guarded(
    env,
    request,
    id,
    async (session, record, body) => {
      const reason = requiredReason(body.reason);
      const order = await linkedOrder(env, record.salesOrderId);
      const rawLines = rawLinesOf(body);
      const context = await lineContext(env, record.origin, order, rawLines);
      const lines = rawLines.map((raw) => parseLine(raw, context));
      const unit = purchaseUnitFor(record.origin, lines, context.materials);
      if (unit !== record.unit) {
        throw new SupplyError(
          "invalid_unit",
          `${record.code} books to ${record.unit}`,
        );
      }
      const note = Object.hasOwn(body, "note")
        ? optionalText(body.note)
        : record.note;
      await editPurchaseOrderRecord(
        env,
        session.actor,
        record,
        { note, lines },
        reason,
      );
    },
    { staleEdit: true },
  );
}

export function closePurchaseOrder(
  env: Env,
  request: Request,
  id: string,
): Promise<Response> {
  return guarded(env, request, id, (session, record) =>
    closePurchaseOrderRecord(env, session.actor, record),
  );
}

async function postedPaidFor(
  env: Env,
  referenceType: "purchase_order" | "print_job",
  id: string,
): Promise<number> {
  const allocations = await listSupplierAllocations(env);
  return allocations
    .filter(
      (line) =>
        line.state === "posted" &&
        line.referenceType === referenceType &&
        line.referenceId === id,
    )
    .reduce((sum, line) => sum + line.allocatedAmount, 0);
}

export function cancelPurchaseOrder(
  env: Env,
  request: Request,
  id: string,
): Promise<Response> {
  return guarded(env, request, id, async (session, record, body) => {
    const paid = await postedPaidFor(env, "purchase_order", record.id);
    await cancelPurchaseOrderRecord(
      env,
      session.actor,
      record,
      paid,
      requiredReason(body.reason),
    );
  });
}

function parseInvoiceNumber(
  value: unknown,
  code: "invalid_purchase_order_state",
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string")
    throw new SupplyError(code, "invoiceNumber is text or null");
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export function togglePurchaseOrderInvoiced(
  env: Env,
  request: Request,
  id: string,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "see_supplier_prices_and_payables" },
    async (session) => {
      const record = await loadPurchaseOrder(env, id);
      const body = await readBody(request);
      if (typeof body.invoiced !== "boolean")
        throw new SupplyError(
          "invalid_purchase_order_state",
          "invoiced is true or false",
        );
      if (record.state === "cancel")
        throw new SupplyError(
          "invalid_purchase_order_state",
          `${record.code} is cancelled`,
        );
      await setPurchaseOrderInvoiced(
        env,
        session.actor,
        record,
        body.invoiced,
        parseInvoiceNumber(body.invoiceNumber, "invalid_purchase_order_state"),
      );
      return respondWithOrder(env, record.id);
    },
  );
}

export function suggestForSalesOrder(
  env: Env,
  request: Request,
  salesOrderId: string,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "create_order_driven_purchase_order" },
    async () => {
      const order = await loadOrderView(env, salesOrderId);
      if (!order)
        throw new SupplyError(
          "order_not_found",
          `${salesOrderId} names no sales order`,
        );
      if (order.state !== "sale")
        throw new SupplyError(
          "invalid_order_state",
          `${order.code} is not confirmed`,
        );
      const [bom, materials, availableFilmStock] = await Promise.all([
        readBomLines(
          env,
          order.lines.map((line) => line.productId),
        ),
        listMaterials(env),
        readAvailableFilmStock(env),
      ]);
      const suggestion = suggestLines(
        order.lines,
        bom,
        new Map(materials.map((material) => [material.id, material])),
      );
      return json(
        {
          salesOrder: {
            id: order.id,
            code: order.code,
            customer: order.customer,
            brand: order.brand,
          },
          blockedBy: suggestion.blockedBy,
          lines: suggestion.lines,
          availableFilmStock,
        },
        200,
      );
    },
  );
}

export function optionsDataOf(reads: {
  partners: readonly CatalogPartner[];
  materials: readonly CatalogMaterial[];
  availableFilmStock?: readonly AvailableFilmStock[];
}) {
  return {
    suppliers: reads.partners
      .filter((partner) => partner.isSupplier && partner.active)
      .map((partner) => ({
        id: partner.id,
        code: partner.code,
        name: partner.name,
        supplierKind: partner.supplierKind,
        paymentMode: partner.paymentMode ?? "prepaid",
      })),
    materials: reads.materials
      .filter((material) => material.active)
      .map((material) => ({
        id: material.id,
        code: material.code,
        name: material.name,
        fullName: material.fullName,
        group: material.group,
        unit: material.unit,
      })),
    availableFilmStock: reads.availableFilmStock ?? [],
  };
}
