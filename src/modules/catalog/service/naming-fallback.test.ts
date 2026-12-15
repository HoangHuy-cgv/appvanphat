import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as {
    actor: Actor;
    role: Role;
    employeeId: string;
  } | null,
}));

vi.mock("./session.ts", async () => {
  const actual =
    await vi.importActual<typeof import("./session.ts")>("./session.ts");
  return { ...actual, sessionFor: async () => holders.session };
});

import {
  listCustomers,
  listMaterials,
  listPartners,
  readProducts,
} from "./catalog-read.ts";
import { createMaterialMaster } from "./material.ts";
import { createPartnerMaster } from "./partners.ts";
import { createProductMaster } from "./products.ts";

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

function post(url: string, body: unknown): Request {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function readError(response: Response): Promise<string> {
  const payload = (await response.json()) as { error?: string };
  return payload.error ?? "";
}

const PRODUCT_PAYLOAD = {
  productGroup: "tui_ngcs",
  printType: "silk_screen",
  pouchStyle: "stand_up_pouch",
  sealType: "back_center",
  closure: "spout",
  features: [],
  handleType: "none",
  cutPitchMm: 200,
  webWidthMm: 700,
  finishedWidthMm: 350,
  lengthMm: 240,
  widthMm: 160,
  thicknessMic: 60,
  bottomGussetMm: 40,
  sizeClass: "large",
  colour: "red",
};

describe("catalog naming rule: both names mandatory, read fallback defensive", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    holders.session = null;
    ({ db, env } = freshDatabase("v3-catalog-naming-"));
    db.exec("pragma foreign_keys = on");
  });

  it("creates partner, product, and material only when both name and fullName are provided", async () => {
    signIn("director");

    const partnerRes = await createPartnerMaster(
      env,
      post("http://local/api/catalog/partners", {
        name: "An",
        fullName: "Công ty TNHH Bao Bì ABC",
        roles: ["customer"],
      }),
    );
    expect(partnerRes.status).toBe(201);
    const partnerBody = (await partnerRes.json()) as {
      partner: { name: string; fullName: string | null };
    };
    expect(partnerBody.partner.name).toBe("An");
    expect(partnerBody.partner.fullName).toBe("CÔNG TY TNHH BAO BÌ ABC");

    const productRes = await createProductMaster(
      env,
      post("http://local/api/catalog/products", {
        ...PRODUCT_PAYLOAD,
        name: "Minh Râu Tím 3.2kg",
        fullName: "Túi Nước Giặt Minh Râu Tím 3.2kg",
      }),
    );
    expect(productRes.status).toBe(201);
    const productBody = (await productRes.json()) as {
      product: { name: string; fullName: string | null };
    };
    expect(productBody.product.name).toBe("Minh Râu Tím 3.2kg");
    expect(productBody.product.fullName).toBe(
      "Túi Nước Giặt Minh Râu Tím 3.2kg",
    );

    const materialRes = await createMaterialMaster(
      env,
      post("http://local/api/catalog/materials", {
        name: "Màng PET 12",
        fullName: "Màng PET Đầy Đủ 12mic",
        group: "film",
      }),
    );
    expect(materialRes.status).toBe(201);
    const materialBody = (await materialRes.json()) as {
      material: { name: string; fullName: string | null };
    };
    expect(materialBody.material.name).toBe("Màng PET 12");
    expect(materialBody.material.fullName).toBe("Màng PET Đầy Đủ 12mic");
  });

  it("rejects blank name and blank fullName on partner, product, and material create", async () => {
    signIn("director");

    for (const [body, error] of [
      [
        { name: "  ", fullName: "Công ty ABC", roles: ["customer"] },
        "invalid_name",
      ],
      [{ name: "An", fullName: "", roles: ["customer"] }, "invalid_full_name"],
      [
        { name: "An", fullName: "   ", roles: ["customer"] },
        "invalid_full_name",
      ],
      [{ name: "An", roles: ["customer"] }, "invalid_full_name"],
    ] as const) {
      const refused = await createPartnerMaster(
        env,
        post("http://local/api/catalog/partners", body),
      );
      expect(refused.status).toBe(400);
      expect(await readError(refused)).toBe(error);
    }

    for (const [extra, error] of [
      [{ name: "  ", fullName: "Sản phẩm đầy đủ" }, "invalid_name"],
      [{ name: "Sản phẩm", fullName: "" }, "invalid_name"],
      [{ name: "Sản phẩm", fullName: "   " }, "invalid_name"],
      [{ name: "Sản phẩm" }, "invalid_name"],
    ] as const) {
      const refused = await createProductMaster(
        env,
        post("http://local/api/catalog/products", {
          ...PRODUCT_PAYLOAD,
          ...extra,
        }),
      );
      expect(refused.status).toBe(400);
      expect(await readError(refused)).toBe(error);
    }

    for (const [extra, error] of [
      [{ name: "  ", fullName: "Vật tư đầy đủ" }, "invalid_name"],
      [{ name: "Vật tư", fullName: "" }, "invalid_name"],
      [{ name: "Vật tư", fullName: "   " }, "invalid_name"],
      [{ name: "Vật tư" }, "invalid_name"],
    ] as const) {
      const refused = await createMaterialMaster(
        env,
        post("http://local/api/catalog/materials", {
          ...extra,
          group: "film",
        }),
      );
      expect(refused.status).toBe(400);
      expect(await readError(refused)).toBe(error);
    }
  });

  it("keeps defensive shortName fallback and blank full_name normalization on read", async () => {
    const now = Math.floor(Date.now() / 1000);
    db.prepare(
      "insert into partner (id, code, name, name_key, full_name, is_customer, payment_mode, is_supplier, status, created_at, updated_at) values (?, 'DT-00001', '', 'dt-00001', ?, 1, 'prepaid', 0, 'active', ?, ?)",
    ).run("partner-legacy", "Công ty TNHH Đối Tác", now, now);
    db.prepare(
      "insert into partner (id, code, name, name_key, full_name, is_customer, payment_mode, is_supplier, status, created_at, updated_at) values (?, 'DT-00002', 'Khách Bình Thường', 'khach binh thuong', '   ', 1, 'prepaid', 0, 'active', ?, ?)",
    ).run("partner-blank-full", now, now);
    db.prepare(
      "insert into product (id, code, name, name_key, full_name, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, size_class, colour, selling_price, pending_plate_fee, status, created_at, updated_at) values (?, 'SP-00001', '', 'sp-00001', ?, 'single_film_pouch', 'silk_screen', 'flat_open_bag', 'none', 'open', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, null, null, null, 0, 'active', ?, ?)",
    ).run("product-legacy", "Túi Sản Phẩm Đầy Đủ", now, now);
    db.prepare(
      "insert into material (id, code, name, name_key, full_name, material_group, material_unit, status, created_at, updated_at) values (?, 'NVL-00001', '', 'nvl-00001', ?, 'film', 'kg', 'active', ?, ?)",
    ).run("material-legacy", "Màng Vật Tư Đầy Đủ", now, now);
    db.prepare(
      "insert into material (id, code, name, name_key, full_name, material_group, material_unit, status, created_at, updated_at) values (?, 'NVL-00002', 'Màng Ngắn', 'mang ngan', '   ', 'film', 'kg', 'active', ?, ?)",
    ).run("material-blank-full", now, now);

    const partners = await listPartners(env);
    const legacyPartner = partners.find((row) => row.id === "partner-legacy");
    expect(legacyPartner?.name).toBe("Công ty TNHH Đối Tác");
    expect(legacyPartner?.fullName).toBe("Công ty TNHH Đối Tác");
    const blankFullPartner = partners.find(
      (row) => row.id === "partner-blank-full",
    );
    expect(blankFullPartner?.name).toBe("Khách Bình Thường");
    expect(blankFullPartner?.fullName).toBeNull();
    expect(
      (await listCustomers(env)).some((row) => row.id === "partner-legacy"),
    ).toBe(true);

    const products = await readProducts(env, ["product-legacy"]);
    const product = products.get("product-legacy");
    expect(product?.name).toBe("Túi Sản Phẩm Đầy Đủ");
    expect(product?.fullName).toBe("Túi Sản Phẩm Đầy Đủ");

    const materials = await listMaterials(env);
    const legacyMaterial = materials.find(
      (row) => row.id === "material-legacy",
    );
    expect(legacyMaterial?.name).toBe("Màng Vật Tư Đầy Đủ");
    expect(legacyMaterial?.fullName).toBe("Màng Vật Tư Đầy Đủ");
    const blankFullMaterial = materials.find(
      (row) => row.id === "material-blank-full",
    );
    expect(blankFullMaterial?.name).toBe("Màng Ngắn");
    expect(blankFullMaterial?.fullName).toBeNull();
  });
});
