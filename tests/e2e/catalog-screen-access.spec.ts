import path from "node:path";

import {
  EMPLOYEE_LABEL,
  LABEL,
  TERM,
} from "../../src/modules/access/public.ts";
import {
  establishSession,
  expect,
  resetFixture,
  test,
  type Page,
} from "./fixture.ts";

const WAREHOUSE_PHONE = "0901000001";
const ACCOUNTANT_PHONE = "0901000002";
const DIRECTOR_PHONE = "0901000003";
const TEMP_PASSWORD = "VanPhat!2026";
const NEW_PASSWORD = "VanPhat!2026-doi";

async function signInAndChangePassword(
  page: Page,
  phone: string,
): Promise<void> {
  await page.goto("/sign-in");
  await page.locator("#phoneNumber").fill(phone);
  await page.locator("#password").fill(TEMP_PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/change-password$/);
  await page.locator("#currentPassword").fill(TEMP_PASSWORD);
  await page.locator("#newPassword").fill(NEW_PASSWORD);
  await page.locator("#confirmPassword").fill(NEW_PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL("/");
}

test(
  "A3 screen refusal: the warehouse opens the catalog route and reads no catalog data",
  { tag: ["@A3"] },
  async ({ browser, request }) => {
    await resetFixture(request);

    const context = await browser.newContext();
    const page = await context.newPage();
    await signInAndChangePassword(page, WAREHOUSE_PHONE);

    await page.goto("/catalog");
    await expect(page.getByTestId("screen-refusal")).toBeVisible();
    await expect(page.getByTestId("screen-refusal-message")).toHaveText(
      LABEL.no_permission,
    );
    await expect(page.locator("body")).not.toContainText(
      "Unexpected Application Error",
    );
    await expect(page.getByTestId("partner-list")).toHaveCount(0);
    await expect(page.getByTestId("material-list")).toHaveCount(0);
    await expect(page.getByTestId("screen-refusal-back")).toHaveAttribute(
      "href",
      "/",
    );
    await expect(page.getByTestId("screen-refusal-back")).toContainText(
      TERM.back_to_home,
    );
    await page.screenshot({
      path: path.join(test.info().outputDir, "47-catalog-refusal.png"),
      fullPage: true,
    });

    const data = await page.evaluate(async () => {
      const response = await fetch("/api/catalog/partners");
      return {
        status: response.status,
        body: (await response.json()) as { error?: string },
      };
    });
    expect(data.status).toBe(403);
    expect(data.body.error).toBe("no_permission");

    await page.getByTestId("screen-refusal-back").click();
    await expect(page).toHaveURL("/");
    console.log(
      `refusal: page rendered, list api ${data.status} ${data.body.error}, back link reached ${new URL(page.url()).pathname}`,
    );

    await resetFixture(request);
    await context.close();
  },
);

test(
  "A1 unlock control: the director unlocks from the catalog screen and the accountant is refused",
  { tag: ["@A1"] },
  async ({ browser, request }) => {
    test.setTimeout(45_000);
    await resetFixture(request);

    const warehouseContext = await browser.newContext();
    const warehouse = await warehouseContext.newPage();
    await signInAndChangePassword(warehouse, WAREHOUSE_PHONE);

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const wrong = await request.post("/api/auth/sign-in/phone-number", {
        data: {
          phoneNumber: WAREHOUSE_PHONE,
          password: `sai-mat-khau-${attempt}`,
        },
      });
      expect(wrong.status()).toBe(401);
    }
    const locked = await request.post("/api/auth/sign-in/phone-number", {
      data: { phoneNumber: WAREHOUSE_PHONE, password: NEW_PASSWORD },
    });
    expect(locked.status()).toBe(423);
    expect((await locked.json()) as { error?: string }).toEqual({
      error: "account_locked",
    });

    const accountantContext = await browser.newContext();
    const accountant = await accountantContext.newPage();
    await establishSession(accountant, ACCOUNTANT_PHONE);
    await accountant.goto("/catalog");
    await expect(accountant.getByTestId("unlock-account")).toHaveCount(0);
    const accountantControls = await accountant
      .getByTestId("unlock-account")
      .count();
    const accountantUnlock = await accountant.evaluate(async (phone) => {
      const response = await fetch("/api/access/unlock", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      return {
        status: response.status,
        body: (await response.json()) as { error?: string },
      };
    }, WAREHOUSE_PHONE);
    expect(accountantUnlock.status).toBe(403);
    expect(accountantUnlock.body.error).toBe("no_permission");

    const directorContext = await browser.newContext();
    const director = await directorContext.newPage();
    await establishSession(director, DIRECTOR_PHONE);
    await director.goto("/catalog");
    await director.getByTestId("catalog-tab-employee").click();
    const lockedRow = director
      .getByTestId("employee-row")
      .filter({ hasText: WAREHOUSE_PHONE });
    await expect(lockedRow).toContainText(EMPLOYEE_LABEL.locked);
    const control = lockedRow.getByTestId("unlock-account");
    await expect(control).toBeVisible();

    const stalePage = await directorContext.newPage();
    await stalePage.goto("/catalog");
    await stalePage.getByTestId("catalog-tab-employee").click();
    const staleRow = stalePage
      .getByTestId("employee-row")
      .filter({ hasText: WAREHOUSE_PHONE });
    const staleControl = staleRow.getByTestId("unlock-account");
    await expect(staleControl).toBeVisible();
    await director.getByTestId("unlock-section").screenshot({
      path: path.join(test.info().outputDir, "48-unlock-control.png"),
    });

    const [unlocked] = await Promise.all([
      director.waitForResponse(
        (response) => new URL(response.url()).pathname === "/api/access/unlock",
      ),
      control.click(),
    ]);
    expect(unlocked.status()).toBe(200);
    expect(await unlocked.json()).toEqual({ unlocked: true });
    await expect(director.getByTestId("unlock-result")).toHaveText(
      EMPLOYEE_LABEL.unlock_done,
    );
    await expect(lockedRow).toContainText(EMPLOYEE_LABEL.active);
    await expect(lockedRow.getByTestId("unlock-account")).toHaveCount(0);
    await expect(director.locator(".drawer-panel")).toHaveCount(0);

    await test.step("unlock_not_locked: a stale tab asks to unlock an already unlocked phone", async () => {
      await staleControl.click();
      await expect(stalePage.getByTestId("unlock-result")).toHaveText(
        EMPLOYEE_LABEL.unlock_not_locked,
      );
    });
    await stalePage.close();

    await lockedRow.click();
    const panel = director.locator(".drawer-panel");
    await expect(panel).toBeVisible();
    await expect(panel.locator(".drawer-header__title")).toHaveText("Hùng");
    await expect(panel).toContainText(EMPLOYEE_LABEL.active);
    const layering = await director.evaluate(() => {
      const backdrop = document.querySelector(
        ".drawer-backdrop",
      ) as HTMLElement;
      const toolbar = document.querySelector(
        ".catalog-tabs-bar",
      ) as HTMLElement;
      const drawer = document.querySelector(".drawer-panel") as HTMLElement;
      return {
        backdrop: Number(getComputedStyle(backdrop).zIndex),
        toolbar: Number(getComputedStyle(toolbar).zIndex),
        border: getComputedStyle(drawer).borderLeftWidth,
      };
    });
    expect(layering.backdrop).toBeGreaterThan(layering.toolbar);
    expect(layering.border).toBe("0px");
    await panel.screenshot({
      path: path.join(test.info().outputDir, "48-unlock-drawer.png"),
    });
    await panel.locator(".drawer-header__close").click();
    await expect(panel).toHaveCount(0);

    const again = await director.evaluate(async (phone) => {
      const response = await fetch("/api/access/unlock", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      return response.json();
    }, WAREHOUSE_PHONE);
    expect(again).toEqual({ unlocked: false });

    const afterContext = await browser.newContext();
    const after = await afterContext.newPage();
    await after.goto("/sign-in");
    await after.locator("#phoneNumber").fill(WAREHOUSE_PHONE);
    await after.locator("#password").fill(NEW_PASSWORD);
    await after.locator('button[type="submit"]').click();
    await expect(after).toHaveURL("/");

    console.log(
      `unlock: accountant control ${accountantControls}, endpoint ${accountantUnlock.status} ${accountantUnlock.body.error}; director row action 200 unlocked, drawer above toolbar (${layering.backdrop} > ${layering.toolbar}), border ${layering.border}; owner signed in to ${new URL(after.url()).pathname}`,
    );

    await resetFixture(request);
    await warehouseContext.close();
    await accountantContext.close();
    await directorContext.close();
    await afterContext.close();
  },
);
