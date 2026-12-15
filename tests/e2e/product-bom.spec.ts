import path from "node:path";

import type { BomLineRow } from "../../src/modules/catalog/public.ts";
import type { MaterialRow } from "../../src/modules/catalog/public.ts";
import type { ProductRow } from "../../src/modules/catalog/public.ts";
import {
  establishSession,
  expect,
  resetFixture,
  test,
  type Locator,
  type Page,
} from "./fixture.ts";

const ACCOUNTANT_PHONE = "0901000002";
const WORKSHOP_PHONE = "0901000005";

type ProductValues = {
  name: string;
  productGroup: string;
  printType: string;
  webWidthMm: string;
  finishedWidthMm: string;
};

function rowOf(page: Page, code: string): Locator {
  return page.locator(
    `[data-testid="product-row"][data-product-code="${code}"]`,
  );
}

async function openProductDrawer(page: Page, code: string): Promise<void> {
  await page.keyboard.press("Escape");
  await page.getByTestId("catalog-tab-product").click();
  await page.getByTestId("catalog-search").fill(code);
  await rowOf(page, code).click();
  await expect(page.getByTestId("bom-lines")).toBeVisible();
}

async function createMaterial(page: Page, name: string): Promise<MaterialRow> {
  const drawer = page.getByTestId("create-material");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await page.getByTestId("open-create-material").click();
  await expect(drawer).toBeVisible();
  await drawer.locator('input[name="name"]').fill(name);
  await drawer.locator('input[name="fullName"]').fill(name);
  await drawer.locator("#create-material-group").selectOption("film");
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        new URL(candidate.url()).pathname === "/api/catalog/materials" &&
        candidate.request().method() === "POST",
    ),
    page.getByTestId("create-material-submit").click(),
  ]);
  expect(response.status()).toBe(201);
  const body = (await response.json()) as {
    material?: MaterialRow;
    error?: string;
  };
  expect(body.material).toBeTruthy();
  await expect(drawer).toBeHidden();
  return body.material as MaterialRow;
}

async function createProduct(
  page: Page,
  values: ProductValues,
): Promise<ProductRow> {
  await page.keyboard.press("Escape");
  if (!(await page.getByTestId("create-product").isVisible())) {
    await page.getByTestId("open-create-product").click();
  }
  await expect(page.getByTestId("create-product")).toBeVisible();
  const form = page.getByTestId("create-product");
  await form.locator('input[name="name"]').fill(values.name);
  await form.locator('input[name="fullName"]').fill(values.name);
  await form
    .locator('select[name="productGroup"]')
    .selectOption(values.productGroup);
  await form.locator('select[name="printType"]').selectOption(values.printType);
  await form.locator('input[name="webWidthMm"]').fill(values.webWidthMm);
  await form
    .locator('input[name="finishedWidthMm"]')
    .fill(values.finishedWidthMm);
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        new URL(candidate.url()).pathname === "/api/catalog/products" &&
        candidate.request().method() === "POST",
    ),
    page.getByTestId("create-product-submit").click(),
  ]);
  expect(response.status()).toBe(201);
  const body = (await response.json()) as {
    product?: ProductRow;
    error?: string;
  };
  expect(body.product).toBeTruthy();
  const product = body.product as ProductRow;
  expect(product.code).toMatch(/^SP-\d{5}$/);
  return product;
}

async function saveBom(
  page: Page,
  product: ProductRow,
  lines: { materialId: string; quantity: string }[],
): Promise<{ status: number; changed?: number; error?: string }> {
  const editor = page.getByTestId("bom-editor");
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] as { materialId: string; quantity: string };
    if (index > 0) await editor.getByTestId("bom-add-line").click();
    await editor
      .getByTestId(`bom-material-${index}`)
      .selectOption(line.materialId);
    await editor
      .getByTestId(`bom-quantity-${index}`)
      .fill(line.quantity.replace(".", ","));
    await expect(editor.getByTestId(`bom-quantity-${index}`)).toHaveValue(
      line.quantity.replace(".", ","),
    );
  }
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        new URL(candidate.url()).pathname ===
          `/api/catalog/products/${product.id}/bom` &&
        candidate.request().method() === "POST",
    ),
    editor.getByTestId("bom-save").click(),
  ]);
  const body = (await response.json().catch(() => ({}))) as {
    changed?: number;
    error?: string;
  };
  return {
    status: response.status(),
    ...(body.changed === undefined ? {} : { changed: body.changed }),
    ...(body.error === undefined ? {} : { error: body.error }),
  };
}

function listBom(page: Page, productId: string): Promise<BomLineRow[]> {
  return page.evaluate(async (id) => {
    const response = await fetch(`/api/catalog/products/${id}/bom`);
    const body = (await response.json()) as { bom?: BomLineRow[] };
    return body.bom ?? [];
  }, productId);
}

function postBomLines(
  page: Page,
  productId: string,
  lines: { materialId: string; quantity: string }[],
): Promise<{ status: number; error?: string; changed?: number }> {
  return page.evaluate(
    async ({ id, payload }) => {
      const response = await fetch(`/api/catalog/products/${id}/bom`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ lines: payload }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        changed?: number;
        error?: string;
      };
      return {
        status: response.status,
        ...(body.changed === undefined ? {} : { changed: body.changed }),
        ...(body.error === undefined ? {} : { error: body.error }),
      };
    },
    { id: productId, payload: lines },
  );
}

function linesOf(lines: readonly BomLineRow[]): string[] {
  return lines.map((line) => `${line.code} ${line.quantityMicros}`).sort();
}

test(
  "C4 current BOM: in-place edit and a repeated save",
  { tag: ["@C4"] },
  async ({ browser, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);

    const stamp = Date.now();
    const accountantContext = await browser.newContext();
    const accountantPage = await accountantContext.newPage();
    await establishSession(accountantPage, ACCOUNTANT_PHONE);
    await accountantPage.goto("/catalog");
    await accountantPage.getByTestId("catalog-tab-material").click();
    await accountantPage.getByTestId("open-create-material").click();
    await expect(accountantPage.getByTestId("create-material")).toBeVisible();
    const film = await createMaterial(accountantPage, `Màng PET ${stamp}`);
    const ink = await createMaterial(accountantPage, `Mực in ${stamp}`);
    const glue = await createMaterial(accountantPage, `Keo ghép ${stamp}`);
    await accountantContext.close();

    const context = await browser.newContext();
    const page = await context.newPage();
    await establishSession(page, WORKSHOP_PHONE);
    await page.goto("/catalog");
    await page.getByTestId("catalog-tab-product").click();
    await page.getByTestId("open-create-product").click();
    await expect(page.getByTestId("create-product")).toBeVisible();

    const product = await createProduct(page, {
      name: `Cuộn định mức ${stamp}`,
      productGroup: "laminated_roll",
      printType: "rotogravure",
      webWidthMm: "700",
      finishedWidthMm: "350",
    });
    await page.reload();
    await page.getByTestId("catalog-tab-product").click();
    await expect(page.getByPlaceholder("Tìm sản phẩm...")).toBeVisible();
    await page.getByTestId("catalog-search").fill(product.code);
    const productRow = rowOf(page, product.code);
    await expect(productRow).toBeVisible();
    await productRow.click();
    await expect(page.getByTestId("bom-empty")).toBeVisible();
    await expect(page.getByTestId("bom-editor")).toBeVisible();
    await expect(page.getByTestId("bom-editor")).toContainText("m/m");

    const nextLines = [
      { materialId: film.id, quantity: "1.6" },
      { materialId: ink.id, quantity: "0.25" },
      { materialId: glue.id, quantity: "0.125" },
    ];
    const firstSave = await saveBom(page, product, [
      { materialId: film.id, quantity: "1.5" },
      { materialId: ink.id, quantity: "0.25" },
    ]);
    expect(firstSave.status).toBe(200);
    expect(firstSave.changed).toBe(2);

    await openProductDrawer(page, product.code);
    const firstList = page.getByTestId("bom-lines");
    await expect(firstList).toContainText(film.code);
    await expect(firstList).toContainText(ink.code);
    await expect(firstList).toContainText("1,5");
    await expect(firstList).toContainText("0,25");
    await expect(page.getByTestId("bom-line")).toHaveCount(2);

    const afterFirst = await listBom(page, product.id);
    expect(linesOf(afterFirst)).toEqual(
      [`${film.code} 1500000`, `${ink.code} 250000`].sort(),
    );

    const secondSave = await saveBom(page, product, nextLines);
    expect(secondSave.status).toBe(200);
    expect(secondSave.changed).toBeGreaterThan(0);

    await openProductDrawer(page, product.code);
    const editedList = page.getByTestId("bom-lines");
    await expect(editedList).toContainText(glue.code);
    await expect(editedList).toContainText("1,6");
    await expect(editedList).not.toContainText("1,5");
    await expect(page.getByTestId("bom-line")).toHaveCount(3);
    const afterEdit = await listBom(page, product.id);
    expect(linesOf(afterEdit)).toEqual(
      [
        `${film.code} 1600000`,
        `${ink.code} 250000`,
        `${glue.code} 125000`,
      ].sort(),
    );
    await editedList.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: path.join(test.info().outputDir, "63a-success.png"),
    });

    const repeated = await postBomLines(page, product.id, nextLines);
    expect(repeated.status).toBe(200);
    expect(repeated.changed).toBe(0);
    expect(linesOf(await listBom(page, product.id))).toEqual(
      linesOf(afterEdit),
    );

    const beforeUnknown = await listBom(page, product.id);
    const unknownMaterial = await postBomLines(page, product.id, [
      { materialId: `missing-${stamp}`, quantity: "1" },
    ]);
    expect(unknownMaterial.status).toBe(400);
    expect(unknownMaterial.error).toBe("unknown_material");
    await page.reload();
    expect(await listBom(page, product.id)).toEqual(beforeUnknown);
    await openProductDrawer(page, product.code);
    await expect(page.getByTestId("bom-lines")).not.toContainText("1,5");
    console.log(
      "63: an in-place save replaced 1.5, a repeated save changed nothing, and an unknown material left the stored lines",
    );

    await resetFixture(request);
    await context.close();
  },
);
