import {
  ProductError,
  checkProductNameExists,
  hasBrandInName,
  parseProductInput,
  readCustomer,
  readProducts,
  type ProductInput,
  type ProductSpec,
} from "../../catalog/public.ts";
import { textOrNull, type Env } from "../../platform/public.ts";
import { isCustomOwnedGroup, SalesError } from "../model/order.ts";
import {
  QuotationError,
  parseColorCount,
  parseQuotePrintType,
  parseQuoteProductGroup,
  parseQuoteQuantityMicros,
} from "../model/quotation.ts";
import { hasMixedPhysicalSpecs } from "./order-create-input.ts";
import { jsonRecord, ownOrder } from "./session.ts";
import { resolveDesignFileKey } from "./uploads.ts";

type ParsedQuoteLine = {
  productId: string | null;
  productName: string;
  quantityMicros: number;
  specInput: ProductInput & { strictSize: boolean };
};

export async function parseQuotePayload(
  env: Env,
  session: { role: string; employeeId: string },
  raw: Record<string, unknown>,
) {
  const customerId =
    typeof raw.customerId === "string" ? raw.customerId.trim() : "";
  if (customerId === "") {
    throw new QuotationError(
      "invalid_customer",
      "quotation must name a customer",
    );
  }
  const customer = await readCustomer(env, customerId);
  if (!customer || !customer.active) {
    throw new QuotationError(
      "invalid_customer",
      `${customerId} is not an active customer`,
    );
  }
  if (!ownOrder(session.role, session.employeeId, customer.salespersonId)) {
    throw new QuotationError(
      "invalid_customer",
      "customer belongs to another salesperson",
    );
  }

  const productGroup = parseQuoteProductGroup(raw.productGroup);
  const printType = parseQuotePrintType(raw.printType);
  const hasCylinder =
    printType === "rotogravure"
      ? typeof raw.hasCylinder === "boolean"
        ? raw.hasCylinder
        : (() => {
            throw new QuotationError(
              "invalid_tool_charge",
              "rotogravure quote requires hasCylinder flag",
            );
          })()
      : null;
  const colorCount = parseColorCount(printType, hasCylinder, raw.colorCount);
  const isCustomGroup = isCustomOwnedGroup(productGroup);
  const brand = textOrNull(raw.brand);
  const rawDesignKey =
    printType === "no_print" ? null : textOrNull(raw.designFileKey);
  let designFileKey: string | null = rawDesignKey;
  if (rawDesignKey !== null && rawDesignKey.startsWith("design-file-")) {
    try {
      designFileKey = await resolveDesignFileKey(env, rawDesignKey);
    } catch (error) {
      if (error instanceof SalesError)
        throw new QuotationError("invalid_design_file", error.message);
      throw error;
    }
  }
  const note = textOrNull(raw.note);

  const rawLines = Array.isArray(raw.lines) ? raw.lines : [];
  if (rawLines.length === 0) {
    throw new QuotationError(
      "empty_order",
      "quotation needs at least one product line",
    );
  }

  const existingIds = rawLines
    .map((line) => {
      const record = jsonRecord(line);
      return record !== null && typeof record.productId === "string"
        ? record.productId.trim()
        : "";
    })
    .filter((id) => id !== "");
  const catalogProducts = await readProducts(env, existingIds);

  const seenNames = new Set<string>();
  const parsedLines: ParsedQuoteLine[] = [];
  for (const item of rawLines) {
    if (item === null || typeof item !== "object") {
      throw new QuotationError(
        "invalid_spec",
        "quotation line must be an object",
      );
    }
    const line = jsonRecord(item) ?? {};
    const strictSize = jsonRecord(line.spec)?.strictSize ?? line.strictSize;
    if (strictSize !== undefined && typeof strictSize !== "boolean") {
      throw new QuotationError("invalid_spec", "strictSize must be a boolean");
    }
    const quantityMicros = parseQuoteQuantityMicros(
      line.quantity,
      productGroup,
    );
    const productId =
      typeof line.productId === "string" && line.productId.trim() !== ""
        ? line.productId.trim()
        : null;

    if (productId !== null) {
      const existing = catalogProducts.get(productId);
      if (!existing || !existing.active) {
        throw new QuotationError(
          "invalid_spec",
          `${productId} names no active catalog product`,
        );
      }
      if (existing.sellingPrice !== null) {
        throw new QuotationError(
          "invalid_spec",
          `${existing.name} already has a catalog selling price - order directly on a sales order`,
        );
      }
      if (existing.productGroup !== productGroup) {
        throw new QuotationError(
          "mixed_product_group",
          "line productGroup differs from quotation header",
        );
      }
      if (existing.printType !== printType) {
        throw new QuotationError(
          "mixed_print_type",
          "line printType differs from quotation header",
        );
      }
      if (
        isCustomGroup &&
        existing.customerId !== null &&
        existing.customerId !== customer.id
      ) {
        throw new QuotationError(
          "invalid_spec",
          "product belongs to another customer",
        );
      }
      parsedLines.push({
        productId: existing.id,
        productName: existing.name,
        quantityMicros,
        specInput: {
          name: existing.name,
          fullName: existing.fullName,
          ...existing.spec,
          strictSize: strictSize ?? false,
          sellingPrice: null,
          silkPrintPrice: null,
          customerId: isCustomGroup ? customer.id : null,
          pendingPlateFee: existing.pendingPlateFee,
        },
      });
      continue;
    }

    const rawName =
      typeof line.productName === "string" ? line.productName.trim() : "";
    const specRaw =
      line.spec !== null &&
      typeof line.spec === "object" &&
      !Array.isArray(line.spec)
        ? (jsonRecord(line.spec) ?? line)
        : line;
    let specInput: ProductInput;
    const lineName = rawName || specRaw.name;
    try {
      specInput = parseProductInput({
        ...specRaw,
        materialSpec: specRaw.materialSpec ?? raw.materialSpec ?? null,
        name: lineName,
        fullName: specRaw.fullName ?? lineName,
        productGroup,
        printType,
        sellingPrice: null,
        customerId: isCustomGroup ? customer.id : null,
        pendingPlateFee: 0,
      });
    } catch (error) {
      if (error instanceof ProductError) {
        throw new QuotationError("invalid_spec", error.message);
      }
      throw error;
    }
    if (isCustomGroup) {
      if (brand === null) {
        throw new QuotationError(
          "missing_brand",
          "custom quotation requires a customer brand",
        );
      }
      if (!hasBrandInName(specInput.name, brand)) {
        throw new QuotationError(
          "invalid_spec",
          `product name "${specInput.name}" must contain the brand "${brand}"`,
        );
      }
    }
    const folded = specInput.name.toLowerCase();
    if (
      seenNames.has(folded) ||
      (await checkProductNameExists(env, specInput.name))
    ) {
      throw new QuotationError(
        "duplicate_name",
        `product name "${specInput.name}" already exists`,
      );
    }
    seenNames.add(folded);
    parsedLines.push({
      productId: null,
      productName: specInput.name,
      quantityMicros,
      specInput: { ...specInput, strictSize: strictSize ?? false },
    });
  }

  if (isCustomGroup && parsedLines.length > 1) {
    const asSpec = (input: ProductInput): ProductSpec => {
      const {
        name: _n,
        sellingPrice: _s,
        customerId: _c,
        pendingPlateFee: _p,
        ...spec
      } = input;
      return spec;
    };
    if (
      hasMixedPhysicalSpecs(parsedLines.map((line) => asSpec(line.specInput)))
    ) {
      throw new QuotationError(
        "mixed_spec",
        "custom quotation lines must share one physical spec (print variants only)",
      );
    }
  }

  return {
    customer,
    brand,
    productGroup,
    printType,
    hasCylinder,
    colorCount,
    designFileKey,
    note,
    parsedLines,
  };
}
