import { readEmployeeById } from "../../access/public.ts";
import {
  assertAllocationsWithinAmount,
  assertBlowingMonthOpen,
  categorySpec,
  createVoucherRecord,
  initialVoucherState,
  MoneyError,
  parseAccount,
  parseAccountingUnit,
  parseCategoryOf,
  parseVoucherAmount,
  type CategorySpec,
  type VoucherLineInput,
} from "../../cash/public.ts";
import { readCustomer, readPartner } from "../../catalog/public.ts";
import {
  isInputError,
  readBody,
  textOrNull,
  type Env,
} from "../../platform/public.ts";
import {
  assertSupplierTargetsValid,
  parseSupplierAllocations,
} from "./payables.ts";
import {
  assertFilmSaleTargetsValid,
  assertOrderTargetsValid,
  parseFilmSaleAllocations,
  parseOrderAllocations,
} from "./voucher-allocations.ts";
import { moneyFail, ownCustomer } from "./voucher-common.ts";
import { buildVoucherView } from "./voucher-view.ts";
import {
  forbidden,
  json,
  permissionLevel,
  sessionFor,
  unauthorized,
} from "./session.ts";

async function resolveCounterparty(
  env: Env,
  spec: CategorySpec,
  raw: Record<string, unknown>,
): Promise<{ partnerId: string | null; employeeId: string | null }> {
  const partnerId = textOrNull(raw.partnerId);
  const employeeId = textOrNull(raw.employeeId);
  if (spec.party === "employee" || spec.party === "employee_optional") {
    if (employeeId === null && spec.party === "employee") {
      throw new MoneyError(
        "invalid_employee",
        `${spec.code} names the employee`,
      );
    }
    if (partnerId !== null)
      throw new MoneyError(
        "invalid_partner",
        `${spec.code} carries no partner`,
      );
    if (employeeId === null) return { partnerId: null, employeeId: null };
    const person = await readEmployeeById(env, employeeId);
    if (!person)
      throw new MoneyError(
        "invalid_employee",
        `${employeeId} is not an employee`,
      );
    return { partnerId: null, employeeId: person.id };
  }
  if (employeeId !== null)
    throw new MoneyError(
      "invalid_employee",
      `${spec.code} carries no employee`,
    );
  if (spec.party === "none") {
    if (partnerId !== null)
      throw new MoneyError(
        "invalid_partner",
        `${spec.code} carries no partner`,
      );
    return { partnerId: null, employeeId: null };
  }
  if (partnerId === null) {
    if (spec.party === "partner_optional")
      return { partnerId: null, employeeId: null };
    throw new MoneyError(
      "invalid_partner",
      `${spec.code} names the ${spec.party}`,
    );
  }
  const found = await readPartner(env, partnerId);
  if (
    !found ||
    !found.active ||
    (spec.party === "supplier" && !found.isSupplier)
  ) {
    throw new MoneyError(
      "invalid_partner",
      `${partnerId} is no active ${spec.party} for ${spec.code}`,
    );
  }
  return { partnerId: found.id, employeeId: null };
}

export async function createCashReceiptVoucher(
  env: Env,
  request: Request,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();

  try {
    const raw = await readBody(request);
    const category = parseCategoryOf(
      "receive",
      raw.category ?? "customer_receipt",
      true,
    );
    const spec = categorySpec("receive", category);
    const action =
      category === "scrap_sale"
        ? "record_scrap_sale"
        : "record_money_in_voucher";
    const perm = permissionLevel(session, action);
    if (
      perm !== "allow" &&
      !(category === "customer_receipt" && perm === "scoped")
    )
      return forbidden();

    let partnerId: string | null = null;
    let employeeId: string | null = null;
    if (spec.party === "customer") {
      const rawPartner = textOrNull(raw.partnerId) ?? "";
      if (rawPartner === "")
        throw new MoneyError("invalid_customer", "voucher needs a partner");
      if (textOrNull(raw.employeeId) !== null) {
        throw new MoneyError(
          "invalid_employee",
          `${category} carries no employee`,
        );
      }
      const customer = await readCustomer(env, rawPartner);
      if (!customer || !customer.active) {
        throw new MoneyError(
          "invalid_customer",
          `${rawPartner} is no active customer`,
        );
      }
      if (
        !ownCustomer(session.role, session.employeeId, customer.salespersonId)
      ) {
        return forbidden();
      }
      partnerId = customer.id;
    } else {
      ({ partnerId, employeeId } = await resolveCounterparty(env, spec, raw));
    }

    const amount = parseVoucherAmount(raw.amount);
    const account = parseAccount(raw.account);
    const unit = parseAccountingUnit(raw.unit);
    if (session.role === "sales" && unit !== "van_phat") {
      return forbidden();
    }
    await assertBlowingMonthOpen(env, unit, now);
    const note = textOrNull(raw.note);

    let allocations: VoucherLineInput[] = [];
    if (spec.allocation === "sales_order") {
      allocations = parseOrderAllocations(raw, amount);
      if (session.role === "sales" && allocations.length === 0) {
        throw new MoneyError(
          "invalid_allocation",
          "sales receipt draft must target a sales order",
        );
      }
      assertAllocationsWithinAmount(amount, allocations);
      if (partnerId === null)
        throw new MoneyError("invalid_customer", "voucher needs a partner");
      await assertOrderTargetsValid(env, partnerId, allocations);
    } else if (spec.allocation === "film_sale") {
      allocations = parseFilmSaleAllocations(raw);
      assertAllocationsWithinAmount(amount, allocations);
      if (partnerId === null)
        throw new MoneyError("invalid_customer", "voucher needs a partner");
      await assertFilmSaleTargetsValid(env, partnerId, allocations, null);
    } else if (
      (typeof raw.orderId === "string" && raw.orderId.trim() !== "") ||
      (Array.isArray(raw.allocations) && raw.allocations.length > 0)
    ) {
      throw new MoneyError(
        "invalid_allocation",
        `${category} carries no allocation`,
      );
    }

    const state = initialVoucherState(session.role, category, "receive");
    const stored = await createVoucherRecord(
      env,
      session.actor,
      {
        kind: "receive",
        category,
        partnerId,
        employeeId,
        account,
        unit,
        amount,
        state,
        note,
        createdBy: session.employeeId,
        postedBy: state === "posted" ? session.employeeId : null,
        postedAt: state === "posted" ? now : null,
        settlementMonth: null,
        allocations,
      },
      now,
    );
    return json({ voucher: await buildVoucherView(env, stored) }, 201);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}

export async function createCashPaymentVoucher(
  env: Env,
  request: Request,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();

  try {
    const raw = await readBody(request);
    const category = parseCategoryOf("pay", raw.category, true);
    const spec = categorySpec("pay", category);
    const action =
      category === "supplier_payment"
        ? "record_supplier_payment"
        : "record_payment_voucher";
    if (permissionLevel(session, action) !== "allow") return forbidden();

    const amount = parseVoucherAmount(raw.amount);
    const account = parseAccount(raw.account);
    const unit = parseAccountingUnit(raw.unit);
    const note = textOrNull(raw.note);
    await assertBlowingMonthOpen(env, unit, now);
    const { partnerId, employeeId } = await resolveCounterparty(env, spec, raw);
    let allocations: VoucherLineInput[] = [];
    if (spec.allocation === "supplier_document") {
      allocations = parseSupplierAllocations(raw);
      assertAllocationsWithinAmount(amount, allocations);
      if (partnerId === null)
        throw new MoneyError("invalid_partner", "voucher needs a supplier");
      await assertSupplierTargetsValid(env, partnerId, allocations, null);
    } else if (Array.isArray(raw.allocations) && raw.allocations.length > 0) {
      throw new MoneyError(
        "invalid_allocation",
        `${category} carries no allocation`,
      );
    }

    const state = initialVoucherState(session.role, category, "pay");
    const stored = await createVoucherRecord(
      env,
      session.actor,
      {
        kind: "pay",
        category,
        partnerId,
        employeeId,
        account,
        unit,
        amount,
        state,
        note,
        createdBy: session.employeeId,
        postedBy: state === "posted" ? session.employeeId : null,
        postedAt: state === "posted" ? now : null,
        settlementMonth: null,
        allocations,
      },
      now,
    );
    return json({ voucher: await buildVoucherView(env, stored) }, 201);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}
