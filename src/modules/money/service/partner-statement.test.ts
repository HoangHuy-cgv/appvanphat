import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";
import type { CatalogPartner } from "../../catalog/public.ts";
import type { OrderView } from "../../sales/public.ts";
import type { StatementInstallment } from "../model/partner-statement.ts";
import {
  buildPartnerStatement,
  listStatementInstallments,
  partnerStatement,
} from "./partner-statement.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
}));

vi.mock("./session.ts", async () => {
  const actual =
    await vi.importActual<typeof import("./session.ts")>("./session.ts");
  return {
    ...actual,
    sessionFor: async () => holders.session,
  };
});

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

type Line = OrderView["lines"][number];

function line(id: string, productName: string, lineAmount = 1_000_000): Line {
  return {
    id,
    productId: `product-${id}`,
    productCode: `SP-${id}`,
    productName,
    productFullName: null,
    productGroup: "laminated_pouch",
    printType: "rotogravure",
    route: null,
    quantity: 1000,
    quantityMicros: 1_000_000_000,
    unitPrice: 5000,
    lineAmount,
    deliveryDate: null,
    designFileKey: null,
    bomVersion: null,
    ledger: {
      ordered: 1000,
      received: 0,
      produced: 0,
      delivered: 0,
      settled: 1000,
      remaining: 1000,
      openWorkOrders: 0,
    },
    lineFull: false,
  };
}

function order(patch: Partial<OrderView> & Pick<OrderView, "id">): OrderView {
  return {
    code: `DH-${patch.id}`,
    quotationId: null,
    quotationCode: null,
    customer: {
      id: "c1",
      code: "DT-1",
      name: "An",
      taxCode: null,
      contactPhone: null,
      shippingAddress: null,
    },
    salesperson: null,
    brand: null,
    paymentMode: "postpaid",
    vatRate: 8,
    productGroup: "laminated_pouch",
    printType: "rotogravure",
    route: null,
    orderType: null,
    designFileKey: null,
    state: "sale",
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
    hasLiveChildren: false,
    invoiced: false,
    invoiceNumber: null,
    note: null,
    hasPendingPlateFee: false,
    tool: { cylinderQuantity: 0, cylinderUnitPrice: 0, plateFee: 0 },
    lines: [line(`${patch.id}-1`, "Tui ghep")],
    goods: 0,
    toolAmount: 0,
    toolCharges: [],
    toolChargeAmount: 0,
    orderTotal: 0,
    settlementTotal: 0,
    amountToCollect: 0,
    orderPaid: 0,
    orderReceivable: 0,
    refundDue: 0,
    requiredDeposit: null,
    missingPrice: false,
    singleRoute: true,
    needsBrand: false,
    printed: false,
    full: false,
    completed: false,
    ...patch,
  };
}

function customer(patch?: Partial<CatalogPartner>): CatalogPartner {
  return {
    id: "c1",
    code: "DT-1",
    name: "An",
    fullName: null,
    taxCode: "0312345678",
    contactPhone: "0901234567",
    shippingAddress: "123 Xa Lo",
    paymentMode: "postpaid",
    salespersonId: null,
    brands: [],
    isCustomer: true,
    supplierKind: null,
    isSupplier: false,
    active: true,
    ...patch,
  };
}

const installments: StatementInstallment[] = [];

describe("buildPartnerStatement", () => {
  it("lists only live open orders oldest-first with server totals (multi-order math parity)", () => {
    const statement = buildPartnerStatement({
      partner: customer(),
      orderViews: [
        order({
          id: "o2",
          code: "DH-2611-002",
          createdAt: "2026-11-02T00:00:00.000Z",
          lines: [line("o2-1", "Tui ghep", 20_000_000)],
          settlementTotal: 21_600_000,
          amountToCollect: 21_600_000,
          orderPaid: 0,
          orderReceivable: 21_600_000,
          invoiceNumber: null,
        }),
        order({
          id: "o1",
          code: "DH-2611-001",
          createdAt: "2026-11-01T00:00:00.000Z",
          lines: [
            line("o1-1", "Tui A", 5_000_000),
            line("o1-2", "Tui B", 5_000_000),
          ],
          settlementTotal: 10_800_000,
          amountToCollect: 10_800_000,
          orderPaid: 5_000_000,
          orderReceivable: 5_800_000,
          invoiced: true,
          invoiceNumber: "HD-1",
        }),
        order({
          id: "paid",
          state: "sale",
          orderPaid: 1000,
          orderReceivable: 0,
        }),
        order({ id: "draft", state: "draft", orderReceivable: 999 }),
      ],
      installments: [
        {
          orderId: "o1",
          voucherId: "v1",
          code: "PT-2611-001",
          postedAt: "2026-11-03T00:00:00.000Z",
          date: "2026-11-03T00:00:00.000Z",
          kind: "receipt",
          amount: 5_000_000,
        },
      ],
      unallocatedTotal: 0,
      unallocatedCount: 0,
    });
    expect(statement?.orders.map((entry) => entry.id)).toEqual(["o1", "o2"]);
    expect(statement?.totalBilled).toBe(32_400_000);
    expect(statement?.totalPaid).toBe(5_000_000);
    expect(statement?.receivable).toBe(27_400_000);
    const first = statement?.orders[0];
    expect(first?.subtotal).toBe(10_000_000);
    expect(first?.vat).toBe(800_000);
    expect(first?.installments).toHaveLength(1);
    expect(first?.invoiceNumber).toBe("HD-1");
  });

  it("uses settled production quantities and approved tool charges only", () => {
    const settled = line("s-1", "Tui dat", 9_600_000);
    settled.ledger.settled = 800;
    settled.quantity = 1000;
    const statement = buildPartnerStatement({
      partner: customer(),
      orderViews: [
        order({
          id: "o1",
          lines: [settled],
          toolChargeAmount: 2_000_000,
          settlementTotal: 12_528_000,
          amountToCollect: 12_528_000,
          orderPaid: 0,
          orderReceivable: 12_528_000,
        }),
      ],
      installments,
      unallocatedTotal: 0,
      unallocatedCount: 0,
    });
    const only = statement?.orders[0];
    expect(only?.lines[0]?.quantity).toBe(800);
    expect(only?.toolRows).toEqual([
      { name: "Trục in phát sinh (đã duyệt)", amount: 2_000_000 },
    ]);
    expect(only?.subtotal).toBe(11_600_000);
    expect(only?.vat).toBe(928_000);
  });

  it("keeps unallocated receipts and overpayments out of Còn phải thu", () => {
    const statement = buildPartnerStatement({
      partner: customer(),
      orderViews: [
        order({
          id: "o1",
          settlementTotal: 27_400_000,
          amountToCollect: 27_400_000,
          orderPaid: 0,
          orderReceivable: 27_400_000,
          lines: [line("o1-1", "Tui", 25_370_371)],
        }),
        order({
          id: "over",
          state: "sale",
          settlementTotal: 10_000_000,
          amountToCollect: 10_000_000,
          orderPaid: 12_000_000,
          orderReceivable: 0,
          refundDue: 2_000_000,
        }),
      ],
      installments,
      unallocatedTotal: 3_000_000,
      unallocatedCount: 1,
    });
    expect(statement?.receivable).toBe(27_400_000);
    expect(statement?.orders.map((entry) => entry.id)).toEqual(["o1"]);
    expect(statement?.unallocatedTotal).toBe(3_000_000);
    expect(statement?.refundDueTotal).toBe(2_000_000);
  });

  it("breaks same-second ties by order code so the sequence stays oldest-first", () => {
    const statement = buildPartnerStatement({
      partner: customer(),
      orderViews: [
        order({
          id: "o9",
          code: "DH-2611-009",
          createdAt: "2026-11-01T00:00:00.000Z",
          settlementTotal: 1_080_000,
          amountToCollect: 1_080_000,
          orderPaid: 0,
          orderReceivable: 1_080_000,
        }),
        order({
          id: "o1",
          code: "DH-2611-001",
          createdAt: "2026-11-01T00:00:00.000Z",
          settlementTotal: 1_080_000,
          amountToCollect: 1_080_000,
          orderPaid: 0,
          orderReceivable: 1_080_000,
        }),
      ],
      installments,
      unallocatedTotal: 0,
      unallocatedCount: 0,
    });
    expect(statement?.orders.map((entry) => entry.code)).toEqual([
      "DH-2611-001",
      "DH-2611-009",
    ]);
  });

  it("returns null when the customer has no open debt", () => {
    expect(
      buildPartnerStatement({
        partner: customer(),
        orderViews: [order({ id: "paid", orderPaid: 500, orderReceivable: 0 })],
        installments,
        unallocatedTotal: 0,
        unallocatedCount: 0,
      }),
    ).toBeNull();
  });
});

describe("GET /api/money/partner-statement/:partnerId", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-partner-statement-"));
    holders.session = null;
  });

  it("refuses without a session and for roles without the money desk", async () => {
    const request = () =>
      new Request("http://local/api/money/partner-statement/c1");
    expect(await (await partnerStatement(env, request(), "c1")).status).toBe(
      401,
    );
    signIn("sales");
    expect(await (await partnerStatement(env, request(), "c1")).status).toBe(
      403,
    );
    signIn("workshop_manager");
    expect(await (await partnerStatement(env, request(), "c1")).status).toBe(
      403,
    );
  });

  it("returns 404 for an unknown partner and for a partner with no open debt", async () => {
    signIn("accountant");
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, is_supplier, status, created_at, updated_at) values ` +
        `('c1', 'DT-00001', 'Khach A', 'khach a', 1, 'credit', 0, 'active', 1, 1)`,
    );
    const missing = await partnerStatement(
      env,
      new Request("http://local/api/money/partner-statement/nope"),
      "nope",
    );
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "invalid_partner" });
    const empty = await partnerStatement(
      env,
      new Request("http://local/api/money/partner-statement/c1"),
      "c1",
    );
    expect(empty.status).toBe(404);
    expect(await empty.json()).toEqual({ error: "order_not_found" });
  });

  it("lists posted receipt and refund lines per order, oldest first", async () => {
    db.exec(
      `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, posted_by, posted_at, created_at, updated_at) values ` +
        `('v1', 'PT-2611-001', 'receive', 'customer_receipt', 'c1', 'sacom', 'van_phat', 5000000, 'posted', 'employee-director', 'employee-director', 10, 10, 10), ` +
        `('v2', 'PT-2611-002', 'receive', 'customer_receipt', 'c1', 'sacom', 'van_phat', 1000000, 'draft', 'employee-sales', null, null, 20, 20), ` +
        `('v3', 'PC-2611-001', 'pay', 'customer_refund', 'c1', 'sacom', 'van_phat', 500000, 'posted', 'employee-director', 'employee-director', 30, 30, 30)`,
    );
    db.exec(
      `insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) values ` +
        `('l1', 'v1', 'sales_order', 'o1', 5000000, 10, 10), ` +
        `('l2', 'v2', 'sales_order', 'o1', 1000000, 20, 20), ` +
        `('l3', 'v3', 'sales_order', 'o1', 500000, 30, 30), ` +
        `('l4', 'v1', 'sales_order', 'o9', 100000, 40, 40)`,
    );
    const found = await listStatementInstallments(env, ["o1"]);
    expect(found).toEqual([
      {
        orderId: "o1",
        voucherId: "v1",
        code: "PT-2611-001",
        postedAt: new Date(10_000).toISOString(),
        date: new Date(10_000).toISOString(),
        kind: "receipt",
        amount: 5000000,
      },
      {
        orderId: "o1",
        voucherId: "v3",
        code: "PC-2611-001",
        postedAt: new Date(30_000).toISOString(),
        date: new Date(30_000).toISOString(),
        kind: "refund",
        amount: 500000,
      },
    ]);
  });
});

describe("partner statement partner full name", () => {
  it("uses fullName when present and falls back to name when fullName is blank", () => {
    const openOrder = order({
      id: "o-full",
      orderReceivable: 100,
      amountToCollect: 100,
      settlementTotal: 100,
    });
    const withFull = buildPartnerStatement({
      partner: customer({
        name: "An Ngắn",
        fullName: "CÔNG TY TNHH AN ĐẦY ĐỦ",
      }),
      orderViews: [openOrder],
      installments,
      unallocatedTotal: 0,
      unallocatedCount: 0,
    });
    expect(withFull?.partner.name).toBe("CÔNG TY TNHH AN ĐẦY ĐỦ");

    const blankFull = buildPartnerStatement({
      partner: customer({ name: "An Ngắn", fullName: "   " }),
      orderViews: [openOrder],
      installments,
      unallocatedTotal: 0,
      unallocatedCount: 0,
    });
    expect(blankFull?.partner.name).toBe("An Ngắn");
  });
});
