import path from "node:path";

import { FEATURES, type ProductRow } from "../../src/modules/catalog/public.ts";
import {
  establishSession,
  expect,
  resetFixture,
  test,
  type Locator,
  type Page,
  type PageResponse,
  setChipChecked,
} from "./fixture.ts";

const WORKSHOP_PHONE = "0901000005";

type ProductValues = {
  name?: string;
  fullName: string;
  productGroup?: string;
  printType?: string;
  pouchStyle?: string;
  sealType?: string;
  closure?: string;
  features?: string[];
  handleType?: string;
  cutPitchMm?: string;
  webWidthMm?: string;
  finishedWidthMm?: string;
  lengthMm?: string;
  widthMm?: string;
  thicknessMic?: string;
  bottomGussetMm?: string;
  sideGussetMm?: string;
  sizeClass?: string;
  colour?: string;
  sellingPrice?: string;
};

async function shot(page: Page, name: string, target?: Locator): Promise<void> {
  if (target) await target.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: path.join(test.info().outputDir, `${name}.png`),
  });
}

function rowOf(page: Page, code: string): Locator {
  return page.locator(
    `[data-testid="product-row"][data-product-code="${code}"]`,
  );
}

async function setInput(
  form: Locator,
  name: string,
  value: string | undefined,
): Promise<void> {
  if (value === undefined) return;
  await form.locator(`input[name="${name}"]`).fill(value);
}

async function setSelect(
  form: Locator,
  name: string,
  value: string | undefined,
): Promise<void> {
  if (value === undefined) return;
  await form.locator(`select[name="${name}"]`).selectOption(value);
}

async function setFeatures(
  form: Locator,
  scope: string,
  features: string[] | undefined,
): Promise<void> {
  if (features === undefined) return;
  for (const feature of FEATURES) {
    const box = form.getByTestId(`${scope}-feature-${feature}`);
    await setChipChecked(box, features.includes(feature));
  }
}

async function fillCreateProduct(
  page: Page,
  values: ProductValues,
): Promise<void> {
  if (!(await page.getByTestId("create-product").isVisible())) {
    await page.getByTestId("open-create-product").click();
    await expect(page.getByTestId("create-product")).toBeVisible();
  }
  const form = page.getByTestId("create-product");
  const scope = "create-product";
  await setInput(form, "name", values.name);
  await setInput(form, "fullName", values.fullName);
  await setSelect(form, "productGroup", values.productGroup ?? "");
  await setSelect(form, "printType", values.printType ?? "");
  await setSelect(form, "pouchStyle", values.pouchStyle ?? "");
  await setSelect(form, "sealType", values.sealType ?? "");
  await setSelect(form, "closure", values.closure ?? "");
  await setSelect(form, "handleType", values.handleType ?? "none");
  await setFeatures(form, scope, values.features ?? []);
  await setInput(form, "cutPitchMm", values.cutPitchMm ?? "");
  await setInput(form, "webWidthMm", values.webWidthMm ?? "");
  await setInput(form, "finishedWidthMm", values.finishedWidthMm ?? "");
  await setInput(form, "lengthMm", values.lengthMm ?? "");
  await setInput(form, "widthMm", values.widthMm ?? "");
  await setInput(form, "thicknessMic", values.thicknessMic ?? "");
  await setInput(form, "bottomGussetMm", values.bottomGussetMm ?? "");
  await setInput(form, "sideGussetMm", values.sideGussetMm ?? "");
  await setSelect(form, "sizeClass", values.sizeClass ?? "");
  await setSelect(form, "colour", values.colour ?? "");
  if (values.sellingPrice !== undefined) {
    await form.getByTestId(`${scope}-selling-price`).fill(values.sellingPrice);
    await expect(form.getByTestId(`${scope}-selling-price`)).toHaveValue(
      values.sellingPrice === ""
        ? ""
        : new Intl.NumberFormat("vi-VN").format(Number(values.sellingPrice)),
    );
  }
}

async function submitCreate(
  page: Page,
  values: ProductValues,
): Promise<PageResponse> {
  await fillCreateProduct(page, values);
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        new URL(candidate.url()).pathname === "/api/catalog/products" &&
        candidate.request().method() === "POST",
    ),
    page.getByTestId("create-product-submit").click(),
  ]);
  return response;
}

async function createSuccess(
  page: Page,
  values: ProductValues,
  label: string,
): Promise<ProductRow> {
  const response = await submitCreate(page, values);
  expect(response.status()).toBe(201);
  const body = (await response.json()) as {
    product?: ProductRow;
    error?: string;
  };
  expect(body.product).toBeTruthy();
  const product = body.product as ProductRow;
  expect(product.code).toMatch(/^SP-\d{5}$/);
  const search = page.getByTestId("catalog-search");
  await search.fill(product.code);
  await expect(rowOf(page, product.code)).toBeVisible();
  await search.fill("");
  console.log(
    `${label}: ${response.status()} ${product.code} lanes ${product.lanes ?? "—"} accessories ${product.accessorySteps.join(",") || "—"}`,
  );
  return product;
}

async function expectRefused(
  page: Page,
  label: string,
  response: PageResponse,
  status: number,
  code: string,
): Promise<void> {
  expect(response.status()).toBe(status);
  const body = (await response.json()) as { error?: string };
  expect(body.error).toBe(code);
  await expect(page.getByTestId("action-strip")).toContainText(code);
  await shot(page, `${label}-refused`, page.getByTestId("action-strip"));
  console.log(`${label}: refused ${response.status()} ${code}`);
}

function listProducts(page: Page): Promise<ProductRow[]> {
  return page.evaluate(async () => {
    const response = await fetch("/api/catalog/products");
    const body = (await response.json()) as { products?: ProductRow[] };
    return body.products ?? [];
  });
}

function postInjectedProduct(
  page: Page,
  payload: Record<string, unknown>,
): Promise<{ status: number; error?: string; product?: ProductRow }> {
  return page.evaluate(async (body) => {
    const response = await fetch("/api/catalog/products", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const answer = (await response.json().catch(() => ({}))) as {
      error?: string;
      product?: ProductRow;
    };
    return {
      status: response.status,
      ...(answer.error ? { error: answer.error } : {}),
      ...(answer.product ? { product: answer.product } : {}),
    };
  }, payload);
}

function patchInjectedProduct(
  page: Page,
  productId: string,
  payload: Record<string, unknown>,
): Promise<{
  status: number;
  error?: string;
  changed?: number;
  product?: ProductRow;
}> {
  return page.evaluate(
    async ({ id, body }) => {
      const response = await fetch(`/api/catalog/products/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const answer = (await response.json().catch(() => ({}))) as {
        error?: string;
        changed?: number;
        product?: ProductRow;
      };
      return {
        status: response.status,
        ...(answer.error ? { error: answer.error } : {}),
        ...(answer.changed === undefined ? {} : { changed: answer.changed }),
        ...(answer.product ? { product: answer.product } : {}),
      };
    },
    { id: productId, body: payload },
  );
}

function injectedPayload(product: ProductRow): Record<string, unknown> {
  return {
    name: product.name,
    fullName: product.fullName,
    productGroup: product.productGroup,
    printType: product.printType,
    pouchStyle: product.pouchStyle ?? "",
    sealType: product.sealType ?? "",
    closure: product.closure ?? "",
    features: product.features,
    handleType: product.handleType,
    cutPitchMm: product.cutPitchMm ?? "",
    webWidthMm: product.webWidthMm ?? "",
    finishedWidthMm: product.finishedWidthMm ?? "",
    lengthMm: product.lengthMm ?? "",
    widthMm: product.widthMm ?? "",
    thicknessMic: product.thicknessMic ?? "",
    bottomGussetMm: product.bottomGussetMm ?? "",
    sideGussetMm: product.sideGussetMm ?? "",
    sizeClass: product.sizeClass ?? "",
    colour: product.colour ?? "",
    sellingPrice: product.sellingPrice ?? "",
  };
}

test("C3 product master", { tag: ["@C3"] }, async ({ browser, request }) => {
  test.setTimeout(240_000);
  await resetFixture(request);

  const context = await browser.newContext();
  const page = await context.newPage();
  await establishSession(page, WORKSHOP_PHONE);
  await page.goto("/catalog");
  await page.getByTestId("catalog-tab-product").click();
  await page.getByTestId("open-create-product").click();
  await expect(page.getByTestId("create-product")).toBeVisible();
  await expect(
    page.locator('[name="lanes"], [name="has_spout"], [name="has_tag"]'),
  ).toHaveCount(0);

  const stamp = Date.now();
  const stockValues: ProductValues = {
    name: `Túi NGCS đỏ lớn ${stamp}`,
    fullName: `Túi NGCS đỏ lớn ${stamp}`,
    productGroup: "tui_ngcs",
    printType: "silk_screen",
    pouchStyle: "stand_up_pouch",
    sealType: "back_center",
    closure: "spout",
    features: [],
    handleType: "none",
    cutPitchMm: "200",
    webWidthMm: "700",
    finishedWidthMm: "350",
    lengthMm: "240",
    widthMm: "160",
    thicknessMic: "60",
    bottomGussetMm: "40",
    sideGussetMm: "",
    sizeClass: "large",
    colour: "red",
    sellingPrice: "",
  };

  const stockProduct = await createSuccess(
    page,
    stockValues,
    "49a product create",
  );
  const firstId = stockProduct.id;
  const firstCode = stockProduct.code;
  expect(stockProduct.lanes).toBe(2);
  expect(stockProduct.accessorySteps).toEqual(["fit_spout"]);
  await expect(rowOf(page, firstCode)).toHaveAttribute("data-lanes", "2");
  await expect(rowOf(page, firstCode)).toHaveAttribute(
    "data-accessory-steps",
    "fit_spout",
  );
  await expect(
    rowOf(page, firstCode).getByTestId("product-lanes"),
  ).toContainText("2");
  await expect(
    rowOf(page, firstCode).getByTestId("product-accessory-steps"),
  ).toContainText("Đóng vòi");
  await expect(
    page.locator('[name="lanes"], [name="has_spout"], [name="has_tag"]'),
  ).toHaveCount(0);
  await shot(page, "49a-success", rowOf(page, firstCode));
  console.log(
    `49a actual code ${firstCode}; the SP series starts at SP-00001 on a fresh database, this run continued the append-only series`,
  );

  const missingSpout = await submitCreate(page, {
    ...stockValues,
    name: `NGCS thiếu vòi ${stamp}`,
    fullName: `NGCS thiếu vòi ${stamp}`,
    closure: "open",
    colour: "yellow",
  });
  await expectRefused(page, "50", missingSpout, 400, "tui_ngcs_needs_spout");

  const quadWithoutSide = await submitCreate(page, {
    name: `Quad thiếu hông ${stamp}`,
    fullName: `Quad thiếu hông ${stamp}`,
    productGroup: "laminated_pouch",
    printType: "rotogravure",
    pouchStyle: "quad_seal",
    sealType: "",
    closure: "",
    features: [],
    handleType: "none",
    cutPitchMm: "",
    webWidthMm: "",
    finishedWidthMm: "",
    lengthMm: "300",
    widthMm: "200",
    thicknessMic: "50",
    bottomGussetMm: "",
    sideGussetMm: "",
    sizeClass: "",
    colour: "",
    sellingPrice: "",
  });
  await expectRefused(page, "51", quadWithoutSide, 400, "side_gusset_required");

  const rollWithStyle = await submitCreate(page, {
    name: `Cuộn có kiểu ${stamp}`,
    fullName: `Cuộn có kiểu ${stamp}`,
    productGroup: "laminated_roll",
    printType: "rotogravure",
    pouchStyle: "pillow_bag",
    sealType: "",
    closure: "",
    features: [],
    handleType: "none",
    cutPitchMm: "",
    webWidthMm: "700",
    finishedWidthMm: "350",
    lengthMm: "",
    widthMm: "",
    thicknessMic: "",
    bottomGussetMm: "",
    sideGussetMm: "",
    sizeClass: "",
    colour: "",
    sellingPrice: "",
  });
  await expectRefused(
    page,
    "52",
    rollWithStyle,
    400,
    "laminated_roll_has_no_pouch_style",
  );

  const lanesPayload = {
    ...injectedPayload(stockProduct),
    name: `NGCS đen lớn ${stamp}`,
    fullName: `NGCS đen lớn ${stamp}`,
    colour: "black",
    lanes: 3,
  };
  const lanesRefused = await postInjectedProduct(page, lanesPayload);
  expect(lanesRefused.status).toBe(400);
  expect(lanesRefused.error).toBe("lanes_mismatch");
  await page.reload();
  await page.getByTestId("catalog-search").fill(lanesPayload.name);
  await expect(page.getByTestId("product-row")).toHaveCount(0);
  await shot(page, "53-refused", page.locator(".catalog-table-wrap"));
  console.log(
    "53: no honest form sends lanes; injected lanes 3 into a signed-in POST and got 400 lanes_mismatch; after reload the list still holds the same row count and the image shows that unchanged list",
  );
  const lanesStored = await postInjectedProduct(page, {
    ...lanesPayload,
    lanes: 2,
  });
  expect(lanesStored.status).toBe(201);
  expect(lanesStored.product?.lanes).toBe(2);
  const blackCode = lanesStored.product?.code ?? "";
  expect(blackCode).toMatch(/^SP-\d{5}$/);
  await page.reload();
  await page.getByTestId("catalog-tab-product").click();
  await page.getByTestId("catalog-search").fill(blackCode);
  await expect(rowOf(page, blackCode)).toBeVisible();
  console.log(
    `53: the same injected save with lanes 2 stored ${blackCode} with derived lanes 2`,
  );

  const duplicate = await submitCreate(page, stockValues);
  expect(await duplicate.json()).toMatchObject({
    error: "duplicate_stock_product",
  });
  await expectRefused(page, "54", duplicate, 409, "duplicate_stock_product");

  await page.getByTestId("catalog-search").fill("");
  const storedBeforeRefusals = new Set(
    (await listProducts(page)).map((product) => product.code),
  );

  const singleFilmTag = await submitCreate(page, {
    name: `Màng đơn có tem ${stamp}`,
    fullName: `Màng đơn có tem ${stamp}`,
    productGroup: "single_film_pouch",
    printType: "silk_screen",
    pouchStyle: "t_shirt_bag",
    sealType: "none",
    closure: "open",
    features: ["tag"],
    handleType: "none",
    cutPitchMm: "",
    webWidthMm: "",
    finishedWidthMm: "",
    lengthMm: "300",
    widthMm: "200",
    thicknessMic: "50",
    bottomGussetMm: "",
    sideGussetMm: "",
    sizeClass: "",
    colour: "",
    sellingPrice: "",
  });
  await expectRefused(page, "57", singleFilmTag, 400, "tag_not_allowed");

  const ngcsTag = await submitCreate(page, {
    ...stockValues,
    name: `NGCS có tem ${stamp}`,
    fullName: `NGCS có tem ${stamp}`,
    features: ["tag"],
    colour: "yellow",
  });
  await expectRefused(page, "58", ngcsTag, 400, "tag_not_allowed");

  const ngcsStyle = await submitCreate(page, {
    ...stockValues,
    name: `NGCS kiểu khác ${stamp}`,
    fullName: `NGCS kiểu khác ${stamp}`,
    pouchStyle: "three_side_seal",
    colour: "pink",
    bottomGussetMm: "",
    sideGussetMm: "",
  });
  await expectRefused(page, "59", ngcsStyle, 400, "tui_ngcs_style_fixed");

  const ngcsPrint = await submitCreate(page, {
    ...stockValues,
    name: `NGCS in khác ${stamp}`,
    fullName: `NGCS in khác ${stamp}`,
    printType: "rotogravure",
    colour: "purple",
  });
  await expectRefused(page, "60", ngcsPrint, 400, "tui_ngcs_print_fixed");

  const floorLanes = await createSuccess(
    page,
    {
      name: `Cuộn lẻ làn ${stamp}`,
      fullName: `Cuộn lẻ làn ${stamp}`,
      productGroup: "laminated_roll",
      printType: "rotogravure",
      pouchStyle: "",
      sealType: "",
      closure: "",
      features: [],
      handleType: "none",
      cutPitchMm: "",
      webWidthMm: "700",
      finishedWidthMm: "300",
      lengthMm: "",
      widthMm: "",
      thicknessMic: "",
      bottomGussetMm: "",
      sideGussetMm: "",
      sizeClass: "",
      colour: "",
      sellingPrice: "",
    },
    "61",
  );
  expect(floorLanes.lanes).toBe(2);
  await page.getByTestId("catalog-search").fill(floorLanes.code);
  await expect(
    rowOf(page, floorLanes.code).getByTestId("product-lanes"),
  ).toHaveText("2");

  const narrowerLanes = await submitCreate(page, {
    name: `Cuộn hẹp ${stamp}`,
    fullName: `Cuộn hẹp ${stamp}`,
    productGroup: "laminated_roll",
    printType: "rotogravure",
    pouchStyle: "",
    sealType: "",
    closure: "",
    features: [],
    handleType: "none",
    cutPitchMm: "",
    webWidthMm: "300",
    finishedWidthMm: "700",
    lengthMm: "",
    widthMm: "",
    thicknessMic: "",
    bottomGussetMm: "",
    sideGussetMm: "",
    sizeClass: "",
    colour: "",
    sellingPrice: "",
  });
  await expectRefused(page, "61-narrow", narrowerLanes, 400, "invalid_lanes");

  const zeroPrice = await submitCreate(page, {
    name: `Cuộn giá 0 ${stamp}`,
    fullName: `Cuộn giá 0 ${stamp}`,
    productGroup: "laminated_roll",
    printType: "rotogravure",
    pouchStyle: "",
    sealType: "",
    closure: "",
    features: [],
    handleType: "none",
    cutPitchMm: "",
    webWidthMm: "700",
    finishedWidthMm: "350",
    lengthMm: "",
    widthMm: "",
    thicknessMic: "",
    bottomGussetMm: "",
    sideGussetMm: "",
    sizeClass: "",
    colour: "",
    sellingPrice: "0",
  });
  await expectRefused(page, "62", zeroPrice, 400, "invalid_selling_price");
  const addedCodes = (await listProducts(page))
    .map((product) => product.code)
    .filter((code) => !storedBeforeRefusals.has(code));
  expect(addedCodes).toEqual([floorLanes.code]);

  const pouch = await createSuccess(
    page,
    {
      name: `Túi ghép ba biên ${stamp}`,
      fullName: `Túi ghép ba biên ${stamp}`,
      productGroup: "laminated_pouch",
      printType: "rotogravure",
      pouchStyle: "three_side_seal",
      sealType: "none",
      closure: "open",
      features: [],
      handleType: "none",
      cutPitchMm: "200",
      webWidthMm: "700",
      finishedWidthMm: "350",
      lengthMm: "300",
      widthMm: "200",
      thicknessMic: "50",
      bottomGussetMm: "",
      sideGussetMm: "",
      sizeClass: "",
      colour: "",
      sellingPrice: "",
    },
    "one product per group: laminated_pouch",
  );
  const pouchValue = Number(pouch.code.slice(3));
  expect(pouchValue).toBe(Number(floorLanes.code.slice(3)) + 1);
  expect(pouch.lanes).toBe(2);
  expect(pouch.accessorySteps).toEqual([]);

  const roll = await createSuccess(
    page,
    {
      name: `Cuộn ghép 350 ${stamp}`,
      fullName: `Cuộn ghép 350 ${stamp}`,
      productGroup: "laminated_roll",
      printType: "rotogravure",
      pouchStyle: "",
      sealType: "",
      closure: "",
      features: [],
      handleType: "none",
      cutPitchMm: "",
      webWidthMm: "700",
      finishedWidthMm: "350",
      lengthMm: "",
      widthMm: "",
      thicknessMic: "",
      bottomGussetMm: "",
      sideGussetMm: "",
      sizeClass: "",
      colour: "",
      sellingPrice: "",
    },
    "one product per group: laminated_roll",
  );
  expect(Number(roll.code.slice(3))).toBe(pouchValue + 1);
  expect(roll.lanes).toBe(2);
  expect(roll.accessorySteps).toEqual([]);

  const singleFilm = await createSuccess(
    page,
    {
      name: `Túi màng đơn ${stamp}`,
      fullName: `Túi màng đơn ${stamp}`,
      productGroup: "single_film_pouch",
      printType: "silk_screen",
      pouchStyle: "t_shirt_bag",
      sealType: "none",
      closure: "open",
      features: ["fold_over_header"],
      handleType: "none",
      cutPitchMm: "",
      webWidthMm: "",
      finishedWidthMm: "",
      lengthMm: "300",
      widthMm: "200",
      thicknessMic: "50",
      bottomGussetMm: "",
      sideGussetMm: "",
      sizeClass: "",
      colour: "",
      sellingPrice: "",
    },
    "one product per group: single_film_pouch",
  );
  expect(Number(singleFilm.code.slice(3))).toBe(Number(roll.code.slice(3)) + 1);
  expect(singleFilm.accessorySteps).toEqual([]);
  console.log(
    "code check: refusals spent no SP code; the lanes save spent one; the next three creates are consecutive",
  );

  const beforeBogus = await listProducts(page);
  const currentStock = beforeBogus.find(
    (product) => product.id === firstId,
  ) as ProductRow;
  const bogus = await patchInjectedProduct(page, firstId, {
    ...injectedPayload(currentStock),
    has_spout: true,
    has_tag: true,
    lanes: 2,
  });
  expect(bogus.status).toBe(200);
  expect(bogus.changed).toBe(0);
  const storedKeys = Object.keys(bogus.product ?? {});
  expect(storedKeys).not.toContain("has_spout");
  expect(storedKeys).not.toContain("has_tag");
  expect(bogus.product?.accessorySteps).toEqual(["fit_spout"]);
  await page.reload();
  await page.getByTestId("catalog-tab-product").click();
  await page.getByTestId("catalog-search").fill(firstCode);
  await expect(rowOf(page, firstCode)).toHaveAttribute(
    "data-accessory-steps",
    "fit_spout",
  );
  await shot(page, "55-success", rowOf(page, firstCode));
  console.log(
    "55: no honest form sends has_spout, has_tag, or lanes; injected all three into a signed-in PATCH, got 200 changed 0, none stored, accessory steps stay fit_spout",
  );

  const editedName = `${stockValues.name} sửa`;
  const editRow = rowOf(page, firstCode);
  await editRow.click();
  await page.getByRole("button", { name: "Sửa" }).click();
  const editForm = page.getByTestId("edit-product");
  await editForm.locator('input[name="name"]').fill(editedName);
  await editForm.getByTestId("edit-product-selling-price").fill("9400");
  await expect(editForm.getByTestId("edit-product-selling-price")).toHaveValue(
    "9.400",
  );
  await shot(page, "56-price-before-save", editForm);
  const [priceResponse] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        new URL(candidate.url()).pathname ===
          `/api/catalog/products/${firstId}` &&
        candidate.request().method() === "PATCH",
    ),
    page.getByTestId("save-product").click(),
  ]);
  expect(priceResponse.status()).toBe(400);
  const priceBody = (await priceResponse.json()) as { error?: string };
  expect(priceBody.error).toBe("price_refused");
  await expect(page.getByTestId("price-refused")).toBeVisible();
  await shot(page, "56-price-refused", page.getByTestId("price-refused"));
  console.log(
    "56: workshop manager price change refused whole with 400 price_refused",
  );

  await page.reload();
  const after = (await listProducts(page)).find(
    (product) => product.id === firstId,
  );
  expect(after?.name).toBe(stockValues.name);
  expect(after?.sellingPrice).toBeNull();

  await context.close();
  await resetFixture(request);
});
