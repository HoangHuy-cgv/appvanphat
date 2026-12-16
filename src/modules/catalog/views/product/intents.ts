import type { CatalogIntentTable } from "../catalog-intent.ts";

function numberField(form: FormData, name: string): string {
  return String(form.get(name) ?? "");
}

function createProductPayload(form: FormData): string {
  return JSON.stringify({
    name: String(form.get("name") ?? ""),
    fullName: String(form.get("fullName") ?? ""),
    productGroup: String(form.get("productGroup") ?? ""),
    printType: String(form.get("printType") ?? ""),
    pouchStyle: String(form.get("pouchStyle") ?? ""),
    sealType: String(form.get("sealType") ?? ""),
    closure: String(form.get("closure") ?? ""),
    features: form.getAll("features").map(String),
    handleType: String(form.get("handleType") ?? "none"),
    cutPitchMm: numberField(form, "cutPitchMm"),
    webWidthMm: numberField(form, "webWidthMm"),
    finishedWidthMm: numberField(form, "finishedWidthMm"),
    lengthMm: numberField(form, "lengthMm"),
    widthMm: numberField(form, "widthMm"),
    thicknessMic: numberField(form, "thicknessMic"),
    bottomGussetMm: numberField(form, "bottomGussetMm"),
    sideGussetMm: numberField(form, "sideGussetMm"),
    sizeClass: String(form.get("sizeClass") ?? ""),
    colour: String(form.get("colour") ?? ""),
    sellingPrice: numberField(form, "sellingPrice"),
    customerId: String(form.get("customerId") ?? ""),
  });
}

function updateProductPayload(form: FormData): string {
  const updatedAt = form.get("updatedAt");
  return JSON.stringify({
    name: String(form.get("name") ?? ""),
    fullName: String(form.get("fullName") ?? ""),
    cutPitchMm: numberField(form, "cutPitchMm"),
    webWidthMm: numberField(form, "webWidthMm"),
    finishedWidthMm: numberField(form, "finishedWidthMm"),
    lengthMm: numberField(form, "lengthMm"),
    widthMm: numberField(form, "widthMm"),
    thicknessMic: numberField(form, "thicknessMic"),
    bottomGussetMm: numberField(form, "bottomGussetMm"),
    sideGussetMm: numberField(form, "sideGussetMm"),
    sizeClass: String(form.get("sizeClass") ?? ""),
    colour: String(form.get("colour") ?? ""),
    sellingPrice: numberField(form, "sellingPrice"),
    ...(typeof updatedAt === "string" && updatedAt !== "" ? { updatedAt } : {}),
  });
}

function bomPayload(form: FormData): string {
  let lines: unknown;
  try {
    lines = JSON.parse(String(form.get("bom") ?? "[]"));
  } catch (error) {
    throw new Error(
      `bom field is not JSON: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  return JSON.stringify({ lines });
}

export const productIntents: CatalogIntentTable = {
  create_product: {
    method: "POST",
    path: () => "/api/catalog/products",
    historyBase: "/api/catalog/products",
    body: createProductPayload,
  },
  update_product: {
    method: "PATCH",
    path: (id) => `/api/catalog/products/${id}`,
    historyBase: "/api/catalog/products",
    body: updateProductPayload,
  },
  save_bom: {
    method: "POST",
    path: (id) => `/api/catalog/products/${id}/bom`,
    body: bomPayload,
  },
};
