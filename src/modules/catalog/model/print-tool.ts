import { isOneOf, isRecord } from "../../platform/model/record.ts";

export const PRINT_TOOL_LOCATIONS = [
  "vanphat",
  "trang_tin",
  "kien_tam",
  "tue_nhi",
] as const;

export type PrintToolLocation = (typeof PRINT_TOOL_LOCATIONS)[number];

const PRINT_TOOL_STOCK_DOCUMENTS = [
  "receipt",
  "delivery",
  "stock_ledger_entry",
] as const;

const PRINT_TOOL_CODE_LIMIT = 32;

export const PRINT_TOOL_PRODUCT_LIMIT = 200;

const PRINT_TOOL_CODE = /^[A-Za-z0-9_-]{1,32}$/;

type PrintToolInput = {
  product: string;
  partnerId: string | null;
  location: PrintToolLocation;
};

type PrintToolEditInput = {
  code: string;
  product: string;
  partnerId: string | null;
  location: PrintToolLocation;
};

type PrintToolCreateInput = {
  code: string;
  product: string;
  partnerId: string;
  location: PrintToolLocation;
};

export type PrintToolRow = PrintToolInput & {
  id: string;
  code: string;
  updatedAt: string;
};

export type FieldChange = {
  field: string;
  before: string | null;
  after: string | null;
};

type PrintToolErrorCode =
  | "invalid_print_tool_location"
  | "invalid_print_tool_customer"
  | "invalid_print_tool_product"
  | "invalid_print_tool_code"
  | "duplicate_print_tool_code"
  | "print_tool_is_cylinder"
  | "print_tool_not_stock";

export class PrintToolError extends Error {
  readonly code: PrintToolErrorCode;

  constructor(code: PrintToolErrorCode, message: string) {
    super(message);
    this.name = "PrintToolError";
    this.code = code;
  }
}

function isLocation(value: string): value is PrintToolLocation {
  return isOneOf(PRINT_TOOL_LOCATIONS, value);
}

function carriesPlate(record: Record<string, unknown>): boolean {
  if ("plate" in record) return true;
  return (
    record.kind === "plate" ||
    record.type === "plate" ||
    record.tool === "plate"
  );
}

function asRecord(raw: unknown): Record<string, unknown> {
  if (!isRecord(raw)) {
    throw new PrintToolError(
      "invalid_print_tool_product",
      "a print tool is an object",
    );
  }
  return raw;
}

function owns(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function parseLocation(value: unknown): PrintToolLocation {
  if (typeof value !== "string" || !isLocation(value)) {
    throw new PrintToolError(
      "invalid_print_tool_location",
      "a print tool location is one of the four codes",
    );
  }
  return value;
}

function normalizePrintToolCode(value: unknown): string {
  const code = typeof value === "string" ? value.trim() : "";
  if (code === "") {
    throw new PrintToolError(
      "invalid_print_tool_code",
      "a print tool needs an engraving code",
    );
  }
  if (!PRINT_TOOL_CODE.test(code)) {
    throw new PrintToolError(
      "invalid_print_tool_code",
      `a print tool code is 1 to ${PRINT_TOOL_CODE_LIMIT} letters, digits, hyphens, or underscores`,
    );
  }
  return code.toUpperCase();
}

function normalizeProductName(value: unknown): string {
  const product = typeof value === "string" ? value.trim() : "";
  if (product === "" || product.length > PRINT_TOOL_PRODUCT_LIMIT) {
    throw new PrintToolError(
      "invalid_print_tool_product",
      `a print tool product name is 1 to ${PRINT_TOOL_PRODUCT_LIMIT} characters`,
    );
  }
  return product;
}

function normalizeCustomer(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new PrintToolError(
      "invalid_print_tool_customer",
      "a print tool customer is a partner id",
    );
  }
  const partnerId = value.trim();
  return partnerId === "" ? null : partnerId;
}

export function parsePrintToolCreateInput(raw: unknown): PrintToolCreateInput {
  const record = asRecord(raw);
  if (carriesPlate(record)) {
    throw new PrintToolError(
      "print_tool_is_cylinder",
      "a print tool is a cylinder",
    );
  }
  const code = normalizePrintToolCode(record.code);
  const product = normalizeProductName(record.product);
  const partnerId = normalizeCustomer(record.partnerId);
  if (partnerId === null) {
    throw new PrintToolError(
      "invalid_print_tool_customer",
      "a print tool needs a customer",
    );
  }
  return { code, product, partnerId, location: parseLocation(record.location) };
}

export function parsePrintToolEditInput(
  raw: unknown,
  current: PrintToolRow,
): PrintToolEditInput {
  const record = asRecord(raw);
  if (carriesPlate(record)) {
    throw new PrintToolError(
      "print_tool_is_cylinder",
      "a print tool is a cylinder",
    );
  }
  return {
    code: owns(record, "code")
      ? normalizePrintToolCode(record.code)
      : current.code,
    product: normalizeProductName(
      owns(record, "product") ? record.product : current.product,
    ),
    partnerId: normalizeCustomer(
      owns(record, "partnerId") ? record.partnerId : current.partnerId,
    ),
    location: parseLocation(
      owns(record, "location") ? record.location : current.location,
    ),
  };
}

export function printToolChanges(
  before: PrintToolRow,
  after: PrintToolEditInput,
): FieldChange[] {
  const changes: FieldChange[] = [];
  const push = (field: string, from: string | null, to: string | null) => {
    if (from !== to) changes.push({ field, before: from, after: to });
  };
  push("code", before.code, after.code);
  push("product", before.product, after.product);
  push("partner_id", before.partnerId, after.partnerId);
  push("location", before.location, after.location);
  return changes;
}

export function refusePrintToolStockDocument(raw: unknown): never {
  const document = isRecord(raw) ? raw.document : null;
  const named =
    typeof document === "string" &&
    isOneOf(PRINT_TOOL_STOCK_DOCUMENTS, document)
      ? document
      : "stock document";
  throw new PrintToolError(
    "print_tool_not_stock",
    `a print tool writes no ${named}`,
  );
}
