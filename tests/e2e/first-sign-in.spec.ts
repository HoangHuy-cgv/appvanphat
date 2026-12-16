import { expect, resetFixture, test } from "./fixture.ts";

const PHONE = "0901000002";
const TEMP_PASSWORD = "VanPhat!2026";
const NEW_PASSWORD = "VanPhat!2026-doi";
const HOME_NAME = "Lan";

test(
  "A1 first sign-in: refuse access until the temporary password is changed",
  { tag: ["@A1"] },
  async ({ page, request }) => {
    await resetFixture(request);
    let changed = false;
    try {
      await page.goto("/sign-in");
      await page.locator("#phoneNumber").fill(PHONE);
      await page.locator("#password").fill(TEMP_PASSWORD);
      const [refused] = await Promise.all([
        page.waitForResponse(
          (response) => new URL(response.url()).pathname === "/api/access/me",
        ),
        page.locator('button[type="submit"]').click(),
      ]);
      expect(refused.status()).toBe(409);
      expect(await refused.json()).toEqual({ error: "must_change_password" });
      await expect(page).toHaveURL(/\/change-password$/);

      await test.step("current_password_wrong: a wrong current password stays on the form", async () => {
        await page.locator("#currentPassword").fill(`${TEMP_PASSWORD}-sai`);
        await page.locator("#newPassword").fill(NEW_PASSWORD);
        await page.locator("#confirmPassword").fill(NEW_PASSWORD);
        const [refused] = await Promise.all([
          page.waitForResponse(
            (response) =>
              new URL(response.url()).pathname === "/api/auth/change-password",
          ),
          page.locator('button[type="submit"]').click(),
        ]);
        expect(refused.status()).toBe(400);
        await expect(page.getByRole("alert")).toHaveText(
          "Mật khẩu hiện tại không đúng",
        );
        await expect(page).toHaveURL(/\/change-password$/);
      });

      await test.step("change_password_failed: a rejected new password stays on the form", async () => {
        await page.locator("#currentPassword").fill(TEMP_PASSWORD);
        await page.locator("#newPassword").fill("abc");
        await page.locator("#confirmPassword").fill("abc");
        const [refused] = await Promise.all([
          page.waitForResponse(
            (response) =>
              new URL(response.url()).pathname === "/api/auth/change-password",
          ),
          page.locator('button[type="submit"]').click(),
        ]);
        expect(refused.status()).toBe(400);
        await expect(page.getByRole("alert")).toHaveText(
          "Không đổi được mật khẩu",
        );
        await expect(page).toHaveURL(/\/change-password$/);
      });

      await page.locator("#currentPassword").fill(TEMP_PASSWORD);
      await page.locator("#newPassword").fill(NEW_PASSWORD);
      await page.locator("#confirmPassword").fill(NEW_PASSWORD);
      const [changedResponse] = await Promise.all([
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === "/api/auth/change-password",
        ),
        page.locator('button[type="submit"]').click(),
      ]);
      expect(changedResponse.status()).toBe(200);
      changed = true;

      await expect(page).toHaveURL(/\/sales$/);
      await expect(page.getByTestId("sales-title")).toBeVisible();
      await expect(page.locator(".sidebar__name")).toContainText(HOME_NAME);
    } finally {
      if (changed) {
        const restored = await page.evaluate(
          async ({ currentPassword, newPassword }) => {
            const response = await fetch("/api/auth/change-password", {
              method: "POST",
              credentials: "include",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                currentPassword,
                newPassword,
                revokeOtherSessions: false,
              }),
            });
            return response.status;
          },
          { currentPassword: NEW_PASSWORD, newPassword: TEMP_PASSWORD },
        );
        expect(restored).toBe(200);
        await resetFixture(request);
      }
    }
  },
);
