import { isOneOf } from "./record.ts";

const CHANGE_ENTITIES = [
  "employee",
  "material",
  "partner",
  "print_tool",
  "product",
  "quotation",
  "quotation_line",
  "sales_order",
  "sales_order_line",
  "cash_voucher",
  "cash_voucher_line",
  "cash_transfer",
  "account_opening_balance",
  "blowing_film_sale",
  "film_purchase",
  "sales_tool_charge",
  "purchase_order",
  "purchase_order_line",
  "receipt",
  "print_job",
  "print_job_line",
  "work_order",
] as const;

export type ChangeEntity = (typeof CHANGE_ENTITIES)[number];

export type ChangeEntry = {
  entity: ChangeEntity;
  entityId: string;
  field: string;
  before: string | null;
  after: string | null;
  reason?: string | null;
};

type ChangeLogErrorCode = "empty_entity" | "empty_entity_id" | "empty_field";

export class ChangeLogError extends Error {
  readonly code: ChangeLogErrorCode;

  constructor(code: ChangeLogErrorCode, message: string) {
    super(message);
    this.name = "ChangeLogError";
    this.code = code;
  }
}

function required(
  value: unknown,
  code: ChangeLogErrorCode,
  label: string,
): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new ChangeLogError(code, `a change row needs a non-empty ${label}`);
  }
  return value.trim();
}

function optionalText(value: unknown, label: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new ChangeLogError("empty_field", `${label} is text or empty`);
  }
  return value;
}

function parseEntity(value: unknown): ChangeEntity {
  if (isOneOf(CHANGE_ENTITIES, value)) {
    return value;
  }
  throw new ChangeLogError(
    "empty_entity",
    `${String(value)} is not a logged entity`,
  );
}

export function assertChangeEntry(entry: ChangeEntry): Required<ChangeEntry> {
  if (entry === null || typeof entry !== "object") {
    throw new ChangeLogError("empty_entity", "a change row is an object");
  }
  return {
    entity: parseEntity(entry.entity),
    entityId: required(entry.entityId, "empty_entity_id", "entity id"),
    field: required(entry.field, "empty_field", "field"),
    before: optionalText(entry.before, "the value before"),
    after: optionalText(entry.after, "the value after"),
    reason: optionalText(entry.reason, "the reason"),
  };
}

export function isEdit(entry: Pick<ChangeEntry, "before" | "after">): boolean {
  return entry.before !== entry.after;
}
