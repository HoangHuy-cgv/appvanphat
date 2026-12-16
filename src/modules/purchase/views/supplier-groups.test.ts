import { describe, expect, it } from "vitest";

import {
  materialsForSupplier,
  orderFilmSuppliers,
  stockMaterialSuppliers,
} from "./supplier-groups.ts";
import type { MaterialOption, SupplierOption } from "./types.ts";

function supplier(
  name: string,
  kind: SupplierOption["supplierKind"] = "material",
): SupplierOption {
  return {
    id: `id-${name}`,
    code: name,
    name,
    supplierKind: kind,
    paymentMode: "postpaid",
  };
}

function material(
  name: string,
  group: string,
  unit: MaterialOption["unit"] = "kg",
): MaterialOption {
  return { id: `id-${name}`, code: name, name, fullName: name, group, unit };
}

describe("purchase supplier groups", () => {
  it("routes the film tab by printed_film kind, not by name", () => {
    const suppliers = [
      supplier("TRANG TÍN", "printed_film"),
      supplier("BÁCH SINH", "printed_film"),
      supplier("SUNGDO"),
      supplier("ANH TÙNG", "silk"),
    ];
    expect(orderFilmSuppliers(suppliers).map((entry) => entry.name)).toEqual([
      "BÁCH SINH",
      "TRANG TÍN",
    ]);
  });

  it("routes the stock tab by material kind, not by name", () => {
    const suppliers = [
      supplier("NCC lạ"),
      supplier("SUNGDO"),
      supplier("TRANG TÍN", "printed_film"),
      supplier("ANH TÙNG", "silk"),
    ];
    expect(
      stockMaterialSuppliers(suppliers).map((entry) => entry.name),
    ).toEqual(["NCC lạ", "SUNGDO"]);
  });

  it("keeps inactive names out because the board only passes active suppliers", () => {
    const suppliers = [
      supplier("TRANG TÍN", "printed_film"),
      supplier("SUNGDO"),
    ];
    expect(orderFilmSuppliers(suppliers).map((entry) => entry.name)).toEqual([
      "TRANG TÍN",
    ]);
    expect(
      stockMaterialSuppliers(suppliers).map((entry) => entry.name),
    ).toEqual(["SUNGDO"]);
  });

  it("scopes SUNGDO to chemicals and VÒI ACCESS to accessories", () => {
    const materials = [
      material("Keo CL-3192K", "chemical"),
      material("Thùng Carton 5 Lớp", "packaging", "piece"),
      material("Vòi PE 16mm", "accessory", "piece"),
    ];
    expect(
      materialsForSupplier("SUNGDO", materials).map((entry) => entry.name),
    ).toEqual(["Keo CL-3192K"]);
    expect(
      materialsForSupplier("VÒI ACCESS", materials).map((entry) => entry.name),
    ).toEqual(["Vòi PE 16mm"]);
    expect(
      materialsForSupplier("TIẾN PHÁT", materials).map((entry) => entry.name),
    ).toEqual(["Thùng Carton 5 Lớp"]);
  });

  it("falls back to every material when the catalog carries none of the group", () => {
    const materials = [material("Keo CL-3192K", "chemical")];
    expect(materialsForSupplier("DONG YUN", materials)).toEqual(materials);
    expect(materialsForSupplier("SUNGDO", [])).toEqual([]);
  });
});
