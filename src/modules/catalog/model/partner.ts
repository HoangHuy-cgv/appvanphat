import { displayName, legalName } from "./name.ts";
import { isRecord } from "../../platform/model/record.ts";
import { optionalText } from "./text.ts";

export const PAYMENT_MODES = ["prepaid", "postpaid", "credit"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const PARTNER_STATUSES = ["active", "inactive"] as const;
export type PartnerStatus = (typeof PARTNER_STATUSES)[number];

const PARTNER_ROLES = ["customer", "supplier"] as const;
export type PartnerRole = (typeof PARTNER_ROLES)[number];

export const SUPPLIER_KINDS = ["printed_film", "material", "silk"] as const;
export type SupplierKind = (typeof SUPPLIER_KINDS)[number];

export type CustomerRole = {
  salespersonId: string | null;
};

export type SupplierRole = {
  kind: SupplierKind;
};

export type PartnerInput = {
  name: string;
  fullName: string | null;
  taxCode: string | null;
  contactName: string | null;
  contactPhone: string | null;
  shippingAddress: string | null;
  brands: string[];
  paymentMode: PaymentMode;
  customer: CustomerRole | null;
  supplier: SupplierRole | null;
};

export type PartnerSnapshot = {
  name: string;
  fullName: string | null;
  taxCode: string | null;
  contactName: string | null;
  contactPhone: string | null;
  shippingAddress: string | null;
  brands: string[];
  paymentMode: PaymentMode;
  customer: CustomerRole | null;
  supplier: SupplierRole | null;
};

export type PartnerRow = PartnerSnapshot & {
  id: string;
  code: string;
  taxCode: string | null;
  status: PartnerStatus;
  updatedAt: string;
};

export type FieldChange = {
  field: string;
  before: string | null;
  after: string | null;
};

type PartnerErrorCode =
  | "invalid_name"
  | "invalid_full_name"
  | "invalid_tax_code"
  | "invalid_brands"
  | "invalid_roles"
  | "no_role"
  | "invalid_payment_mode"
  | "invalid_salesperson"
  | "invalid_supplier_kind"
  | "supplier_silk_needs_credit"
  | "invalid_contact_phone";

export class PartnerError extends Error {
  readonly code: PartnerErrorCode;

  constructor(code: PartnerErrorCode, message: string) {
    super(message);
    this.name = "PartnerError";
    this.code = code;
  }
}

type FieldOwner = "customer" | "supplier" | "shared";

export type RoleActions = { customer: boolean; supplier: boolean };

export const NAME_LIMIT = 200;

export function isPaymentMode(value: unknown): value is PaymentMode {
  return value === "prepaid" || value === "postpaid" || value === "credit";
}

function isSupplierKind(value: unknown): value is SupplierKind {
  return value === "printed_film" || value === "material" || value === "silk";
}

function parsePaymentMode(value: unknown): PaymentMode {
  if (value === undefined || value === null || value === "") return "prepaid";
  if (!isPaymentMode(value)) {
    throw new PartnerError(
      "invalid_payment_mode",
      "payment mode is prepaid, postpaid, or credit",
    );
  }
  return value;
}

function parseSalesperson(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || value.trim() === "") {
    throw new PartnerError(
      "invalid_salesperson",
      "an assigned salesperson is an employee id or empty",
    );
  }
  return value;
}

function parseFullName(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new PartnerError("invalid_full_name", "a full name is text or empty");
  }
  const trimmed = legalName(value);
  if (trimmed.length > NAME_LIMIT) {
    throw new PartnerError(
      "invalid_full_name",
      `a partner full name is at most ${NAME_LIMIT} characters`,
    );
  }
  return trimmed === "" ? null : trimmed;
}

function parseTaxCode(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new PartnerError("invalid_tax_code", "a tax code is text or empty");
  }
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function parseContactPhone(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new PartnerError(
      "invalid_contact_phone",
      "a contact phone is text or empty",
    );
  }
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (!/^\+?[0-9\s.\-]+$/.test(trimmed)) {
    throw new PartnerError(
      "invalid_contact_phone",
      "a contact phone uses an optional leading plus, digits, spaces, dots, and dashes",
    );
  }
  const digits = trimmed.replace(/\D/g, "").length;
  if (digits < 8 || digits > 15) {
    throw new PartnerError(
      "invalid_contact_phone",
      "a contact phone has 8 to 15 digits",
    );
  }
  return trimmed;
}

function parseBrands(value: unknown): string[] {
  if (value === null || value === undefined || value === "") return [];
  const rawList: unknown[] = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[,\n]/)
      : (() => {
          throw new PartnerError(
            "invalid_brands",
            "brands is a list of text labels",
          );
        })();
  const seen = new Set<string>();
  const brands: string[] = [];
  for (const entry of rawList) {
    if (typeof entry !== "string") {
      throw new PartnerError("invalid_brands", "each brand is text");
    }
    const clean = displayName(entry);
    if (clean === "") continue;
    if (clean.length > 100) {
      throw new PartnerError(
        "invalid_brands",
        "each brand is at most 100 characters",
      );
    }
    const folded = clean.toLowerCase();
    if (!seen.has(folded)) {
      seen.add(folded);
      brands.push(clean);
    }
  }
  if (brands.length > 20) {
    throw new PartnerError(
      "invalid_brands",
      "a customer stores at most 20 suggested brands",
    );
  }
  return brands;
}

function parseRoles(value: unknown): PartnerRole[] {
  if (!Array.isArray(value)) {
    throw new PartnerError(
      "invalid_roles",
      "roles is an array of customer and supplier",
    );
  }
  const roles: PartnerRole[] = [];
  for (const entry of value) {
    if (entry !== "customer" && entry !== "supplier") {
      throw new PartnerError(
        "invalid_roles",
        `${String(entry)} is not a partner role`,
      );
    }
    if (!roles.includes(entry)) roles.push(entry);
  }
  if (roles.length === 0) {
    throw new PartnerError("no_role", "a partner holds at least one role");
  }
  return roles;
}

export function parsePartnerInput(raw: unknown): PartnerInput {
  if (!isRecord(raw)) {
    throw new PartnerError("invalid_name", "a partner is an object");
  }
  const record = raw;
  const fullName = parseFullName(record.fullName);
  if (fullName === null) {
    throw new PartnerError(
      "invalid_full_name",
      `a partner full name is 1 to ${NAME_LIMIT} characters`,
    );
  }
  const name = typeof record.name === "string" ? displayName(record.name) : "";
  if (name === "" || name.length > NAME_LIMIT) {
    throw new PartnerError(
      "invalid_name",
      `a partner name is 1 to ${NAME_LIMIT} characters`,
    );
  }
  const taxCode = parseTaxCode(record.taxCode);
  const roles = parseRoles(record.roles);
  const brands = roles.includes("customer") ? parseBrands(record.brands) : [];
  const contactName = optionalText(record.contactName);
  const contactPhone = parseContactPhone(record.contactPhone);
  const shippingAddress = roles.includes("customer")
    ? optionalText(record.shippingAddress)
    : null;
  const paymentMode = parsePaymentMode(
    record.paymentMode ??
      record.customerPaymentMode ??
      record.supplierPaymentMode,
  );
  let customer: CustomerRole | null = null;
  let supplier: SupplierRole | null = null;
  if (roles.includes("customer")) {
    customer = {
      salespersonId: parseSalesperson(record.salespersonId),
    };
  }
  if (roles.includes("supplier")) {
    const kind = record.supplierKind;
    if (!isSupplierKind(kind)) {
      throw new PartnerError(
        "invalid_supplier_kind",
        "a supplier kind is printed film, material, or silk",
      );
    }
    if (kind === "silk" && paymentMode === "prepaid") {
      throw new PartnerError(
        "supplier_silk_needs_credit",
        "a silk supplier is always credit",
      );
    }
    supplier = { kind };
  }
  return {
    name,
    fullName,
    taxCode,
    contactName,
    contactPhone,
    shippingAddress,
    brands,
    paymentMode: supplier?.kind === "silk" ? "credit" : paymentMode,
    customer,
    supplier,
  };
}

export function resolvePartnerPatchRaw(
  raw: unknown,
  before: PartnerSnapshot,
  actions: RoleActions,
): unknown {
  if (!isRecord(raw) || !Array.isArray(raw.roles)) {
    return raw;
  }
  const record: Record<string, unknown> = { ...raw };
  const roles: unknown[] = [...raw.roles];
  if (
    !actions.supplier &&
    before.supplier !== null &&
    !roles.includes("supplier") &&
    !("supplierKind" in record)
  ) {
    roles.push("supplier");
    record.supplierKind = before.supplier.kind;
  }
  if (
    !actions.customer &&
    before.customer !== null &&
    !roles.includes("customer") &&
    !("salespersonId" in record) &&
    !("brands" in record) &&
    !("shippingAddress" in record)
  ) {
    roles.push("customer");
    record.salespersonId = before.customer.salespersonId;
    record.brands = before.brands;
    record.shippingAddress = before.shippingAddress;
  }
  if (
    before.supplier?.kind === "silk" &&
    roles.includes("supplier") &&
    (record.supplierKind === undefined || record.supplierKind === "")
  ) {
    record.supplierKind = "silk";
  }
  if (
    before.supplier?.kind === "silk" &&
    record.supplierKind === "silk" &&
    (record.paymentMode === undefined || record.paymentMode === "")
  ) {
    record.paymentMode = before.paymentMode;
  }
  if (
    !("paymentMode" in record) &&
    !("customerPaymentMode" in record) &&
    !("supplierPaymentMode" in record)
  )
    record.paymentMode = before.paymentMode;
  if (!("contactName" in record)) record.contactName = before.contactName;
  if (!("contactPhone" in record)) record.contactPhone = before.contactPhone;
  if (!("shippingAddress" in record))
    record.shippingAddress = before.shippingAddress;
  record.roles = roles;
  return record;
}

export function rolesOf(partner: {
  customer: unknown;
  supplier: unknown;
}): PartnerRole[] {
  const roles: PartnerRole[] = [];
  if (partner.customer !== null) roles.push("customer");
  if (partner.supplier !== null) roles.push("supplier");
  return roles;
}

function holdsRoleAction(role: PartnerRole, actions: RoleActions): boolean {
  return role === "customer" ? actions.customer : actions.supplier;
}

export function holdsAnyRoleAction(
  roles: readonly PartnerRole[],
  actions: RoleActions,
): boolean {
  return roles.some((role) => holdsRoleAction(role, actions));
}

export function holdsEveryRoleAction(
  roles: readonly PartnerRole[],
  actions: RoleActions,
): boolean {
  return (
    roles.length > 0 && roles.every((role) => holdsRoleAction(role, actions))
  );
}

export function fieldOwner(field: string): FieldOwner {
  if (
    field === "customer" ||
    field === "salesperson_id" ||
    field === "brands" ||
    field === "shipping_address"
  ) {
    return "customer";
  }
  if (field === "supplier" || field === "supplier_kind") {
    return "supplier";
  }
  return "shared";
}

export function refusedChanges(
  changes: readonly FieldChange[],
  actions: RoleActions,
): FieldChange[] {
  return changes.filter((change) => {
    const owner = fieldOwner(change.field);
    if (owner === "customer") return !actions.customer;
    if (owner === "supplier") return !actions.supplier;
    return false;
  });
}

function roleChange(
  role: PartnerRole,
  before: boolean,
  after: boolean,
): FieldChange | null {
  if (before === after) return null;
  return {
    field: role,
    before: before ? role : null,
    after: after ? role : null,
  };
}

export function partnerChanges(
  before: PartnerSnapshot,
  after: PartnerInput,
): FieldChange[] {
  const changes: FieldChange[] = [];
  if (before.name !== after.name) {
    changes.push({ field: "name", before: before.name, after: after.name });
  }
  if (before.fullName !== after.fullName) {
    changes.push({
      field: "full_name",
      before: before.fullName,
      after: after.fullName,
    });
  }
  if (before.taxCode !== after.taxCode) {
    changes.push({
      field: "tax_code",
      before: before.taxCode,
      after: after.taxCode,
    });
  }
  if (before.contactName !== after.contactName) {
    changes.push({
      field: "contact_name",
      before: before.contactName,
      after: after.contactName,
    });
  }
  if (before.contactPhone !== after.contactPhone) {
    changes.push({
      field: "contact_phone",
      before: before.contactPhone,
      after: after.contactPhone,
    });
  }
  if (before.shippingAddress !== after.shippingAddress) {
    changes.push({
      field: "shipping_address",
      before: before.shippingAddress,
      after: after.shippingAddress,
    });
  }
  const beforeBrands = before.brands.join(", ") || null;
  const afterBrands = after.brands.join(", ") || null;
  if (beforeBrands !== afterBrands) {
    changes.push({ field: "brands", before: beforeBrands, after: afterBrands });
  }
  const customerChange = roleChange(
    "customer",
    before.customer !== null,
    after.customer !== null,
  );
  if (customerChange) changes.push(customerChange);
  if (before.customer !== null && after.customer !== null) {
    if (before.customer.salespersonId !== after.customer.salespersonId) {
      changes.push({
        field: "salesperson_id",
        before: before.customer.salespersonId,
        after: after.customer.salespersonId,
      });
    }
  }
  const supplierChange = roleChange(
    "supplier",
    before.supplier !== null,
    after.supplier !== null,
  );
  if (supplierChange) changes.push(supplierChange);
  if (before.supplier !== null && after.supplier !== null) {
    if (before.supplier.kind !== after.supplier.kind) {
      changes.push({
        field: "supplier_kind",
        before: before.supplier.kind,
        after: after.supplier.kind,
      });
    }
  }
  if (before.paymentMode !== after.paymentMode) {
    changes.push({
      field: "payment_mode",
      before: before.paymentMode,
      after: after.paymentMode,
    });
  }
  return changes;
}

export function statusChange(
  from: PartnerStatus,
  to: PartnerStatus,
): FieldChange | null {
  if (from === to) return null;
  return { field: "status", before: from, after: to };
}

export function partnerLegalName(partner: {
  name: string;
  fullName: string | null;
}): string {
  return partner.fullName?.trim() || partner.name.trim();
}
