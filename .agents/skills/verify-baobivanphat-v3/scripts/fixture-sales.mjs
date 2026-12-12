// Reseed the dev database and build the sales-journey fixture with fixed
// names: one material, one postpaid partner, one priced product plus its BOM.
// Idempotent: the seed wipes orders and products, so the product is always
// recreated; the material and partner rows survive the seed and are reused
// by exact name instead of duplicated.
// The seed key comes from DEV_SEED_KEY in the environment only. The dev
// session cookie lives in memory; nothing (no jar, no storageState, no key)
// is written to disk, and responses are never dumped raw.
// Usage:
//   DEV_SEED_KEY="$(grep DEV_SEED_KEY .dev.vars | cut -d= -f2)" node .agents/skills/verify-baobivanphat-v3/scripts/fixture-sales.mjs
// Prints {"materialId","partnerId","productId"} on success; exit 0 on
// success, exit 1 with a reason on stderr on failure.

const baseUrl = (
  process.env.CONTROL_BASE_URL ??
  process.env.VERIFY_BASE_URL ??
  "http://localhost:5173"
).replace(/\/+$/, "");

const CUSTOMER_NAME = "Khách Locators 20261201";
const PRODUCT_NAME = "Túi NGCS locators 20261201";
const MATERIAL_NAME = "Màng gốc locators 20261201";
const BRAND = "Locators";
const PRICE = "9400";
const DIRECTOR_PHONE = "0901000003";
const SALES_PHONE = "0901000004";

function fail(reason) {
  console.error(`fixture-sales: ${reason}`);
  process.exit(1);
}

const seedKey = process.env.DEV_SEED_KEY;
if (!seedKey) {
  fail("DEV_SEED_KEY is not set in the environment");
}

let cookie = "";

async function api(method, path, body, seed = false) {
  const headers = { "content-type": "application/json" };
  if (cookie !== "") headers.cookie = cookie;
  if (seed) headers["x-seed-key"] = seedKey;
  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    fail(`dev server not reachable at ${baseUrl} — run pnpm dev first`);
  }
  for (const setCookie of response.headers.getSetCookie()) {
    const pair = setCookie.split(";", 1)[0];
    const name = pair.split("=", 1)[0];
    const rest = cookie
      .split("; ")
      .filter((entry) => entry !== "" && !entry.startsWith(`${name}=`));
    cookie = [...rest, pair].join("; ");
  }
  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  return { status: response.status, data };
}

function need(data, key, what) {
  const value = data?.[key];
  if (value === undefined || value === null)
    fail(`${what} missing from response`);
  return value;
}

const seed = await api("POST", "/api/dev/seed", undefined, true);
if (seed.status === 409)
  fail("seed refused: real data present (import marker set)");
if (seed.status !== 200) fail(`seed failed with status ${seed.status}`);

const session = await api(
  "POST",
  "/api/dev/session",
  {
    phone: DIRECTOR_PHONE,
  },
  true,
);
if (session.status !== 200)
  fail(`dev session failed with status ${session.status}`);

const employees = await api("GET", "/api/access/employees");
if (employees.status !== 200)
  fail(`employees list failed with status ${employees.status}`);
const seller = (employees.data.employees ?? []).find(
  (entry) => entry.phone === SALES_PHONE,
);
if (!seller) fail("sales employee 0901000004 not found after seed");

const materials = await api("GET", "/api/catalog/materials?limit=200");
if (materials.status !== 200)
  fail(`materials list failed with status ${materials.status}`);
let material = (materials.data.materials ?? []).find(
  (entry) => entry.name === MATERIAL_NAME,
);
if (!material) {
  const created = await api("POST", "/api/catalog/materials", {
    name: MATERIAL_NAME,
  });
  if (created.status !== 201)
    fail(`material create failed with status ${created.status}`);
  material = need(created.data, "material", "material");
}

const partners = await api("GET", "/api/catalog/partners?limit=200");
if (partners.status !== 200)
  fail(`partners list failed with status ${partners.status}`);
let partner = (partners.data.partners ?? []).find(
  (entry) => entry.name === CUSTOMER_NAME,
);
if (!partner) {
  const created = await api("POST", "/api/catalog/partners", {
    name: CUSTOMER_NAME,
    brands: [BRAND],
    roles: ["customer"],
    customerPaymentMode: "postpaid",
    salespersonId: seller.id,
  });
  if (created.status !== 201)
    fail(`partner create failed with status ${created.status}`);
  partner = need(created.data, "partner", "partner");
}

const product = await api("POST", "/api/catalog/products", {
  name: PRODUCT_NAME,
  productGroup: "tui_ngcs",
  printType: "silk_screen",
  pouchStyle: "stand_up_pouch",
  sealType: "back_center",
  closure: "spout",
  features: [],
  handleType: "none",
  lengthMm: "240",
  widthMm: "160",
  thicknessMic: "60",
  bottomGussetMm: "40",
  sizeClass: "large",
  colour: "red",
  sellingPrice: PRICE,
});
if (product.status !== 201)
  fail(`product create failed with status ${product.status}`);
const productId = need(product.data, "product", "product").id;

const bom = await api("POST", `/api/catalog/products/${productId}/bom`, {
  lines: [{ materialId: material.id, quantity: "1" }],
});
if (bom.status !== 200) fail(`BOM save failed with status ${bom.status}`);

console.log(
  JSON.stringify({ materialId: material.id, partnerId: partner.id, productId }),
);
