import {
  establishSession,
  expect,
  resetFixture,
  test,
  type Page,
  setChipChecked,
} from "./fixture.ts";

const DIRECTOR_PHONE = "0901000003";
const ACCOUNTANT_PHONE = "0901000002";
const SALES_PHONE = "0901000004";

type Partner = {
  id: string;
  code: string;
  name: string;
  fullName: string;
  taxCode: string | null;
  status: string;
  paymentMode: string;
  customer: { salespersonId: string | null } | null;
  supplier: { kind: string } | null;
};

function inputOf(partner: Partner) {
  return {
    name: partner.name,
    fullName: partner.fullName,
    taxCode: partner.taxCode ?? "",
    roles: [
      ...(partner.customer === null ? [] : ["customer"]),
      ...(partner.supplier === null ? [] : ["supplier"]),
    ],
    paymentMode: partner.paymentMode ?? "prepaid",
    salespersonId: partner.customer?.salespersonId ?? "",
    supplierKind: partner.supplier?.kind ?? "material",
  };
}

function readPartner(page: Page, id: string): Promise<Partner | null> {
  return page.evaluate(async (partnerId) => {
    const response = await fetch("/api/catalog/partners");
    const body = (await response.json()) as { partners?: Partner[] };
    return (
      (body.partners ?? []).find((entry) => entry.id === partnerId) ?? null
    );
  }, id);
}

function readPartnerByCode(page: Page, code: string): Promise<Partner | null> {
  return page.evaluate(async (partnerCode) => {
    const response = await fetch("/api/catalog/partners");
    const body = (await response.json()) as { partners?: Partner[] };
    return (
      (body.partners ?? []).find((entry) => entry.code === partnerCode) ?? null
    );
  }, code);
}

function historyFields(page: Page, id: string): Promise<string[]> {
  return page.evaluate(async (partnerId) => {
    const response = await fetch(`/api/catalog/partners/${partnerId}/history`);
    const body = (await response.json()) as { history?: { field: string }[] };
    return (body.history ?? []).map((row) => row.field);
  }, id);
}

function patchPartner(
  page: Page,
  id: string,
  payload: unknown,
): Promise<{ status: number; error?: string }> {
  return page.evaluate(
    async ({ partnerId, body }) => {
      const response = await fetch(`/api/catalog/partners/${partnerId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const answer = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      return {
        status: response.status,
        ...(answer.error ? { error: answer.error } : {}),
      };
    },
    { partnerId: id, body: payload },
  );
}

function createPartnerRequest(
  page: Page,
  payload: unknown,
): Promise<{ status: number; error?: string; code?: string }> {
  return page.evaluate(async (body) => {
    const response = await fetch("/api/catalog/partners", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const answer = (await response.json().catch(() => ({}))) as {
      error?: string;
      partner?: { code?: string } | null;
    };
    return {
      status: response.status,
      ...(answer.error ? { error: answer.error } : {}),
      ...(answer.partner?.code ? { code: answer.partner.code } : {}),
    };
  }, payload);
}

function deactivatePartner(
  page: Page,
  id: string,
): Promise<{ status: number; error?: string }> {
  return page.evaluate(async (partnerId) => {
    const response = await fetch(
      `/api/catalog/partners/${partnerId}/deactivate`,
      {
        method: "POST",
      },
    );
    const answer = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    return {
      status: response.status,
      ...(answer.error ? { error: answer.error } : {}),
    };
  }, id);
}

function rowOf(page: Page, code: string) {
  return page.locator(
    `[data-testid="partner-row"][data-partner-code="${code}"]`,
  );
}

async function createThroughForm(
  page: Page,
  name: string,
  roles: { customer: boolean; supplier: boolean },
  supplier: { kind: string; paymentMode: string },
): Promise<Partner> {
  await page.keyboard.press("Escape");
  if (!(await page.locator("#create-partner-name").isVisible())) {
    await page.getByTestId("open-create-partner").click();
  }
  const nameInput = page.locator("#create-partner-name");
  await expect(nameInput).toBeVisible();
  await nameInput.fill(name);
  await page.locator("#create-partner-full-name").fill(name);
  const customerBox = page.getByTestId("create-partner-role-customer");
  const supplierBox = page.getByTestId("create-partner-role-supplier");
  await setChipChecked(customerBox, roles.customer);
  await setChipChecked(supplierBox, roles.supplier);
  if (roles.supplier) {
    await page
      .getByTestId("create-partner-supplier-kind")
      .selectOption(supplier.kind);
    await page
      .getByTestId("create-partner-payment-mode")
      .selectOption(supplier.paymentMode);
  }
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.url().endsWith("/api/catalog/partners") &&
        candidate.request().method() === "POST",
    ),
    page.getByTestId("create-partner-submit").click(),
  ]);
  expect(response.status()).toBe(201);
  const body = (await response.json()) as { partner: Partner };
  await expect(page.locator("#create-partner-name")).toBeHidden({
    timeout: 15_000,
  });
  return body.partner;
}

test(
  "C2 partner role authority: a save that touches a field the actor may not change is refused whole",
  { tag: ["@C2"] },
  async ({ browser, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);

    const directorContext = await browser.newContext();
    const director = await directorContext.newPage();
    await establishSession(director, DIRECTOR_PHONE);
    await director.goto("/catalog");

    const twoStep = await createThroughForm(
      director,
      `Đối tác hai vai ${Date.now()}`,
      { customer: true, supplier: false },
      { kind: "material", paymentMode: "postpaid" },
    );
    const customerOnly = await createThroughForm(
      director,
      `Đối tác khách ${Date.now()}`,
      { customer: true, supplier: false },
      { kind: "material", paymentMode: "prepaid" },
    );
    const directorBoth = await createPartnerRequest(director, {
      name: `Giám đốc tạo hai vai ${Date.now()}`,
      fullName: `Giám đốc tạo hai vai ${Date.now()}`,
      roles: ["customer", "supplier"],
      paymentMode: "postpaid",
      supplierKind: "material",
    });
    expect(directorBoth.status).toBe(201);
    console.log(
      `setup: ${twoStep.code} customer-only, ${customerOnly.code} customer-only, director both-role request ${directorBoth.status}`,
    );

    const accountantContext = await browser.newContext();
    const accountant = await accountantContext.newPage();
    await establishSession(accountant, ACCOUNTANT_PHONE);
    await accountant.goto("/catalog");

    const accountantCustomerCreate = await createPartnerRequest(accountant, {
      name: "Kế toán tạo khách",
      fullName: "Kế toán tạo khách",
      roles: ["customer"],
    });
    expect(accountantCustomerCreate.status).toBe(201);
    const createdByAccountant = await readPartnerByCode(
      accountant,
      accountantCustomerCreate.code ?? "",
    );
    expect(createdByAccountant?.customer).not.toBeNull();
    expect(createdByAccountant?.supplier).toBeNull();
    expect(createdByAccountant?.status).toBe("active");

    const refusedAccountantBoth = await createPartnerRequest(accountant, {
      name: "Kế toán tạo hai vai",
      fullName: "Kế toán tạo hai vai",
      roles: ["customer", "supplier"],
      paymentMode: "postpaid",
      supplierKind: "material",
    });
    expect(refusedAccountantBoth.status).toBe(403);
    expect(refusedAccountantBoth.error).toBe("no_permission");

    const refusedDeactivate = await deactivatePartner(
      accountant,
      customerOnly.id,
    );
    expect(refusedDeactivate.status).toBe(403);
    expect(refusedDeactivate.error).toBe("no_permission");
    await accountant.reload();
    await accountant.getByTestId("catalog-search").fill(customerOnly.code);
    await expect(rowOf(accountant, customerOnly.code)).toBeVisible();
    console.log(
      `accountant: customer create ${accountantCustomerCreate.status}, both-role create ${refusedAccountantBoth.status}, deactivate ${refusedDeactivate.status}, row stays in the active list`,
    );

    const bothRolesInput = {
      ...inputOf(twoStep),
      roles: ["customer", "supplier"],
      paymentMode: "postpaid",
      supplierKind: "material",
    };
    const refusedAddSupplier = await patchPartner(
      accountant,
      twoStep.id,
      bothRolesInput,
    );
    expect(refusedAddSupplier.status).toBe(403);
    expect(refusedAddSupplier.error).toBe("no_permission");
    const movePostpaid = await patchPartner(director, twoStep.id, {
      ...inputOf(twoStep),
      paymentMode: "postpaid",
    });
    expect(movePostpaid.status).toBe(200);
    const addSupplierRole = await patchPartner(
      accountant,
      twoStep.id,
      bothRolesInput,
    );
    expect(addSupplierRole.status).toBe(200);
    const finished = await readPartner(director, twoStep.id);
    expect(finished?.supplier).toEqual({ kind: "material" });
    expect(finished?.paymentMode).toBe("postpaid");
    expect((await historyFields(director, twoStep.id)).sort()).toEqual([
      "payment_mode",
      "supplier",
    ]);
    console.log(
      `two steps: ${twoStep.code} customer by the Director, supplier by the accountant ${addSupplierRole.status}, one supplier log row`,
    );

    const before = await readPartner(accountant, twoStep.id);
    expect(before).not.toBeNull();
    const historyBefore = await historyFields(accountant, twoStep.id);
    const refusedContext = await browser.newContext();
    const refusedPage = await refusedContext.newPage();
    await establishSession(refusedPage, SALES_PHONE);
    const customerField = await patchPartner(refusedPage, twoStep.id, {
      ...inputOf(before as Partner),
      paymentMode: "postpaid",
    });
    expect(customerField.status).toBe(403);
    expect(customerField.error).toBe("no_permission");
    await refusedContext.close();
    const afterCustomerField = await readPartner(accountant, twoStep.id);
    expect(afterCustomerField?.paymentMode).toBe(before?.paymentMode);
    expect(await historyFields(accountant, twoStep.id)).toEqual(historyBefore);
    console.log(
      `sales on director customer: ${customerField.status}, stored mode ${afterCustomerField?.paymentMode}, ${historyBefore.length} log rows before and after`,
    );

    const supplierField = await patchPartner(accountant, twoStep.id, {
      ...inputOf(afterCustomerField as Partner),
      supplierKind: "silk",
      paymentMode: "credit",
    });
    expect(supplierField.status).toBe(200);
    expect((await readPartner(accountant, twoStep.id))?.supplier).toEqual({
      kind: "silk",
    });
    expect((await readPartner(accountant, twoStep.id))?.paymentMode).toBe(
      "credit",
    );
    const restored = await patchPartner(accountant, twoStep.id, {
      ...inputOf((await readPartner(accountant, twoStep.id)) as Partner),
      supplierKind: "material",
    });
    expect(restored.status).toBe(200);
    console.log(
      `accountant supplier-owned field: ${supplierField.status}, kind reached silk and back`,
    );

    const noKind = await createPartnerRequest(accountant, {
      name: "Thiếu loại",
      fullName: "Thiếu loại",
      roles: ["supplier"],
    });
    expect(noKind.status).toBe(400);
    expect(noKind.error).toBe("invalid_supplier_kind");

    const wrongKind = await createPartnerRequest(accountant, {
      name: "Sai loại",
      fullName: "Sai loại",
      roles: ["supplier"],
      supplierKind: "cylinder",
      paymentMode: "prepaid",
    });
    expect(wrongKind.status).toBe(400);
    expect(wrongKind.error).toBe("invalid_supplier_kind");

    const silkPrepaid = await createPartnerRequest(accountant, {
      name: "Lụa sai kỳ hạn",
      fullName: "Lụa sai kỳ hạn",
      roles: ["supplier"],
      supplierKind: "silk",
      paymentMode: "prepaid",
    });
    expect(silkPrepaid.status).toBe(400);
    expect(silkPrepaid.error).toBe("supplier_silk_needs_credit");
    console.log(
      `supplier refusals: no kind ${noKind.status} ${noKind.error}, cylinder ${wrongKind.status} ${wrongKind.error}, silk prepaid ${silkPrepaid.status} ${silkPrepaid.error}`,
    );

    const supplierOnly = await createPartnerRequest(accountant, {
      name: `Nhà cung cấp thử ${Date.now()}`,
      fullName: `Nhà cung cấp thử ${Date.now()}`,
      roles: ["supplier"],
      supplierKind: "material",
      paymentMode: "postpaid",
    });
    expect(supplierOnly.status).toBe(201);
    expect(Number(supplierOnly.code?.replace(/^DT-/, ""))).toBe(
      Number((directorBoth.code ?? "").replace(/^DT-/, "")) + 2,
    );
    await accountant.reload();
    const supplierCode = supplierOnly.code;
    expect(supplierCode).toBeTruthy();
    await accountant.getByTestId("catalog-search").fill(supplierCode ?? "");
    await expect(rowOf(accountant, supplierCode ?? "")).toBeVisible();
    await expect(rowOf(accountant, supplierCode ?? "")).toHaveAttribute(
      "data-partner-roles",
      "supplier",
    );
    console.log(
      `supplier-only create: ${supplierOnly.status} ${supplierOnly.code}, classified NCC`,
    );

    const salesContext = await browser.newContext();
    const sales = await salesContext.newPage();
    await establishSession(sales, SALES_PHONE);
    await sales.goto("/catalog");
    await expect(sales.getByTestId("screen-refusal")).toHaveCount(0);
    await expect(
      sales.getByTestId("catalog-tabs").getByRole("tab"),
    ).toHaveCount(1);
    await expect(sales.getByTestId("catalog-tabs").getByRole("tab")).toHaveText(
      /Đối tác/,
    );
    const [salesMat, salesTool, salesCreateProd] = await Promise.all([
      sales.evaluate(
        async () => (await fetch("/api/catalog/materials")).status,
      ),
      sales.evaluate(
        async () => (await fetch("/api/catalog/print-tools")).status,
      ),
      sales.evaluate(
        async () =>
          (
            await fetch("/api/catalog/products", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                name: "Cam ban hang tao san pham",
                fullName: "Cam ban hang tao san pham",
              }),
            })
          ).status,
      ),
    ]);
    expect(salesMat).toBe(403);
    expect(salesTool).toBe(403);
    expect(salesCreateProd).toBe(403);

    const salesSupplierField = await patchPartner(sales, twoStep.id, {
      ...inputOf((await readPartner(director, twoStep.id)) as Partner),
      supplierKind: "silk",
      paymentMode: "credit",
    });
    expect(salesSupplierField.status).toBe(403);
    const salesDeactivate = await deactivatePartner(sales, twoStep.id);
    expect(salesDeactivate.status).toBe(403);

    const directorEmployees = await director.evaluate(async () => {
      const res = await fetch("/api/access/employees");
      return (await res.json()) as {
        employees: { id: string; phone: string }[];
      };
    });
    const sellerId = directorEmployees.employees.find(
      (entry) => entry.phone === SALES_PHONE,
    )?.id;
    expect(sellerId).toBeTruthy();

    const bothOwnedRes = await director.evaluate(async (sid) => {
      const res = await fetch("/api/catalog/partners", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: `Khach kiem ncc ${Date.now()}`,
          fullName: `Khach kiem ncc ${Date.now()}`,
          brands: ["Nhan Rieng A"],
          roles: ["customer", "supplier"],
          paymentMode: "prepaid",
          salespersonId: sid,
          supplierKind: "material",
        }),
      });
      return (await res.json()) as { partner: Partner };
    }, sellerId!);
    const salesListBody = await sales.evaluate(async () => {
      const res = await fetch("/api/catalog/partners");
      return (await res.json()) as { partners: Partner[] };
    });
    const redactedView = salesListBody.partners.find(
      (p) => p.id === bothOwnedRes.partner.id,
    );
    expect(redactedView).toBeTruthy();
    expect(redactedView?.supplier).toBeNull();
    const partialPatch = await patchPartner(sales, bothOwnedRes.partner.id, {
      name: `${bothOwnedRes.partner.name} sua`,
      fullName: `${bothOwnedRes.partner.name} sua`,
      brands: ["Nhan Rieng A", "Nhan Rieng B"],
      roles: ["customer"],
      paymentMode: "prepaid",
      salespersonId: sellerId,
    });
    expect(partialPatch.status).toBe(200);
    const verifiedAfter = (await readPartner(
      director,
      bothOwnedRes.partner.id,
    )) as Partner;
    expect(verifiedAfter.supplier).toEqual({ kind: "material" });
    expect(verifiedAfter.paymentMode).toBe("prepaid");
    expect(verifiedAfter.name).toBe(`${bothOwnedRes.partner.name} sua`);

    console.log(
      `sales: catalog partner-only tab OK, supplier redacted + preserved on partial PATCH, deactivate ${salesDeactivate.status}`,
    );

    await director.reload();
    const directorBefore = await readPartner(director, twoStep.id);
    const directorHistoryBefore = await historyFields(director, twoStep.id);
    const directorSupplierField = await patchPartner(director, twoStep.id, {
      ...inputOf(directorBefore as Partner),
      supplierKind: "silk",
      paymentMode: "credit",
    });
    expect(directorSupplierField.status).toBe(200);
    const directorAfter = await readPartner(director, twoStep.id);
    expect(directorAfter?.supplier?.kind).toBe("silk");
    expect((await historyFields(director, twoStep.id)).length).toBe(
      directorHistoryBefore.length + 1,
    );
    console.log(
      `director supplier-owned field: ${directorSupplierField.status}, stored kind ${directorAfter?.supplier?.kind}, ${directorHistoryBefore.length} log rows before and one more after`,
    );

    const directorSupplier = await createPartnerRequest(director, {
      name: `Giám đốc tạo nhà cung cấp ${Date.now()}`,
      fullName: `Giám đốc tạo nhà cung cấp ${Date.now()}`,
      roles: ["supplier"],
      supplierKind: "material",
      paymentMode: "postpaid",
    });
    expect(directorSupplier.status).toBe(201);
    expect(directorSupplier.code).toMatch(/^DT-\d{5}$/);

    await director.getByTestId("catalog-search").fill(twoStep.code);
    const row = rowOf(director, twoStep.code);
    await row.click();
    const [deactivated] = await Promise.all([
      director.waitForResponse(
        (candidate) =>
          candidate
            .url()
            .endsWith(`/api/catalog/partners/${twoStep.id}/deactivate`) &&
          candidate.request().method() === "POST",
      ),
      director.getByTestId("deactivate-partner").click(),
    ]);
    expect(deactivated.status()).toBe(200);
    await expect(rowOf(director, twoStep.code)).toHaveCount(0);
    await expect(director.locator(".strip--success")).toContainText(
      twoStep.code,
    );
    await expect(director.locator(".strip--success")).toContainText("Đã ngưng");
    await expect(director.locator('[data-testid="change-log"]')).toContainText(
      "Trạng thái",
    );
    await expect(director.locator('[data-testid="change-log"]')).toContainText(
      "Đã ngưng",
    );
    console.log(
      `deactivate: director ${deactivated.status()}, row gone, strip ${await director.locator(".strip--success").innerText()}, status logged`,
    );

    await resetFixture(request);
    await directorContext.close();
    await accountantContext.close();
    await salesContext.close();
  },
);

test(
  "C2 partner role authority: reverse two-step, the accountant creates a supplier and the Director adds the customer role",
  { tag: ["@C2"] },
  async ({ browser, request }) => {
    await resetFixture(request);

    const accountantContext = await browser.newContext();
    const accountant = await accountantContext.newPage();
    await establishSession(accountant, ACCOUNTANT_PHONE);
    await accountant.goto("/catalog");

    const supplierOnly = await createThroughForm(
      accountant,
      `Nhà cung cấp hai bước ngược ${Date.now()}`,
      { customer: false, supplier: true },
      { kind: "material", paymentMode: "postpaid" },
    );
    expect(supplierOnly.customer).toBeNull();

    const directorContext = await browser.newContext();
    const director = await directorContext.newPage();
    await establishSession(director, DIRECTOR_PHONE);
    await director.goto("/catalog");

    const addCustomerRole = await patchPartner(director, supplierOnly.id, {
      ...inputOf(supplierOnly),
      roles: ["customer", "supplier"],
      paymentMode: "postpaid",
    });
    expect(addCustomerRole.status).toBe(200);
    const finished = await readPartner(director, supplierOnly.id);
    expect(finished?.code).toBe(supplierOnly.code);
    expect(finished?.paymentMode).toBe("postpaid");
    expect(finished?.supplier).toEqual({ kind: "material" });

    const customerOwned = (
      await historyFields(director, supplierOnly.id)
    ).filter(
      (field) =>
        field === "customer" ||
        field === "payment_mode" ||
        field === "salesperson_id",
    );
    expect(customerOwned).toEqual(["customer"]);

    await director.reload();
    await director.getByTestId("catalog-search").fill(supplierOnly.code);
    await expect(rowOf(director, supplierOnly.code)).toHaveCount(1);
    await expect(rowOf(director, supplierOnly.code)).toContainText("Đối tác");
    await expect(rowOf(director, supplierOnly.code)).toContainText("Trả sau");
    console.log(
      `reverse two steps: ${supplierOnly.code} supplier by the accountant, customer by the Director ${addCustomerRole.status}, listed as Đối tác, one customer log row`,
    );

    await resetFixture(request);
    await accountantContext.close();
    await directorContext.close();
  },
);
