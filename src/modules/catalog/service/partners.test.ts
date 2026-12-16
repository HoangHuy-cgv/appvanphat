import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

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

import {
  createPartnerMaster,
  listPartnerMaster,
  partnerHistory,
  deactivatePartnerMaster,
  updatePartnerMaster,
} from "./partners.ts";

function signIn(role: Role, employeeId = `employee-${role}`): void {
  holders.session = {
    actor: { userId: `user-${employeeId}`, phone: null, name: role },
    role,
    employeeId,
  };
}

function openDatabase(): { db: DatabaseSync; env: Env } {
  const { db, env } = freshDatabase("v3-partner-code-");
  db.exec("pragma foreign_keys = on");
  return { db, env };
}

function request(body: unknown): Request {
  const payload =
    typeof body === "object" &&
    body !== null &&
    "name" in body &&
    typeof body.name === "string" &&
    !("fullName" in body)
      ? { ...body, fullName: body.name }
      : body;
  return new Request("http://local/api/catalog/partners", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

function partnerCount(db: DatabaseSync): number {
  const row = db.prepare("select count(*) as total from partner").get() as {
    total: number;
  };
  return Number(row.total);
}

const customer = { name: "Công ty An Phát", roles: ["customer"] };
const supplier = {
  name: "Xưởng Minh Long",
  roles: ["supplier"],
  supplierKind: "material",
  paymentMode: "postpaid",
};

async function readError(response: Response): Promise<string> {
  const payload = (await response.json()) as { error?: string };
  return payload.error ?? "";
}

describe("partner create spends no DT code on a refusal", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    holders.session = null;
    const opened = openDatabase();
    db = opened.db;
    env = opened.env;
  });

  it("creates a printed-film supplier without spending a DT code on refusal", async () => {
    signIn("director");
    const created = await createPartnerMaster(
      env,
      request({
        ...supplier,
        name: "Bách Sinh",
        supplierKind: "printed_film",
      }),
    );
    expect(created.status).toBe(201);
    const stored = db
      .prepare("select supplier_kind from partner where name = 'Bách Sinh'")
      .get() as { supplier_kind: string };
    expect(stored).toEqual({ supplier_kind: "printed_film" });
  });

  it("lets the Director create a both-role partner and refuses other roles with no code spent", async () => {
    const both = {
      ...supplier,
      roles: ["customer", "supplier"],
      paymentMode: "postpaid",
    };
    for (const role of ["accountant", "sales"] as const) {
      signIn(role);
      const refused = await createPartnerMaster(
        env,
        request({ ...both, name: `Hai vai ${role}` }),
      );
      expect(refused.status).toBe(403);
      expect(await readError(refused)).toBe("no_permission");
    }
    expect(partnerCount(db)).toBe(0);

    signIn("director");
    const created = await createPartnerMaster(
      env,
      request({ ...both, name: "Tuệ Nhi" }),
    );
    expect(created.status).toBe(201);
    expect(partnerCount(db)).toBe(1);
  });

  it("keeps the next code when a create answers 400 or 403", async () => {
    signIn("director");
    const created = await createPartnerMaster(env, request(customer));
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { partner: { code: string } };
    expect(createdBody.partner.code).toBe("DT-00001");
    expect(partnerCount(db)).toBe(1);

    const refused: {
      role: Role;
      body: unknown;
      status: number;
      error: string;
    }[] = [
      {
        role: "director",
        body: { name: "Không vai", roles: [] },
        status: 400,
        error: "no_role",
      },
      { role: "sales", body: supplier, status: 403, error: "no_permission" },
      {
        role: "accountant",
        body: {
          ...supplier,
          name: "Hai vai kế toán",
          roles: ["customer", "supplier"],
          paymentMode: "postpaid",
        },
        status: 403,
        error: "no_permission",
      },
      {
        role: "accountant",
        body: { ...supplier, supplierKind: "cylinder" },
        status: 400,
        error: "invalid_supplier_kind",
      },
      {
        role: "accountant",
        body: { ...supplier, paymentMode: "net30" },
        status: 400,
        error: "invalid_payment_mode",
      },
      {
        role: "accountant",
        body: {
          ...supplier,
          supplierKind: "silk",
          paymentMode: "prepaid",
        },
        status: 400,
        error: "supplier_silk_needs_credit",
      },
    ];

    for (const attempt of refused) {
      signIn(attempt.role);
      const response = await createPartnerMaster(env, request(attempt.body));
      expect(response.status).toBe(attempt.status);
      expect(await readError(response)).toBe(attempt.error);
      expect(partnerCount(db)).toBe(1);
    }

    signIn("director");
    const next = await createPartnerMaster(
      env,
      request({ ...customer, name: "Công ty kế tiếp" }),
    );
    expect(next.status).toBe(201);
    const nextBody = (await next.json()) as { partner: { code: string } };
    expect(nextBody.partner.code).toBe("DT-00002");
    expect(partnerCount(db)).toBe(2);
  });

  it("refuses a second partner whose name differs only in case or spacing", async () => {
    signIn("director");
    const first = await createPartnerMaster(
      env,
      request({ ...customer, name: "Công ty  An Phát" }),
    );
    expect(first.status).toBe(201);
    const body = (await first.json()) as {
      partner: { name: string; code: string };
    };
    expect(body.partner.name).toBe("Công ty An Phát");
    expect(body.partner.code).toBe("DT-00001");

    const clash = await createPartnerMaster(
      env,
      request({ ...customer, name: "công ty an phát" }),
    );
    expect(clash.status).toBe(409);
    expect(await readError(clash)).toBe("duplicate_name");
    expect(partnerCount(db)).toBe(1);

    const stored = db.prepare("select name_key from partner").get() as {
      name_key: string;
    };
    expect(stored.name_key).toBe("công ty an phát");
  });
});

function seedSalesperson(
  db: DatabaseSync,
  id: string,
  code: string,
  phone: string,
  name: string,
): void {
  db.exec(
    `insert into "user" (id, name, email, email_verified, created_at, updated_at) values ('user-${id}', '${name}', '${id}@x.invalid', 0, 0, 0);` +
      `insert into employee (id, code, name, full_name, phone, role, must_change_password, user_id, status, created_at) values ('${id}', '${code}', '${name}', '${name}', '${phone}', 'sales', 0, 'user-${id}', 'active', 0);`,
  );
}

describe("sales partner scoping and partial PATCH preservation", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    holders.session = null;
    const opened = openDatabase();
    db = opened.db;
    env = opened.env;
    seedSalesperson(db, "seller-1", "NV-001", "0901000009", "Ban hang 1");
    seedSalesperson(db, "seller-2", "NV-002", "0901000002", "Ban hang 2");
  });

  it("scopes sales list to own customers, redacts supplier fields, and preserves omitted supplier role on partial PATCH", async () => {
    signIn("director");
    const createdOwnRes = await createPartnerMaster(
      env,
      request({
        name: "Cong ty Hai Vai",
        brands: ["Thuong hieu A"],
        roles: ["customer", "supplier"],
        paymentMode: "prepaid",
        salespersonId: "seller-1",
        supplierKind: "material",
      }),
    );
    expect(createdOwnRes.status).toBe(201);
    const createdOwn = (await createdOwnRes.json()) as {
      partner: { id: string };
    };

    const createdOtherRes = await createPartnerMaster(
      env,
      request({
        name: "Khach Seller 2",
        roles: ["customer"],
        paymentMode: "prepaid",
        salespersonId: "seller-2",
      }),
    );
    expect(createdOtherRes.status).toBe(201);
    const createdOther = (await createdOtherRes.json()) as {
      partner: { id: string };
    };

    signIn("accountant");
    const dirSupplierEdit = await updatePartnerMaster(
      env,
      new Request(
        `http://local/api/catalog/partners/${createdOwn.partner.id}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: "Cong ty Hai Vai",
            fullName: "Cong ty Hai Vai",
            brands: ["Thuong hieu A"],
            roles: ["customer", "supplier"],
            paymentMode: "postpaid",
            salespersonId: "seller-1",
            supplierKind: "silk",
          }),
        },
      ),
      createdOwn.partner.id,
    );
    expect(dirSupplierEdit.status).toBe(200);

    signIn("sales", "seller-1");
    const listedRes = await listPartnerMaster(
      env,
      new Request("http://local/api/catalog/partners"),
    );
    expect(listedRes.status).toBe(200);
    const listed = (await listedRes.json()) as {
      partners: { id: string; brands: string[]; supplier: unknown }[];
      salespeople: { id: string }[];
    };
    expect(listed.partners.map((row) => row.id)).toEqual([
      createdOwn.partner.id,
    ]);
    expect(listed.partners[0]?.supplier).toBeNull();
    expect(listed.partners[0]?.brands).toEqual(["Thuong hieu A"]);
    expect(listed.salespeople.map((person) => person.id)).toEqual(["seller-1"]);

    const partialPatch = await updatePartnerMaster(
      env,
      new Request(
        `http://local/api/catalog/partners/${createdOwn.partner.id}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: "Cong ty Hai Vai Moi",
            fullName: "Cong ty Hai Vai Moi",
            brands: ["Thuong hieu A", "Thuong hieu B"],
            roles: ["customer"],
            paymentMode: "credit",
            salespersonId: "seller-1",
          }),
        },
      ),
      createdOwn.partner.id,
    );
    expect(partialPatch.status).toBe(200);
    const patchedBody = (await partialPatch.json()) as {
      partner: { name: string; brands: string[]; supplier: unknown };
    };
    expect(patchedBody.partner.name).toBe("Cong ty Hai Vai Moi");
    expect(patchedBody.partner.brands).toEqual([
      "Thuong hieu A",
      "Thuong hieu B",
    ]);
    expect(patchedBody.partner.supplier).toBeNull();

    const stored = db
      .prepare(
        "select is_supplier, supplier_kind, payment_mode from partner where id = ?",
      )
      .get(createdOwn.partner.id) as {
      is_supplier: number;
      supplier_kind: string | null;
      payment_mode: string | null;
    };
    expect(stored.is_supplier).toBe(1);
    expect(stored.supplier_kind).toBe("silk");
    expect(stored.payment_mode).toBe("credit");

    const salesHistoryRes = await partnerHistory(
      env,
      new Request(
        `http://local/api/catalog/partners/${createdOwn.partner.id}/history`,
      ),
      createdOwn.partner.id,
    );
    expect(salesHistoryRes.status).toBe(200);
    const salesHistory = (await salesHistoryRes.json()) as {
      history: { field: string }[];
    };
    expect(salesHistory.history.map((entry) => entry.field)).toContain(
      "brands",
    );
    expect(
      salesHistory.history.some((entry) => entry.field.startsWith("supplier")),
    ).toBe(false);

    const otherHistory = await partnerHistory(
      env,
      new Request(
        `http://local/api/catalog/partners/${createdOther.partner.id}/history`,
      ),
      createdOther.partner.id,
    );
    expect(otherHistory.status).toBe(403);

    const reassignRefused = await updatePartnerMaster(
      env,
      new Request(
        `http://local/api/catalog/partners/${createdOwn.partner.id}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: "Cong ty Hai Vai Moi",
            fullName: "Cong ty Hai Vai Moi",
            roles: ["customer"],
            paymentMode: "credit",
            salespersonId: "seller-2",
          }),
        },
      ),
      createdOwn.partner.id,
    );
    expect(reassignRefused.status).toBe(403);
  });

  it("refuses an id that names no active partner", async () => {
    const { env } = openDatabase();
    signIn("director");
    const edited = await updatePartnerMaster(
      env,
      request({ name: "Không có" }),
      "partner-missing",
    );
    expect(edited.status).toBe(404);
    expect(await readError(edited)).toBe("partner_not_found");
    const deactivated = await deactivatePartnerMaster(
      env,
      request({}),
      "partner-missing",
    );
    expect(deactivated.status).toBe(404);
    expect(await readError(deactivated)).toBe("partner_not_found");
  });

  it("needs both role actions to change only payment_mode on a dual-role partner", async () => {
    signIn("director");
    const createdRes = await createPartnerMaster(
      env,
      request({
        name: "Cong ty Hai Vai",
        roles: ["customer", "supplier"],
        paymentMode: "postpaid",
        salespersonId: "seller-1",
        supplierKind: "material",
      }),
    );
    expect(createdRes.status).toBe(201);
    const created = (await createdRes.json()) as {
      partner: { id: string };
    };
    const partnerId = created.partner.id;
    const onlyPaymentMode = {
      name: "Cong ty Hai Vai",
      fullName: "Cong ty Hai Vai",
      roles: ["customer", "supplier"],
      paymentMode: "prepaid",
      salespersonId: "seller-1",
      supplierKind: "material",
    };

    signIn("sales", "seller-1");
    const salesEdit = await updatePartnerMaster(
      env,
      new Request(`http://local/api/catalog/partners/${partnerId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(onlyPaymentMode),
      }),
      partnerId,
    );
    expect(salesEdit.status).toBe(403);

    const storedAfterSales = db
      .prepare("select payment_mode from partner where id = ?")
      .get(partnerId) as { payment_mode: string };
    expect(storedAfterSales.payment_mode).toBe("postpaid");

    signIn("director");
    const directorEdit = await updatePartnerMaster(
      env,
      new Request(`http://local/api/catalog/partners/${partnerId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(onlyPaymentMode),
      }),
      partnerId,
    );
    expect(directorEdit.status).toBe(200);
    const storedAfterDirector = db
      .prepare("select payment_mode from partner where id = ?")
      .get(partnerId) as { payment_mode: string };
    expect(storedAfterDirector.payment_mode).toBe("prepaid");
  });

  it("honors legacy payment-term keys on partner PATCH when paymentMode is absent", async () => {
    signIn("director");
    const createdSupplierRes = await createPartnerMaster(
      env,
      request({
        name: "Xuong Vat Lieu",
        roles: ["supplier"],
        supplierKind: "material",
        paymentMode: "postpaid",
      }),
    );
    expect(createdSupplierRes.status).toBe(201);
    const createdSupplier = (await createdSupplierRes.json()) as {
      partner: { id: string };
    };

    const legacySupplierEdit = await updatePartnerMaster(
      env,
      new Request(
        `http://local/api/catalog/partners/${createdSupplier.partner.id}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: "Xuong Vat Lieu",
            fullName: "Xuong Vat Lieu",
            roles: ["supplier"],
            supplierKind: "material",
            supplierPaymentMode: "credit",
          }),
        },
      ),
      createdSupplier.partner.id,
    );
    expect(legacySupplierEdit.status).toBe(200);
    const supplierBody = (await legacySupplierEdit.json()) as {
      changed: number;
    };
    expect(supplierBody.changed).toBe(1);
    const storedSupplier = db
      .prepare("select payment_mode from partner where id = ?")
      .get(createdSupplier.partner.id) as { payment_mode: string };
    expect(storedSupplier.payment_mode).toBe("credit");

    const createdCustomerRes = await createPartnerMaster(
      env,
      request({ name: "Cua hang Ban Le", roles: ["customer"] }),
    );
    expect(createdCustomerRes.status).toBe(201);
    const createdCustomer = (await createdCustomerRes.json()) as {
      partner: { id: string };
    };

    const legacyCustomerEdit = await updatePartnerMaster(
      env,
      new Request(
        `http://local/api/catalog/partners/${createdCustomer.partner.id}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: "Cua hang Ban Le",
            fullName: "Cua hang Ban Le",
            roles: ["customer"],
            customerPaymentMode: "credit",
          }),
        },
      ),
      createdCustomer.partner.id,
    );
    expect(legacyCustomerEdit.status).toBe(200);
    const storedCustomer = db
      .prepare("select payment_mode from partner where id = ?")
      .get(createdCustomer.partner.id) as { payment_mode: string };
    expect(storedCustomer.payment_mode).toBe("credit");
  });
});

describe("silk supplier edit keeps its locked kind", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    holders.session = null;
    const opened = openDatabase();
    db = opened.db;
    env = opened.env;
  });

  function patchRequest(partnerId: string, body: unknown): Request {
    const payload =
      typeof body === "object" && body !== null && !("fullName" in body)
        ? { ...body, fullName: (body as { name?: string }).name ?? "" }
        : body;
    return new Request(`http://local/api/catalog/partners/${partnerId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
  }

  it("edits non-kind fields when the locked supplierKind control submits nothing", async () => {
    signIn("director");
    const created = await createPartnerMaster(
      env,
      request({
        name: "Thanh Tung",
        roles: ["supplier"],
        supplierKind: "silk",
        paymentMode: "credit",
      }),
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { partner: { id: string } };
    const partnerId = createdBody.partner.id;

    const edited = await updatePartnerMaster(
      env,
      patchRequest(partnerId, {
        name: "Thanh Tung",
        taxCode: "0312345678",
        contactPhone: "0901234567",
        contactName: "Anh Tung",
        roles: ["supplier"],
        paymentMode: "credit",
        supplierKind: "",
      }),
      partnerId,
    );
    expect(edited.status).toBe(200);
    const editedBody = (await edited.json()) as {
      partner: {
        taxCode: string | null;
        contactPhone: string | null;
        supplier: { kind: string } | null;
      };
    };
    expect(editedBody.partner.taxCode).toBe("0312345678");
    expect(editedBody.partner.contactPhone).toBe("0901234567");
    expect(editedBody.partner.supplier).toEqual({ kind: "silk" });
    const stored = db
      .prepare("select supplier_kind from partner where id = ?")
      .get(partnerId) as { supplier_kind: string };
    expect(stored.supplier_kind).toBe("silk");

    const omitted = await updatePartnerMaster(
      env,
      patchRequest(partnerId, {
        name: "Thanh Tung Moi",
        roles: ["supplier"],
        paymentMode: "credit",
      }),
      partnerId,
    );
    expect(omitted.status).toBe(200);
    const omittedBody = (await omitted.json()) as {
      partner: { name: string; supplier: { kind: string } | null };
    };
    expect(omittedBody.partner.name).toBe("Thanh Tung Moi");
    expect(omittedBody.partner.supplier).toEqual({ kind: "silk" });
  });
});

describe("optimistic locking on partner edits", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    holders.session = null;
    const opened = openDatabase();
    db = opened.db;
    env = opened.env;
  });

  function storedUpdatedAt(partnerId: string): string {
    const row = db
      .prepare("select updated_at as updatedAt from partner where id = ?")
      .get(partnerId) as {
      updatedAt: number;
    };
    return new Date(row.updatedAt * 1000).toISOString();
  }

  function patchRequest(partnerId: string, body: unknown): Request {
    const payload =
      typeof body === "object" && body !== null && !("fullName" in body)
        ? { ...body, fullName: (body as { name?: string }).name ?? "" }
        : body;
    return new Request(`http://local/api/catalog/partners/${partnerId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
  }

  it("accepts a fresh token, rejects a stale token with 409, and lets an omitted token through", async () => {
    signIn("director");
    const created = await createPartnerMaster(
      env,
      request({ ...supplier, name: "Xưởng Minh Long" }),
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { partner: { id: string } };
    const partnerId = createdBody.partner.id;
    const fresh = storedUpdatedAt(partnerId);

    const saved = await updatePartnerMaster(
      env,
      patchRequest(partnerId, {
        name: "Xưởng Minh Long Mới",
        roles: ["supplier"],
        supplierKind: "material",
        paymentMode: "postpaid",
        updatedAt: fresh,
      }),
      partnerId,
    );
    expect(saved.status).toBe(200);

    db.prepare("update partner set updated_at = ? where id = ?").run(
      Date.parse(fresh) / 1000 + 60,
      partnerId,
    );
    const stale = await updatePartnerMaster(
      env,
      patchRequest(partnerId, {
        name: "Tên cũ",
        roles: ["supplier"],
        supplierKind: "material",
        paymentMode: "postpaid",
        updatedAt: fresh,
      }),
      partnerId,
    );
    expect(stale.status).toBe(409);
    expect(await readError(stale)).toBe("concurrent_edit");

    const legacy = await updatePartnerMaster(
      env,
      patchRequest(partnerId, {
        name: "Tên không token",
        roles: ["supplier"],
        supplierKind: "material",
        paymentMode: "postpaid",
      }),
      partnerId,
    );
    expect(legacy.status).toBe(200);
  });
});
