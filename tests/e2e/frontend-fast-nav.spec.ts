import { establishSession, expect, resetFixture, test } from "./fixture.ts";

const DIRECTOR_PHONE = "0901000003";
const TEMP_PASSWORD = "VanPhat!2026";
const NEW_PASSWORD = "VanPhat!2026-doi";

test(
  "fast nav: one /api/access/me post-login, cached tab switch, no child mutation refetch",
  { tag: ["@PERF"] },
  async ({ page, request }) => {
    test.setTimeout(60_000);
    await resetFixture(request);

    const meRequests: string[] = [];
    const order: string[] = [];
    page.on("request", (req) => {
      const pathname = new URL(req.url()).pathname;
      if (pathname === "/api/access/me") {
        meRequests.push(req.method());
        order.push("me");
      }
      if (pathname.includes("SalesPage")) order.push("sales-chunk");
    });

    try {
      const preload = page.waitForRequest((req) =>
        new URL(req.url()).pathname.includes("SalesPage"),
      );
      await page.goto("/sign-in");
      await preload;

      await page.locator("#phoneNumber").fill(DIRECTOR_PHONE);
      await page.locator("#password").fill(TEMP_PASSWORD);
      await page.locator('button[type="submit"]').click();
      await expect(page).toHaveURL(/\/change-password$/);
      await page.locator("#currentPassword").fill(TEMP_PASSWORD);
      await page.locator("#newPassword").fill(NEW_PASSWORD);
      await page.locator("#confirmPassword").fill(NEW_PASSWORD);
      await page.locator('button[type="submit"]').click();
      await expect(page).toHaveURL(/\/sales$/);
      await expect(page.getByTestId("sales-title")).toBeVisible();
      expect(order.indexOf("sales-chunk")).toBeGreaterThanOrEqual(0);
      expect(order.indexOf("sales-chunk")).toBeLessThan(order.indexOf("me"));

      await page.getByRole("button", { name: "Đăng xuất" }).click();
      await expect(page).toHaveURL(/\/sign-in$/);

      meRequests.length = 0;
      await page.locator("#phoneNumber").fill(DIRECTOR_PHONE);
      await page.locator("#password").fill(NEW_PASSWORD);
      const [signedIn] = await Promise.all([
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname ===
              "/api/auth/sign-in/phone-number" &&
            response.request().method() === "POST",
        ),
        page.locator('button[type="submit"]').click(),
      ]);
      expect(signedIn.status()).toBe(200);
      await expect(page).toHaveURL(/\/sales$/);
      await expect(page.getByTestId("sales-title")).toBeVisible();
      expect(meRequests).toEqual(["GET"]);

      for (const [screen, path, marker] of [
        ["production", "/production", "production-board"],
        ["money", "/money", "money-title"],
        ["inventory", "/inventory", "inventory-title"],
        ["catalog", "/catalog", "catalog-title"],
        ["sales", "/sales", "sales-title"],
      ] as const) {
        await page.locator(`aside.sidebar a[data-screen="${screen}"]`).click();
        await expect(page).toHaveURL(new RegExp(`${path}$`));
        await expect(page.getByTestId(marker)).toBeVisible();
      }
      expect(meRequests).toEqual(["GET"]);

      await page.locator('aside.sidebar a[data-screen="catalog"]').click();
      await expect(page).toHaveURL(/\/catalog$/);
      await page.getByTestId("catalog-tab-employee").click();
      const row = page
        .getByTestId("employee-row")
        .filter({ hasText: "0901000002" });
      await expect(row).toBeVisible();
      const [reset, reloaded] = await Promise.all([
        page.waitForResponse(
          (response) =>
            /\/api\/access\/employees\/[^/]+\/reset-password$/.test(
              new URL(response.url()).pathname,
            ) && response.request().method() === "POST",
        ),
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === "/api/catalog/screen" &&
            response.request().method() === "GET",
        ),
        row.getByTestId("reset-employee-password").click(),
      ]);
      expect(reset.status()).toBe(200);
      expect(reloaded.status()).toBe(200);
      await expect(page.getByTestId("temp-password")).toBeVisible();
      expect(meRequests).toEqual(["GET"]);
    } finally {
      await resetFixture(request);
    }
  },
);

test(
  "sales loader: one /api/sales/screen request, no legacy orders/options",
  { tag: ["@PERF"] },
  async ({ page, request }) => {
    test.setTimeout(60_000);
    await resetFixture(request);
    const salesRequests: string[] = [];
    page.on("request", (req) => {
      const pathname = new URL(req.url()).pathname;
      if (pathname.startsWith("/api/sales/")) salesRequests.push(pathname);
    });

    try {
      await establishSession(page, DIRECTOR_PHONE);
      await expect(page.getByTestId("sales-title")).toBeVisible();
      salesRequests.length = 0;

      await page.goto("/sales");
      await expect(page.getByTestId("sales-title")).toBeVisible();
      expect(
        salesRequests.filter((path) => path === "/api/sales/screen"),
      ).toEqual(["/api/sales/screen"]);
      expect(
        salesRequests.filter(
          (path) =>
            path === "/api/sales/orders" || path === "/api/sales/options",
        ),
      ).toEqual([]);
    } finally {
      await resetFixture(request);
    }
  },
);

test(
  "quotations loader: one /api/sales/quotations/screen request, no legacy list/options",
  { tag: ["@PERF"] },
  async ({ page, request }) => {
    test.setTimeout(60_000);
    await resetFixture(request);
    const quotationRequests: string[] = [];
    page.on("request", (req) => {
      const pathname = new URL(req.url()).pathname;
      if (
        pathname.startsWith("/api/sales/quotations") ||
        pathname === "/api/sales/options"
      ) {
        quotationRequests.push(pathname);
      }
    });

    try {
      await establishSession(page, DIRECTOR_PHONE);
      await expect(page.getByTestId("sales-title")).toBeVisible();
      quotationRequests.length = 0;

      await page.goto("/quotations");
      await expect(page.getByTestId("quote-title")).toBeVisible();
      expect(
        quotationRequests.filter(
          (path) => path === "/api/sales/quotations/screen",
        ),
      ).toEqual(["/api/sales/quotations/screen"]);
      expect(
        quotationRequests.filter(
          (path) =>
            path === "/api/sales/quotations" || path === "/api/sales/options",
        ),
      ).toEqual([]);
    } finally {
      await resetFixture(request);
    }
  },
);

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`primary screens keep their content edge at ${viewport.width}px`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize(viewport);
    await resetFixture(request);
    await establishSession(page, DIRECTOR_PHONE);
    await page.goto("/sales");
    await expect(page.getByTestId("sales-title")).toBeVisible();

    const edge = () =>
      page
        .locator("#main-content")
        .evaluate(
          (main) =>
            main.getBoundingClientRect().left +
            Number.parseFloat(getComputedStyle(main).paddingLeft),
        );
    const initialEdge = await edge();
    await page.screenshot({
      path: test.info().outputPath("before-navigation.png"),
    });
    let release = () => {};
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/production/screen", async (route) => {
      await blocked;
      await route.continue();
    });
    const mobile = viewport.width < 768;
    const navigate = async (screen: string) => {
      if (mobile) await page.getByRole("button", { name: "Mở menu" }).click();
      await page.locator(`aside.sidebar a[data-screen="${screen}"]`).click();
    };

    try {
      await navigate("production");
      await expect(page.locator(".shell__progress")).toBeVisible();
      await expect(page.getByTestId("sales-title")).toBeVisible();
      expect(await edge()).toBe(initialEdge);
    } finally {
      release();
    }
    await expect(page).toHaveURL(/\/production$/);
    expect(await edge()).toBe(initialEdge);
    await page.screenshot({
      path: test.info().outputPath("after-navigation.png"),
    });
    for (const [screen, path, marker] of [
      ["purchase", "/purchase", "purchase-title"],
      ["inventory", "/inventory", "inventory-title"],
      ["money", "/money", "money-title"],
      ["catalog", "/catalog", "catalog-title"],
      ["sales", "/sales", "sales-title"],
    ] as const) {
      await navigate(screen);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByTestId(marker)).toBeVisible();
      expect(await edge()).toBe(initialEdge);
    }
    const current = page.getByRole("button", {
      name: "Tháng này",
      exact: true,
    });
    await expect(current).toHaveAttribute("aria-pressed", "true");
    await page
      .getByRole("button", { name: "Tháng trước", exact: true })
      .click();
    await expect(page).toHaveURL(/period=last_month/);
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Tháng trước", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    console.log(
      `Content edge ${initialEdge}px with 0px shift at ${viewport.width}×${viewport.height}`,
    );
  });
}

test("revisiting a cached Money screen redirects after an expired session", async ({
  page,
  request,
}) => {
  await resetFixture(request);
  await establishSession(page, DIRECTOR_PHONE);
  await page.goto("/money");
  await expect(page.getByTestId("money-page")).toBeVisible();
  await page.locator('aside.sidebar a[data-screen="sales"]').click();
  await expect(page.getByTestId("sales-title")).toBeVisible();

  await page.clock.setFixedTime(new Date(Date.now() + 2_000));
  await page.route("**/api/money/screen", (route) =>
    route.fulfill({ status: 401, json: { error: "unauthorized" } }),
  );
  await page.locator('aside.sidebar a[data-screen="money"]').click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByTestId("money-page")).toHaveCount(0);
});

test("signing out in a second tab clears the displayed Money screen", async ({
  page,
  request,
}) => {
  await resetFixture(request);
  await establishSession(page, DIRECTOR_PHONE);
  await page.goto("/money");
  await expect(page.getByTestId("money-page")).toBeVisible();
  const other = await page.context().newPage();
  try {
    await other.goto("/sales");
    await other.getByRole("button", { name: "Đăng xuất" }).click();
    await expect(other).toHaveURL(/\/sign-in$/);
    await expect(page).toHaveURL(/\/sign-in$/);
    await expect(page.getByTestId("money-page")).toHaveCount(0);
  } finally {
    await other.close();
  }
});
