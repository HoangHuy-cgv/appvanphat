import {
  establishSession,
  expect,
  resetFixture,
  setChipChecked,
  test,
  type Page,
} from "./fixture.ts";

const DIRECTOR_PHONE = "0901000003";

async function createSupplier(
  page: Page,
  name: string,
): Promise<{ id: string; code: string }> {
  await page.goto("/catalog");
  const openButton = page.getByTestId("open-create-partner");
  if (!(await page.getByTestId("create-partner").isVisible())) {
    await openButton.click();
  }
  await expect(page.getByTestId("create-partner")).toBeVisible();
  await page.locator("#create-partner-name").fill(name);
  await page.locator("#create-partner-full-name").fill(name);
  await setChipChecked(page.getByTestId("create-partner-role-supplier"), true);
  await page
    .getByTestId("create-partner-supplier-kind")
    .selectOption("material");
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.url().endsWith("/api/catalog/partners") &&
        candidate.request().method() === "POST",
    ),
    page.getByTestId("create-partner-submit").click(),
  ]);
  expect(response.status()).toBe(201);
  const body = (await response.json()) as {
    partner: { id: string; code: string };
  };
  return body.partner;
}

test(
  "C9 concurrent edit: a stale partner save answers 409 and shows the Vietnamese reload notice",
  { tag: ["@C9"] },
  async ({ browser, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);

    const context = await browser.newContext();
    const page = await context.newPage();
    await establishSession(page, DIRECTOR_PHONE);

    const name = `Xưởng tranh chấp ${Date.now()}`;
    const partner = await createSupplier(page, name);

    await page.getByTestId("catalog-search").fill(partner.code);
    const row = page.locator(
      `[data-testid="partner-row"][data-partner-code="${partner.code}"]`,
    );
    await expect(row).toBeVisible();
    await row.click();
    await page.getByRole("button", { name: "Sửa" }).click();
    const editForm = page.getByTestId("edit-partner");
    await expect(editForm).toBeVisible();

    const rivalBase = `${name} (bản mới hơn)`;
    let rivalName = rivalBase;
    const rivalBody = () => ({
      name: rivalName,
      fullName: rivalName,
      roles: ["supplier"],
      supplierKind: "material",
      supplierPaymentMode: "postpaid",
    });
    const drawerToken = await editForm
      .locator('input[name="updatedAt"]')
      .inputValue();
    expect(drawerToken).not.toBe("");
    let currentToken = drawerToken;
    for (
      let attempt = 0;
      attempt < 3 && currentToken === drawerToken;
      attempt += 1
    ) {
      if (attempt > 0) {
        await page.waitForTimeout(1100);
        rivalName = `${rivalBase} #${attempt + 1}`;
      }
      const rival = await page.request.patch(
        `/api/catalog/partners/${partner.id}`,
        {
          data: rivalBody(),
        },
      );
      expect(rival.status()).toBe(200);
      const listed = await page.request.get("/api/catalog/partners");
      expect(listed.ok()).toBe(true);
      const listedBody = (await listed.json()) as {
        partners: { id: string; updatedAt: string }[];
      };
      currentToken =
        listedBody.partners.find((entry) => entry.id === partner.id)
          ?.updatedAt ?? "";
    }
    expect(currentToken).not.toBe(drawerToken);

    await editForm.locator('input[name="name"]').fill(`${name} (bản cũ)`);
    const [saveResponse] = await Promise.all([
      page.waitForResponse(
        (candidate) =>
          candidate.url().endsWith(`/api/catalog/partners/${partner.id}`) &&
          candidate.request().method() === "PATCH",
      ),
      page.getByTestId("save-partner").click(),
    ]);
    expect(saveResponse.status()).toBe(409);
    expect(await saveResponse.json()).toEqual({ error: "concurrent_edit" });

    const notice = page.getByTestId("conflict-notice");
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(
      "Dữ liệu đã có người khác cập nhật, vui lòng tải lại rồi thử lại",
    );

    const stored = await page.request.get("/api/catalog/partners");
    expect(stored.ok()).toBe(true);
    const storedBody = (await stored.json()) as {
      partners: { id: string; name: string }[];
    };
    expect(
      storedBody.partners.find((entry) => entry.id === partner.id)?.name,
    ).toBe(rivalName);

    await context.close();
  },
);
