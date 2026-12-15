import { describe, expect, it } from "vitest";

import {
  PartnerError,
  fieldOwner,
  holdsAnyRoleAction,
  holdsEveryRoleAction,
  parsePartnerInput,
  partnerChanges,
  partnerLegalName,
  refusedChanges,
  resolvePartnerPatchRaw,
  rolesOf,
  statusChange,
  type PartnerSnapshot,
} from "./partner.ts";

function refusal(run: () => void): string | null {
  try {
    run();
    return null;
  } catch (error) {
    return error instanceof PartnerError ? error.code : "not_a_partner_error";
  }
}

const customerOnly = {
  name: "Công ty An Phát",
  fullName: "Công ty An Phát",
  roles: ["customer"],
  paymentMode: "prepaid",
  salespersonId: null,
} as const;

const both = {
  name: "Công ty An Phát",
  fullName: "Công ty An Phát",
  roles: ["customer", "supplier"],
  paymentMode: "prepaid",
  salespersonId: "employee-1",
  supplierKind: "material",
} as const;

const before: PartnerSnapshot = {
  name: "Công ty An Phát",
  fullName: null,
  taxCode: null,
  contactName: null,
  contactPhone: null,
  shippingAddress: null,
  brands: [],
  paymentMode: "prepaid",
  customer: { salespersonId: null },
  supplier: null,
};

describe("parsePartnerInput", () => {
  it("stores a customer role with prepaid by default", () => {
    expect(parsePartnerInput(customerOnly)).toEqual({
      name: "Công ty An Phát",
      fullName: "CÔNG TY AN PHÁT",
      taxCode: null,
      contactName: null,
      contactPhone: null,
      shippingAddress: null,
      brands: [],
      paymentMode: "prepaid",
      customer: { salespersonId: null },
      supplier: null,
    });
  });

  it("stores both roles on postpaid", () => {
    expect(
      parsePartnerInput({
        ...both,
        paymentMode: "postpaid",
      }),
    ).toEqual({
      name: "Công ty An Phát",
      fullName: "CÔNG TY AN PHÁT",
      taxCode: null,
      contactName: null,
      contactPhone: null,
      shippingAddress: null,
      brands: [],
      paymentMode: "postpaid",
      customer: { salespersonId: "employee-1" },
      supplier: { kind: "material" },
    });
  });

  it("stores a trimmed tax code once on the partner", () => {
    expect(
      parsePartnerInput({ ...customerOnly, taxCode: "  0312345678  " }).taxCode,
    ).toBe("0312345678");
  });

  it("accepts an empty tax code", () => {
    expect(
      parsePartnerInput({ ...customerOnly, taxCode: "" }).taxCode,
    ).toBeNull();
    expect(
      parsePartnerInput({ ...customerOnly, taxCode: "   " }).taxCode,
    ).toBeNull();
  });

  it("refuses a tax code that is not text", () => {
    expect(
      refusal(() => parsePartnerInput({ ...customerOnly, taxCode: 123 })),
    ).toBe("invalid_tax_code");
  });

  it("stores a trimmed full name in capitals once on the partner", () => {
    expect(
      parsePartnerInput({
        ...customerOnly,
        fullName: "  Công ty Cổ phần Bao bì An Phát  ",
      }).fullName,
    ).toBe("CÔNG TY CỔ PHẦN BAO BÌ AN PHÁT");
  });

  it("refuses an empty or missing full name", () => {
    for (const fullName of ["", "   ", null, undefined]) {
      expect(
        refusal(() => parsePartnerInput({ ...customerOnly, fullName })),
      ).toBe("invalid_full_name");
    }
  });

  it("refuses a full name that is not text", () => {
    expect(
      refusal(() => parsePartnerInput({ ...customerOnly, fullName: 123 })),
    ).toBe("invalid_full_name");
  });

  it("refuses a full name longer than 200 characters", () => {
    expect(
      refusal(() =>
        parsePartnerInput({ ...customerOnly, fullName: "a".repeat(201) }),
      ),
    ).toBe("invalid_full_name");
  });

  it("derives legal name falling back to short name when full name is missing", () => {
    expect(partnerLegalName({ name: "An Phát", fullName: null })).toBe(
      "An Phát",
    );
    expect(partnerLegalName({ name: "An Phát", fullName: "" })).toBe("An Phát");
    expect(
      partnerLegalName({
        name: "An Phát",
        fullName: "Công ty Cổ phần Bao bì An Phát",
      }),
    ).toBe("Công ty Cổ phần Bao bì An Phát");
  });

  it("stores one payment mode shared by both roles", () => {
    expect(parsePartnerInput(both)).toEqual({
      name: "Công ty An Phát",
      fullName: "CÔNG TY AN PHÁT",
      taxCode: null,
      contactName: null,
      contactPhone: null,
      shippingAddress: null,
      brands: [],
      paymentMode: "prepaid",
      customer: { salespersonId: "employee-1" },
      supplier: { kind: "material" },
    });
    expect(parsePartnerInput({ ...both, paymentMode: "postpaid" })).toEqual({
      name: "Công ty An Phát",
      fullName: "CÔNG TY AN PHÁT",
      taxCode: null,
      contactName: null,
      contactPhone: null,
      shippingAddress: null,
      brands: [],
      paymentMode: "postpaid",
      customer: { salespersonId: "employee-1" },
      supplier: { kind: "material" },
    });
  });

  it("reads legacy role payment keys as the shared payment mode", () => {
    expect(
      parsePartnerInput({
        name: "Công ty An Phát",
        fullName: "Công ty An Phát",
        roles: ["customer"],
        customerPaymentMode: "credit",
        salespersonId: null,
      }).paymentMode,
    ).toBe("credit");
    expect(
      parsePartnerInput({
        name: "Minh Long",
        fullName: "Minh Long",
        roles: ["supplier"],
        supplierKind: "material",
        supplierPaymentMode: "postpaid",
      }).paymentMode,
    ).toBe("postpaid");
  });

  it("trims the name", () => {
    expect(
      parsePartnerInput({ ...customerOnly, name: "  An Phát  " }).name,
    ).toBe("An Phát");
  });

  it("refuses a blank or omitted short name even when fullName is present", () => {
    for (const name of [undefined, "", "   "]) {
      expect(
        refusal(() =>
          parsePartnerInput({
            ...customerOnly,
            name,
            fullName: "Công ty TNHH Bao Bì ABC",
          }),
        ),
      ).toBe("invalid_name");
    }
  });

  it("refuses an empty name", () => {
    expect(
      refusal(() => parsePartnerInput({ ...customerOnly, name: "   " })),
    ).toBe("invalid_name");
  });

  it("refuses a partner with no role", () => {
    expect(
      refusal(() => parsePartnerInput({ ...customerOnly, roles: [] })),
    ).toBe("no_role");
  });

  it("refuses a role outside customer and supplier", () => {
    expect(
      refusal(() => parsePartnerInput({ ...customerOnly, roles: ["buyer"] })),
    ).toBe("invalid_roles");
  });

  it("accepts credit as a payment mode", () => {
    expect(
      parsePartnerInput({ ...customerOnly, paymentMode: "credit" }).paymentMode,
    ).toBe("credit");
  });

  it("refuses a payment mode outside prepaid, postpaid, and credit", () => {
    expect(
      refusal(() =>
        parsePartnerInput({ ...customerOnly, paymentMode: "net30" }),
      ),
    ).toBe("invalid_payment_mode");
  });

  it("refuses an empty salesperson id", () => {
    expect(
      refusal(() => parsePartnerInput({ ...both, salespersonId: " " })),
    ).toBe("invalid_salesperson");
  });

  it("refuses a supplier-only partner with no kind", () => {
    expect(
      refusal(() =>
        parsePartnerInput({
          name: "Minh Long",
          fullName: "Minh Long",
          roles: ["supplier"],
          supplierKind: "",
        }),
      ),
    ).toBe("invalid_supplier_kind");
  });

  it("refuses a kind outside printed film, material, and silk", () => {
    expect(
      refusal(() => parsePartnerInput({ ...both, supplierKind: "cylinder" })),
    ).toBe("invalid_supplier_kind");
  });

  it("accepts a printed-film supplier kind", () => {
    const parsed = parsePartnerInput({
      ...both,
      roles: ["supplier"],
      supplierKind: "printed_film",
      paymentMode: "postpaid",
    });
    expect(parsed.supplier).toEqual({ kind: "printed_film" });
    expect(parsed.paymentMode).toBe("postpaid");
  });

  it("refuses a silk supplier on prepaid", () => {
    expect(
      refusal(() =>
        parsePartnerInput({
          ...both,
          roles: ["supplier"],
          supplierKind: "silk",
          paymentMode: "prepaid",
        }),
      ),
    ).toBe("supplier_silk_needs_credit");
  });

  it("stores a silk supplier as credit regardless of posted mode", () => {
    const parsed = parsePartnerInput({
      ...both,
      roles: ["supplier"],
      supplierKind: "silk",
      paymentMode: "postpaid",
    });
    expect(parsed.supplier).toEqual({ kind: "silk" });
    expect(parsed.paymentMode).toBe("credit");
  });

  it("validates contact phone digit count", () => {
    expect(
      refusal(() =>
        parsePartnerInput({ ...customerOnly, contactPhone: "123" }),
      ),
    ).toBe("invalid_contact_phone");
    expect(
      parsePartnerInput({ ...customerOnly, contactPhone: "0901 234 567" })
        .contactPhone,
    ).toBe("0901 234 567");
    expect(
      parsePartnerInput({ ...customerOnly, contactPhone: "" }).contactPhone,
    ).toBeNull();
    expect(
      parsePartnerInput({ ...customerOnly, contactPhone: "+84 901 234 567" })
        .contactPhone,
    ).toBe("+84 901 234 567");
    expect(
      refusal(() =>
        parsePartnerInput({ ...customerOnly, contactPhone: "0901-abc-567" }),
      ),
    ).toBe("invalid_contact_phone");
  });

  it("clears shipping address when partner has no customer role", () => {
    expect(
      parsePartnerInput({
        name: "Minh Long",
        fullName: "Minh Long",
        roles: ["supplier"],
        supplierKind: "material",
        paymentMode: "prepaid",
        shippingAddress: "123 Street",
      }).shippingAddress,
    ).toBeNull();
  });
});

describe("partnerChanges", () => {
  it("returns one row per changed field", () => {
    expect(
      partnerChanges(before, {
        name: "An Phát mới",
        fullName: null,
        taxCode: null,
        contactName: null,
        contactPhone: null,
        shippingAddress: null,
        brands: [],
        paymentMode: "postpaid",
        customer: { salespersonId: null },
        supplier: null,
      }),
    ).toEqual([
      { field: "name", before: "Công ty An Phát", after: "An Phát mới" },
      { field: "payment_mode", before: "prepaid", after: "postpaid" },
    ]);
  });

  it("writes one row for a changed tax code", () => {
    expect(
      partnerChanges(before, {
        name: before.name,
        fullName: null,
        taxCode: "0312345678",
        contactName: null,
        contactPhone: null,
        shippingAddress: null,
        brands: [],
        paymentMode: before.paymentMode,
        customer: before.customer,
        supplier: null,
      }),
    ).toEqual([{ field: "tax_code", before: null, after: "0312345678" }]);
  });

  it("names each role field once", () => {
    expect(
      partnerChanges(
        {
          name: "Công ty An Phát",
          fullName: null,
          taxCode: null,
          contactName: null,
          contactPhone: null,
          shippingAddress: null,
          brands: [],
          paymentMode: "postpaid",
          customer: { salespersonId: null },
          supplier: { kind: "material" },
        },
        {
          name: "Công ty An Phát",
          fullName: null,
          taxCode: null,
          contactName: null,
          contactPhone: null,
          shippingAddress: null,
          brands: [],
          paymentMode: "prepaid",
          customer: { salespersonId: "employee-1" },
          supplier: { kind: "silk" },
        },
      ),
    ).toEqual([
      { field: "salesperson_id", before: null, after: "employee-1" },
      { field: "supplier_kind", before: "material", after: "silk" },
      { field: "payment_mode", before: "postpaid", after: "prepaid" },
    ]);
  });

  it("writes the role name when a role is added", () => {
    expect(
      partnerChanges(before, {
        name: before.name,
        fullName: null,
        taxCode: null,
        contactName: null,
        contactPhone: null,
        shippingAddress: null,
        brands: [],
        paymentMode: before.paymentMode,
        customer: before.customer,
        supplier: { kind: "material" },
      }),
    ).toEqual([{ field: "supplier", before: null, after: "supplier" }]);
  });

  it("writes the role name when a role is removed", () => {
    expect(
      partnerChanges(
        {
          name: before.name,
          fullName: null,
          taxCode: null,
          contactName: null,
          contactPhone: null,
          shippingAddress: null,
          brands: [],
          paymentMode: "postpaid",
          customer: before.customer,
          supplier: { kind: "silk" },
        },
        {
          name: before.name,
          fullName: null,
          taxCode: null,
          contactName: null,
          contactPhone: null,
          shippingAddress: null,
          brands: [],
          paymentMode: "postpaid",
          customer: before.customer,
          supplier: null,
        },
      ),
    ).toEqual([{ field: "supplier", before: "supplier", after: null }]);
  });

  it("normalizes suggested brands and tracks brand changes under customer ownership", () => {
    const parsed = parsePartnerInput({
      ...customerOnly,
      brands: ["  Brand  A ", "brand a", "Brand B"],
    });
    expect(parsed.brands).toEqual(["Brand A", "Brand B"]);
    expect(fieldOwner("brands")).toBe("customer");
    expect(
      partnerChanges(before, { ...before, brands: ["Brand A", "Brand B"] }),
    ).toEqual([{ field: "brands", before: null, after: "Brand A, Brand B" }]);
  });

  it("preserves omitted unowned role on partial PATCH while letting director drop roles", () => {
    const dual: PartnerSnapshot = {
      name: "Hai Vai",
      fullName: null,
      taxCode: null,
      contactName: null,
      contactPhone: null,
      shippingAddress: null,
      brands: ["Vạn Phát"],
      paymentMode: "postpaid",
      customer: { salespersonId: "e-1" },
      supplier: { kind: "material" },
    };
    const salesPatch = parsePartnerInput(
      resolvePartnerPatchRaw(
        {
          name: "Hai Vai Mới",
          fullName: "Hai Vai Mới",
          roles: ["customer"],
          paymentMode: "postpaid",
          salespersonId: "e-1",
          brands: ["Vạn Phát", "Thương Hiệu X"],
        },
        dual,
        { customer: true, supplier: false },
      ),
    );
    expect(salesPatch.supplier).toEqual({
      kind: "material",
    });
    expect(salesPatch.paymentMode).toBe("postpaid");

    const accountantPatch = parsePartnerInput(
      resolvePartnerPatchRaw(
        {
          name: "Hai Vai Mới",
          fullName: "Hai Vai Mới",
          roles: ["supplier"],
          supplierKind: "silk",
          paymentMode: "postpaid",
        },
        dual,
        { customer: false, supplier: true },
      ),
    );
    expect(accountantPatch.customer).toEqual({
      salespersonId: "e-1",
    });
    expect(accountantPatch.brands).toEqual(["Vạn Phát"]);

    const directorDrop = parsePartnerInput(
      resolvePartnerPatchRaw(
        {
          name: "Hai Vai Mới",
          fullName: "Hai Vai Mới",
          roles: ["customer"],
          paymentMode: "postpaid",
          salespersonId: "e-1",
        },
        dual,
        { customer: true, supplier: true },
      ),
    );
    expect(directorDrop.supplier).toBeNull();
  });

  it("writes the full name when changed", () => {
    expect(
      partnerChanges(before, {
        ...before,
        fullName: "Công ty Cổ phần Bao bì An Phát",
      }),
    ).toEqual([
      {
        field: "full_name",
        before: null,
        after: "Công ty Cổ phần Bao bì An Phát",
      },
    ]);
  });

  it("writes nothing when no field changes", () => {
    expect(partnerChanges(before, { ...before })).toEqual([]);
  });
});

describe("authority", () => {
  it("gives each changed field one owner", () => {
    expect(fieldOwner("name")).toBe("shared");
    expect(fieldOwner("full_name")).toBe("shared");
    expect(fieldOwner("tax_code")).toBe("shared");
    expect(fieldOwner("payment_mode")).toBe("shared");
    expect(fieldOwner("customer")).toBe("customer");
    expect(fieldOwner("salesperson_id")).toBe("customer");
    expect(fieldOwner("supplier")).toBe("supplier");
    expect(fieldOwner("supplier_kind")).toBe("supplier");
    expect(fieldOwner("shipping_address")).toBe("customer");
  });

  it("refuses only the changed fields the actor may not touch", () => {
    const kindOnly = [
      { field: "name", before: "a", after: "b" },
      { field: "supplier_kind", before: "material", after: "silk" },
    ];
    expect(
      refusedChanges(kindOnly, { customer: true, supplier: false }),
    ).toEqual([kindOnly[1]]);
    expect(
      refusedChanges(kindOnly, { customer: false, supplier: true }),
    ).toEqual([]);
    expect(
      refusedChanges(kindOnly, { customer: true, supplier: true }),
    ).toEqual([]);
  });

  it("refuses no shared identity field for either role action", () => {
    const changes = [{ field: "tax_code", before: null, after: "0312345678" }];
    expect(
      refusedChanges(changes, { customer: true, supplier: false }),
    ).toEqual([]);
    expect(
      refusedChanges(changes, { customer: false, supplier: true }),
    ).toEqual([]);
  });

  it("needs an action for at least one role the partner holds", () => {
    expect(
      holdsAnyRoleAction(
        rolesOf({ customer: before.customer, supplier: null }),
        {
          customer: false,
          supplier: true,
        },
      ),
    ).toBe(false);
    expect(
      holdsAnyRoleAction(
        rolesOf({ customer: before.customer, supplier: null }),
        {
          customer: true,
          supplier: false,
        },
      ),
    ).toBe(true);
    expect(
      holdsAnyRoleAction(
        rolesOf({ customer: null, supplier: { kind: "silk" } }),
        {
          customer: false,
          supplier: true,
        },
      ),
    ).toBe(true);
  });

  it("needs an action for every role in a create request", () => {
    const customerAction = { customer: true, supplier: false };
    expect(holdsEveryRoleAction(["customer"], customerAction)).toBe(true);
    expect(holdsEveryRoleAction(["customer", "supplier"], customerAction)).toBe(
      false,
    );
    expect(holdsEveryRoleAction([], customerAction)).toBe(false);
    expect(
      holdsEveryRoleAction(["customer", "supplier"], {
        customer: true,
        supplier: true,
      }),
    ).toBe(true);
  });
});

describe("statusChange", () => {
  it("writes one row when a partner is deactivated", () => {
    expect(statusChange("active", "inactive")).toEqual({
      field: "status",
      before: "active",
      after: "inactive",
    });
  });

  it("writes nothing when the status already matches", () => {
    expect(statusChange("inactive", "inactive")).toBeNull();
  });
});

describe("partner patch carries contact fields the form leaves out", () => {
  it("keeps stored contact name, phone, and shipping address when the patch omits them", () => {
    const before = {
      name: "An Nhiên",
      fullName: null,
      taxCode: null,
      contactName: "Chị Lan",
      contactPhone: "+84 901 234 567",
      shippingAddress: "12 Lê Lợi",
      brands: [],
      paymentMode: "prepaid" as const,
      customer: { salespersonId: null },
      supplier: null,
    };
    const resolved = resolvePartnerPatchRaw(
      { name: "An Nhiên", roles: ["customer"], paymentMode: "prepaid" },
      before,
      { customer: true, supplier: true },
    ) as Record<string, unknown>;
    expect(resolved.contactName).toBe("Chị Lan");
    expect(resolved.contactPhone).toBe("+84 901 234 567");
    expect(resolved.shippingAddress).toBe("12 Lê Lợi");
  });
});
