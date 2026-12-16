import path from "node:path";

import {
  establishSession,
  expect,
  resetFixture,
  test,
  type Page,
} from "./fixture.ts";

const ACCOUNTANT_PHONE = "0901000002";
const DIRECTOR_PHONE = "0901000003";
const SALES_PHONE = "0901000004";

type HireResult = {
  status: number;
  error: string;
  code?: string | undefined;
  tempPassword?: string | undefined;
};

function postEmployee(page: Page, body: unknown): Promise<HireResult> {
  return page.evaluate(async (payload) => {
    const response = await fetch("/api/access/employees", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = (await response.json()) as {
      error?: string;
      employee?: { code: string };
      tempPassword?: string;
    };
    return {
      status: response.status,
      error: result.error ?? "",
      code: result.employee?.code,
      tempPassword: result.tempPassword,
    };
  }, body);
}

test(
  "C6 employee master: hire, role move, offboard, and the refused sign-in",
  { tag: ["@C6"] },
  async ({ browser, request }) => {
    await resetFixture(request);

    const accountantContext = await browser.newContext();
    const accountant = await accountantContext.newPage();
    await establishSession(accountant, ACCOUNTANT_PHONE);
    await accountant.goto("/catalog");
    await accountant.getByTestId("catalog-tab-employee").click();
    await expect(accountant.getByTestId("open-create-employee")).toBeVisible();

    const listed = await accountant.request.get("/api/access/employees");
    expect(listed.ok()).toBeTruthy();
    const listedBody = (await listed.json()) as {
      employees: { code: string }[];
    };
    const maxSuffix = listedBody.employees.reduce((max, entry) => {
      const match = /^NV-(\d+)$/.exec(entry.code);
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    const expectedCode = `NV-${String(maxSuffix + 1).padStart(5, "0")}`;

    const hireName = `Thợ thử ${Date.now()}`;
    const hirePhone = `0902${String(Date.now()).slice(-6)}`;
    await accountant.getByTestId("open-create-employee").click();
    await accountant.getByTestId("create-employee").screenshot({
      path: path.join(test.info().outputDir, "create-name-fields.png"),
    });
    await accountant.getByTestId("create-employee-name").fill(hireName);
    await accountant.getByTestId("create-employee-phone").fill(hirePhone);
    await accountant.getByTestId("create-employee-role").selectOption("sales");
    const [created] = await Promise.all([
      accountant.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === "/api/access/employees" &&
          response.request().method() === "POST",
      ),
      accountant.getByTestId("create-employee-submit").click(),
    ]);
    expect(created.status()).toBe(201);
    const createdBody = (await created.json()) as {
      employee: { id: string; code: string };
      tempPassword?: string;
    };
    expect(createdBody.employee.code).toMatch(/^NV-\d{5}$/);
    expect(createdBody.employee.code).toBe(expectedCode);
    expect(createdBody.tempPassword).toBeUndefined();
    await expect(accountant.getByTestId("temp-password")).toHaveCount(0);
    const hireId = createdBody.employee.id;
    console.log(
      `hire: ${created.status()} ${createdBody.employee.code} ${hireName}`,
    );

    await accountant.getByTestId("catalog-search").fill(hirePhone);
    const hireRow = accountant.locator('[data-testid="employee-row"]', {
      hasText: hirePhone,
    });
    await expect(hireRow).toBeVisible();

    for (const [payload, status, error] of [
      [
        { name: "Trùng số", phone: hirePhone, role: "sales" },
        409,
        "duplicate_phone",
      ],
      [
        {
          name: "Hai vai",
          phone: "0902000001",
          role: "sales",
          roles: ["sales", "accountant"],
        },
        400,
        "second_role",
      ],
      [
        { name: "Giám đốc mới", phone: "0902000002", role: "director" },
        400,
        "director_not_assignable",
      ],
    ] as const) {
      const refused = await postEmployee(accountant, payload);
      expect(refused.status).toBe(status);
      expect(refused.error).toBe(error);
    }
    console.log(
      "hire refusals: duplicate phone 409, second role 400, director chair 400",
    );

    const salesContext = await browser.newContext();
    const sales = await salesContext.newPage();
    await establishSession(sales, SALES_PHONE);
    const salesHire = await postEmployee(sales, {
      name: "Kinh doanh thêm",
      phone: "0902000003",
      role: "sales",
    });
    expect(salesHire.status).toBe(403);
    expect(salesHire.error).toBe("no_permission");
    console.log(`sales hire: ${salesHire.status} no_permission`);

    const directorContext = await browser.newContext();
    const director = await directorContext.newPage();
    await establishSession(director, DIRECTOR_PHONE);
    await director.goto("/catalog");
    await director.getByTestId("catalog-tab-employee").click();
    await director.getByTestId("catalog-search").fill(hirePhone);
    const directorRow = director.locator('[data-testid="employee-row"]', {
      hasText: hirePhone,
    });
    await expect(directorRow).toBeVisible();
    await directorRow.click();
    await director.getByRole("button", { name: "Đổi vai" }).click();
    await director
      .getByTestId("edit-employee-role")
      .selectOption("workshop_manager");
    const [moved] = await Promise.all([
      director.waitForResponse(
        (response) =>
          new URL(response.url()).pathname ===
            `/api/access/employees/${hireId}` &&
          response.request().method() === "PATCH",
      ),
      director.getByTestId("save-employee").click(),
    ]);
    expect(moved.status()).toBe(200);
    await expect(
      director.locator('[data-testid="change-log-row"]'),
    ).toHaveCount(2);
    console.log("role move: 200, hire row plus role row in the log");

    await director.keyboard.press("Escape");
    await directorRow.click();
    const [gone] = await Promise.all([
      director.waitForResponse(
        (response) =>
          new URL(response.url()).pathname ===
            `/api/access/employees/${hireId}/deactivate` &&
          response.request().method() === "POST",
      ),
      director.getByTestId("deactivate-employee").click(),
    ]);
    expect(gone.status()).toBe(200);
    await expect(directorRow).toContainText("Đã ngưng");
    console.log("offboard: 200, row reads Đã ngưng");

    const refusedSignIn = await request.post("/api/auth/sign-in/phone-number", {
      data: { phoneNumber: hirePhone, password: "wrong-password" },
    });
    expect(refusedSignIn.status()).toBe(401);
    expect(await refusedSignIn.json()).toEqual({
      error: "wrong_credentials",
      message: "Số điện thoại hoặc mật khẩu không đúng",
    });
    console.log("offboarded sign-in: 401 generic credential error");

    const secondPhone = `0903${String(Date.now()).slice(-6)}`;
    const second = await postEmployee(director, {
      name: "Thợ mới",
      phone: secondPhone,
      role: "sales",
    });
    expect(second.status).toBe(201);
    expect(second.tempPassword?.length).toBeGreaterThanOrEqual(10);
    const firstSignIn = await request.post("/api/auth/sign-in/phone-number", {
      data: { phoneNumber: secondPhone, password: second.tempPassword },
    });
    expect(firstSignIn.status()).toBe(200);
    const meBefore = await request.get("/api/access/me");
    expect(meBefore.status()).toBe(409);
    expect(await meBefore.json()).toEqual({ error: "must_change_password" });
    console.log("new hire: sign-in 200, first access 409 must_change_password");

    await resetFixture(request);
    await accountantContext.close();
    await directorContext.close();
    await salesContext.close();
  },
);
