import { describe, expect, it } from "vitest";

import {
  ProductError,
  assertProductStructureImmutable,
  accessorySteps,
  productStructureChanges,
  hasBrandInName,
  isDuplicateStockProduct,
  lanesOf,
  parseProductInput,
  physicalSpecsEqual,
  productChanges,
  productSavePlan,
  type ProductInput,
  type ProductRow,
} from "./product.ts";

function refusal(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error) {
    return error instanceof ProductError ? error.code : "not_a_product_error";
  }
}

const stockProduct = {
  name: "NGCS Đỏ Lớn",
  fullName: "NGCS Đỏ Lớn",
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
} as const;

const roll = {
  name: "Cuộn ghép 350",
  fullName: "Cuộn ghép 350",
  productGroup: "laminated_roll",
  printType: "rotogravure",
  pouchStyle: null,
  sealType: null,
  closure: null,
  features: [],
  handleType: "none",
  cutPitchMm: 200,
  webWidthMm: 700,
  finishedWidthMm: 350,
} as const;

function productInput(overrides: Record<string, unknown> = {}): ProductInput {
  return parseProductInput({ ...stockProduct, ...overrides });
}

describe("parseProductInput", () => {
  it("stores a tui_ngcs product without a lanes or has_spout field", () => {
    const parsed = parseProductInput(stockProduct);
    expect(parsed.productGroup).toBe("tui_ngcs");
    expect(parsed.closure).toBe("spout");
    expect(parsed.sizeClass).toBe("large");
    expect(parsed.colour).toBe("red");
    expect("lanes" in parsed).toBe(false);
    expect("hasSpout" in parsed).toBe(false);
    expect("hasTag" in parsed).toBe(false);
  });

  it("refuses a blank or missing full name", () => {
    const { fullName: _fullName, ...withoutFullName } = stockProduct;
    for (const raw of [
      withoutFullName,
      { ...stockProduct, fullName: "" },
      { ...stockProduct, fullName: "   " },
      { ...stockProduct, fullName: null },
    ]) {
      expect(refusal(() => parseProductInput(raw))).toBe("invalid_name");
    }
  });

  it("refuses a blank or omitted short name even when fullName is present", () => {
    const { name: _name, ...withoutName } = stockProduct;
    for (const raw of [
      { ...withoutName, fullName: "Sản phẩm đầy đủ" },
      { ...stockProduct, name: "", fullName: "Sản phẩm đầy đủ" },
      { ...stockProduct, name: "   ", fullName: "Sản phẩm đầy đủ" },
    ]) {
      expect(refusal(() => parseProductInput(raw))).toBe("invalid_name");
    }
  });

  it("stores a natural external full name distinct from the short name", () => {
    const parsed = parseProductInput({
      ...stockProduct,
      name: "Minh Râu Tím 3.2kg",
      fullName: "Túi Nước Giặt Minh Râu Tím 3.2kg",
    });
    expect(parsed.name).toBe("Minh Râu Tím 3.2kg");
    expect(parsed.fullName).toBe("Túi Nước Giặt Minh Râu Tím 3.2kg");
  });

  it("refuses a full name longer than the name limit", () => {
    expect(
      refusal(() =>
        parseProductInput({ ...stockProduct, fullName: "x".repeat(201) }),
      ),
    ).toBe("invalid_name");
  });

  it("refuses a tui_ngcs product without a spout", () => {
    expect(
      refusal(() => parseProductInput({ ...stockProduct, closure: "open" })),
    ).toBe("tui_ngcs_needs_spout");
  });

  it("refuses a tag on a single_film_pouch", () => {
    const singleFilm = {
      ...stockProduct,
      productGroup: "single_film_pouch",
      pouchStyle: "t_shirt_bag",
      sealType: "none",
      closure: "open",
      features: ["tag"],
      sizeClass: null,
      colour: null,
      bottomGussetMm: null,
    };
    expect(refusal(() => parseProductInput(singleFilm))).toBe(
      "tag_not_allowed",
    );
  });

  it("refuses a style from the other pouch family", () => {
    expect(
      refusal(() =>
        parseProductInput({
          name: "Màng ghép lạc kiểu",
          fullName: "Màng ghép lạc kiểu",
          productGroup: "laminated_pouch",
          printType: "rotogravure",
          pouchStyle: "t_shirt_bag",
          sealType: "none",
          closure: "open",
          features: [],
          lengthMm: 220,
          widthMm: 150,
          thicknessMic: 80,
        }),
      ),
    ).toBe("invalid_style_group");
    expect(
      refusal(() =>
        parseProductInput({
          name: "Màng đơn lạc kiểu",
          fullName: "Màng đơn lạc kiểu",
          productGroup: "single_film_pouch",
          printType: "no_print",
          pouchStyle: "pillow_bag",
          sealType: "none",
          closure: "open",
          features: [],
          lengthMm: 300,
          widthMm: 200,
          thicknessMic: 50,
        }),
      ),
    ).toBe("invalid_style_group");
  });

  it("refuses a spout size outside a stand_up spout spec", () => {
    const spoutBase = {
      name: "Túi đứng có vòi",
      fullName: "Túi đứng có vòi",
      productGroup: "laminated_pouch",
      printType: "rotogravure",
      pouchStyle: "stand_up_pouch",
      sealType: "none",
      closure: "spout",
      features: [],
      lengthMm: 220,
      widthMm: 150,
      thicknessMic: 80,
      bottomGussetMm: 40,
    };
    expect(parseProductInput({ ...spoutBase, spoutMm: 16 }).spoutMm).toBe(16);
    expect(
      refusal(() => parseProductInput({ ...spoutBase, spoutMm: 22 })),
    ).toBe("invalid_spout_size");
    expect(
      refusal(() =>
        parseProductInput({ ...spoutBase, closure: "open", spoutMm: 10 }),
      ),
    ).toBe("invalid_spout_size");
  });

  it("refuses a tag on a tui_ngcs product", () => {
    expect(
      refusal(() => parseProductInput({ ...stockProduct, features: ["tag"] })),
    ).toBe("tag_not_allowed");
  });

  it("accepts a tag on a laminated_pouch", () => {
    const parsed = parseProductInput({
      ...stockProduct,
      productGroup: "laminated_pouch",
      sizeClass: null,
      colour: null,
      sealType: "none",
      spoutMm: 16,
      features: ["tag"],
    });
    expect(parsed.features).toEqual(["tag"]);
    expect(accessorySteps(parsed)).toContain("fit_tag");
  });

  it("refuses a tui_ngcs product with another pouch style", () => {
    expect(
      refusal(() =>
        parseProductInput({ ...stockProduct, pouchStyle: "three_side_seal" }),
      ),
    ).toBe("tui_ngcs_style_fixed");
  });

  it("refuses a tui_ngcs product with another print type", () => {
    expect(
      refusal(() =>
        parseProductInput({ ...stockProduct, printType: "rotogravure" }),
      ),
    ).toBe("tui_ngcs_print_fixed");
  });

  it("refuses a quad_seal product without a side gusset", () => {
    const quadSeal = {
      ...stockProduct,
      productGroup: "laminated_pouch",
      pouchStyle: "quad_seal",
      sealType: "none",
      closure: "zipper",
      sizeClass: null,
      colour: null,
      bottomGussetMm: null,
      sideGussetMm: null,
    };
    expect(refusal(() => parseProductInput(quadSeal))).toBe(
      "side_gusset_required",
    );
  });

  it("accepts a quad_seal product with a side gusset", () => {
    const parsed = parseProductInput({
      ...stockProduct,
      productGroup: "laminated_pouch",
      pouchStyle: "quad_seal",
      sealType: "none",
      closure: "zipper",
      sizeClass: null,
      colour: null,
      bottomGussetMm: null,
      sideGussetMm: 60,
    });
    expect(parsed.sideGussetMm).toBe(60);
  });

  it("refuses a laminated_roll carrying a pouch style", () => {
    expect(
      refusal(() => parseProductInput({ ...roll, pouchStyle: "pillow_bag" })),
    ).toBe("laminated_roll_has_no_pouch_style");
  });

  it("accepts a laminated_roll without a pouch style", () => {
    expect(parseProductInput(roll).pouchStyle).toBeNull();
  });

  it("refuses a typed lanes that disagrees with the two widths", () => {
    expect(
      refusal(() => parseProductInput({ ...stockProduct, lanes: 3 })),
    ).toBe("lanes_mismatch");
  });

  it("accepts a web of 700 and a finished width of 300 as two lanes", () => {
    const parsed = parseProductInput({
      ...stockProduct,
      webWidthMm: 700,
      finishedWidthMm: 300,
    });
    expect(lanesOf(parsed)).toBe(2);
    expect("lanes" in parsed).toBe(false);
  });

  it("keeps a client lanes of 2 off the parsed input when that is the floor", () => {
    const parsed = parseProductInput({
      ...stockProduct,
      webWidthMm: 700,
      finishedWidthMm: 300,
      lanes: 2,
    });
    expect("lanes" in parsed).toBe(false);
    expect(lanesOf(parsed)).toBe(2);
  });

  it("refuses a client lanes that is not the floor", () => {
    expect(
      refusal(() =>
        parseProductInput({
          ...stockProduct,
          webWidthMm: 700,
          finishedWidthMm: 300,
          lanes: 3,
        }),
      ),
    ).toBe("lanes_mismatch");
  });

  it("refuses a finished width larger than the web width", () => {
    expect(
      refusal(() =>
        parseProductInput({
          ...stockProduct,
          webWidthMm: 350,
          finishedWidthMm: 700,
        }),
      ),
    ).toBe("invalid_lanes");
  });

  it("refuses a selling price of zero", () => {
    expect(
      refusal(() => parseProductInput({ ...stockProduct, sellingPrice: 0 })),
    ).toBe("invalid_selling_price");
  });

  it("accepts a selling price above zero", () => {
    expect(
      parseProductInput({ ...stockProduct, sellingPrice: 1 }).sellingPrice,
    ).toBe(1);
  });

  it("ignores a typed lanes that agrees with the two widths", () => {
    const parsed = parseProductInput({ ...stockProduct, lanes: 2 });
    expect("lanes" in parsed).toBe(false);
  });

  it("ignores has_spout and has_tag sent by a client", () => {
    const parsed = parseProductInput({
      ...stockProduct,
      has_spout: true,
      has_tag: true,
      lanes: 2,
    });
    expect(Object.keys(parsed)).not.toContain("has_spout");
    expect(Object.keys(parsed)).not.toContain("has_tag");
    expect(Object.keys(parsed)).not.toContain("lanes");
  });

  it("refuses a pouch without length, width, and thickness", () => {
    expect(
      refusal(() => parseProductInput({ ...stockProduct, thicknessMic: null })),
    ).toBe("missing_dimension");
  });

  it("refuses a size class and colour on a non-stock group", () => {
    const pouch = {
      ...stockProduct,
      productGroup: "laminated_pouch",
      sealType: "none",
      spoutMm: 16,
      sizeClass: "large",
      colour: "red",
    };
    expect(refusal(() => parseProductInput(pouch))).toBe(
      "stock_fields_need_tui_ngcs",
    );
  });

  it("refuses a colour outside the nine catalogue colours", () => {
    expect(
      refusal(() => parseProductInput({ ...stockProduct, colour: "green" })),
    ).toBe("invalid_colour");
  });
});

describe("derivation", () => {
  it("floors lanes from the two widths and stores no number", () => {
    const parsed = productInput();
    expect(lanesOf(parsed)).toBe(2);
    expect(lanesOf({ webWidthMm: 700, finishedWidthMm: 300 })).toBe(2);
    expect(lanesOf({ webWidthMm: null, finishedWidthMm: null })).toBeNull();
    expect(Object.keys(parsed)).not.toContain("lanes");
  });

  it("derives accessory steps in spout, handle, tag order", () => {
    expect(
      accessorySteps({
        closure: "spout",
        handleType: "fit_handle",
        features: ["tag"],
      }),
    ).toEqual(["fit_spout", "fit_handle", "fit_tag"]);
  });

  it("derives no accessory step from a plain closure", () => {
    expect(
      accessorySteps({ closure: "open", handleType: "none", features: [] }),
    ).toEqual([]);
  });

  it("keeps has_spout and has_tag out of the product row", () => {
    const row: ProductRow = {
      ...productInput(),
      id: "p1",
      code: "SP-00001",
      lanes: 2,
      accessorySteps: ["fit_spout"],
      status: "active",
      bom: [],
      updatedAt: "2026-11-15T00:00:00.000Z",
    };
    expect("hasSpout" in row).toBe(false);
    expect("hasTag" in row).toBe(false);
    expect(row.customerId).toBeNull();
    expect(row.pendingPlateFee).toBe(0);
  });

  it("refuses customerId on bulk groups while allowing it on custom groups", () => {
    expect(refusal(() => productInput({ customerId: "c1" }))).toBe(
      "invalid_customer_product",
    );
    expect(
      refusal(() =>
        parseProductInput({
          name: "Màng đơn 200",
          fullName: "Màng đơn 200",
          productGroup: "single_film_pouch",
          printType: "no_print",
          pouchStyle: "flat_open_bag",
          sealType: "none",
          closure: "open",
          features: [],
          lengthMm: 200,
          widthMm: 100,
          thicknessMic: 40,
          customerId: "c1",
        }),
      ),
    ).toBe("invalid_customer_product");
    const custom = parseProductInput({
      ...roll,
      customerId: "c1",
      pendingPlateFee: 1_500_000,
    });
    expect(custom.customerId).toBe("c1");
    expect(custom.pendingPlateFee).toBe(1_500_000);
  });
});

describe("duplicate stocked products", () => {
  const rows = [
    {
      id: "p1",
      productGroup: "tui_ngcs" as const,
      sizeClass: "large" as const,
      colour: "red" as const,
    },
  ];

  it("refuses a second tui_ngcs product with the same group, size, and colour", () => {
    expect(isDuplicateStockProduct(rows, productInput())).toBe(true);
  });

  it("accepts the same product while editing its own row", () => {
    expect(isDuplicateStockProduct(rows, productInput(), "p1")).toBe(false);
  });

  it("accepts the same group and size with another colour", () => {
    expect(
      isDuplicateStockProduct(rows, productInput({ colour: "black" })),
    ).toBe(false);
  });

  it("does not apply the stock rule to another group", () => {
    expect(
      isDuplicateStockProduct(rows, {
        productGroup: "laminated_pouch",
        sizeClass: null,
        colour: null,
      }),
    ).toBe(false);
  });
});

describe("pouch spec matrix (catalog.md §4)", () => {
  const pouchBase = {
    name: "Túi ghép",
    fullName: "Túi ghép",
    productGroup: "laminated_pouch",
    printType: "rotogravure",
    sealType: "none",
    features: [],
    handleType: "none",
    cutPitchMm: 200,
    webWidthMm: 700,
    finishedWidthMm: 350,
    lengthMm: 220,
    widthMm: 150,
    thicknessMic: 60,
    bottomGussetMm: 40,
    sideGussetMm: null,
  };

  it("rolls still need a finished width, but a cut pitch stays optional", () => {
    expect(
      refusal(() => parseProductInput({ ...roll, finishedWidthMm: null })),
    ).toBe("missing_dimension");
    expect(
      parseProductInput({ ...roll, cutPitchMm: null }).cutPitchMm,
    ).toBeNull();
  });

  it("rolls carry no closure, seal, or handle", () => {
    expect(
      refusal(() => parseProductInput({ ...roll, closure: "zipper" })),
    ).toBe("invalid_closure");
    expect(
      refusal(() => parseProductInput({ ...roll, sealType: "back_center" })),
    ).toBe("invalid_seal_type");
    expect(
      refusal(() => parseProductInput({ ...roll, handleType: "fit_handle" })),
    ).toBe("invalid_handle_type");
    expect(parseProductInput({ ...roll, closure: "open" }).closure).toBe(
      "open",
    );
  });

  it("keeps back seals to pillow and side-gusset bags on laminated pouches (single-film keeps any seal)", () => {
    expect(
      parseProductInput({
        ...pouchBase,
        pouchStyle: "pillow_bag",
        sealType: "back_center",
      }).sealType,
    ).toBe("back_center");
    expect(
      parseProductInput({
        ...pouchBase,
        pouchStyle: "side_gusset",
        sealType: "back_offset",
        sideGussetMm: 40,
      }).sealType,
    ).toBe("back_offset");
    expect(
      parseProductInput({
        name: "Túi màng đơn",
        fullName: "Túi màng đơn",
        productGroup: "single_film_pouch",
        printType: "no_print",
        pouchStyle: "flat_open_bag",
        sealType: "back_center",
        closure: "open",
        features: [],
        handleType: "none",
        lengthMm: 400,
        widthMm: 250,
        thicknessMic: 70,
      }).sealType,
    ).toBe("back_center");
    for (const pouchStyle of [
      "stand_up_pouch",
      "three_side_seal",
      "flat_bottom_pouch",
      "quad_seal",
    ]) {
      expect(
        refusal(() =>
          parseProductInput({
            ...pouchBase,
            pouchStyle,
            sealType: "back_center",
            sideGussetMm: 40,
          }),
        ),
      ).toBe("invalid_seal_type");
    }
  });

  it("sizes a spout when given, keeps spouts on stand-up pouches, and refuses off-style spouts", () => {
    const spoutBase = {
      ...pouchBase,
      pouchStyle: "stand_up_pouch",
      closure: "spout",
    };
    expect(parseProductInput({ ...spoutBase, spoutMm: 10 }).spoutMm).toBe(10);
    expect(parseProductInput(spoutBase).closure).toBe("spout");
    expect(
      refusal(() =>
        parseProductInput({ ...spoutBase, closure: "open", spoutMm: 10 }),
      ),
    ).toBe("invalid_spout_size");
    expect(
      refusal(() =>
        parseProductInput({
          ...pouchBase,
          pouchStyle: "three_side_seal",
          closure: "spout",
        }),
      ),
    ).toBe("invalid_closure");
  });

  it("lets each style close only with its own mouths", () => {
    const gusset = { sideGussetMm: 40 };
    expect(
      parseProductInput({
        ...pouchBase,
        pouchStyle: "stand_up_pouch",
        closure: "spout",
        spoutMm: 16,
      }).closure,
    ).toBe("spout");
    expect(
      refusal(() =>
        parseProductInput({
          ...pouchBase,
          pouchStyle: "stand_up_pouch",
          closure: "adhesive_tape",
        }),
      ),
    ).toBe("invalid_closure");
    expect(
      refusal(() =>
        parseProductInput({
          ...pouchBase,
          pouchStyle: "three_side_seal",
          closure: "spout",
          spoutMm: 10,
        }),
      ),
    ).toBe("invalid_spout_size");
    expect(
      parseProductInput({
        ...pouchBase,
        pouchStyle: "three_side_seal",
        closure: "zipper_slider",
        ...gusset,
      }).closure,
    ).toBe("zipper_slider");
  });

  it("lets single-film bags close only with their own mouth", () => {
    const singleBase = {
      name: "Túi màng đơn",
      fullName: "Túi màng đơn",
      productGroup: "single_film_pouch",
      printType: "no_print",
      sealType: "none",
      features: [],
      handleType: "none",
      lengthMm: 400,
      widthMm: 250,
      thicknessMic: 70,
    };
    expect(
      parseProductInput({
        ...singleBase,
        pouchStyle: "t_shirt_bag",
        closure: "open",
      }).closure,
    ).toBe("open");
    expect(
      parseProductInput({
        ...singleBase,
        pouchStyle: "flat_open_bag",
        closure: "zipper",
      }).closure,
    ).toBe("zipper");
    expect(
      parseProductInput({
        ...singleBase,
        pouchStyle: "adhesive_tape_bag",
        closure: "adhesive_tape",
      }).closure,
    ).toBe("adhesive_tape");
    expect(
      refusal(() =>
        parseProductInput({
          ...singleBase,
          pouchStyle: "flat_open_bag",
          closure: "adhesive_tape",
        }),
      ),
    ).toBe("invalid_closure");
    expect(
      refusal(() =>
        parseProductInput({
          ...singleBase,
          pouchStyle: "t_shirt_bag",
          closure: "zipper",
        }),
      ),
    ).toBe("invalid_closure");
  });

  it("fits a handle only on a stand-up pouch", () => {
    expect(
      parseProductInput({
        ...pouchBase,
        pouchStyle: "stand_up_pouch",
        handleType: "fit_handle",
      }).handleType,
    ).toBe("fit_handle");
    for (const pouchStyle of ["three_side_seal", "pillow_bag", "side_gusset"]) {
      expect(
        refusal(() =>
          parseProductInput({
            ...pouchBase,
            pouchStyle,
            handleType: "fit_handle",
            sideGussetMm: 40,
          }),
        ),
      ).toBe("invalid_handle_type");
    }
    expect(
      refusal(() =>
        parseProductInput({
          name: "Túi quai",
          fullName: "Túi quai",
          productGroup: "single_film_pouch",
          printType: "no_print",
          pouchStyle: "t_shirt_bag",
          sealType: "none",
          closure: "open",
          features: [],
          handleType: "fit_handle",
          lengthMm: 400,
          widthMm: 250,
          thicknessMic: 70,
        }),
      ),
    ).toBe("invalid_handle_type");
  });
});

describe("product structure immutability", () => {
  const pouchBase = parseProductInput({
    ...stockProduct,
    productGroup: "laminated_pouch",
    printType: "rotogravure",
    pouchStyle: "stand_up_pouch",
    sealType: "none",
    closure: "zipper",
    sizeClass: null,
    colour: null,
    bottomGussetMm: 40,
  });

  const structuralCases: { field: string; after: ProductInput }[] = [
    {
      field: "productGroup",
      after: {
        ...pouchBase,
        productGroup: "laminated_roll",
        pouchStyle: null,
        bottomGussetMm: null,
      },
    },
    { field: "printType", after: { ...pouchBase, printType: "offset" } },
    {
      field: "pouchStyle",
      after: { ...pouchBase, pouchStyle: "three_side_seal" },
    },
    { field: "sealType", after: { ...pouchBase, sealType: "back_offset" } },
    { field: "closure", after: { ...pouchBase, closure: "open" } },
    { field: "handleType", after: { ...pouchBase, handleType: "fit_handle" } },
    { field: "features", after: { ...pouchBase, features: ["tear_notch"] } },
    { field: "customerId", after: { ...pouchBase, customerId: "cust-1" } },
  ];

  it.each(structuralCases)("refuses changing $field", ({ after }) => {
    expect(productStructureChanges(pouchBase, after).length).toBeGreaterThan(0);
    expect(
      refusal(() => assertProductStructureImmutable(pouchBase, after)),
    ).toBe("product_structure_immutable");
  });

  it("accepts identical structure and still allows non-structural edits", () => {
    const after: ProductInput = {
      ...pouchBase,
      name: "Túi mới",
      sellingPrice: 9400,
      lengthMm: 250,
      materialSpec: "PET / AL / PE",
    };
    expect(productStructureChanges(pouchBase, after)).toEqual([]);
    expect(() =>
      assertProductStructureImmutable(pouchBase, after),
    ).not.toThrow();
  });
});

describe("productChanges", () => {
  it("returns one row per changed field", () => {
    const before = productInput();
    const after: ProductInput = {
      ...before,
      name: "NGCS Đen Lớn",
      sellingPrice: 9400,
    };
    expect(productChanges(before, after)).toEqual([
      { field: "name", before: "NGCS Đỏ Lớn", after: "NGCS Đen Lớn" },
      { field: "selling_price", before: null, after: "9400" },
    ]);
  });

  it("writes nothing when no field changes", () => {
    expect(productChanges(productInput(), productInput())).toEqual([]);
  });

  it("tracks the external full name as its own history row", () => {
    const before = productInput();
    const after: ProductInput = {
      ...before,
      fullName: "Túi Nước Giặt Minh Râu Tím 3.2kg",
    };
    expect(productChanges(before, after)).toEqual([
      {
        field: "full_name",
        before: "NGCS Đỏ Lớn",
        after: "Túi Nước Giặt Minh Râu Tím 3.2kg",
      },
    ]);
  });
});

describe("productSavePlan", () => {
  it("refuses the whole save when the actor cannot change the spec", () => {
    const before = productInput();
    const after: ProductInput = { ...before, name: "Tên mới" };
    expect(
      productSavePlan(before, after, { spec: false, price: true }),
    ).toEqual({
      changes: [],
      specRefused: true,
      priceRefused: false,
    });
  });

  it("refuses the whole save when a workshop manager tries to change the price", () => {
    const before = productInput();
    const after: ProductInput = {
      ...before,
      name: "Tên mới",
      sellingPrice: 9400,
    };
    expect(
      productSavePlan(before, after, { spec: true, price: false }),
    ).toEqual({
      changes: [],
      specRefused: false,
      priceRefused: true,
    });
  });

  it("lets the accountant save a price alone", () => {
    const before = productInput();
    const after: ProductInput = { ...before, sellingPrice: 9400 };
    expect(
      productSavePlan(before, after, { spec: false, price: true }),
    ).toEqual({
      changes: [{ field: "selling_price", before: null, after: "9400" }],
      specRefused: false,
      priceRefused: false,
    });
  });

  it("saves a spec-only change when the actor cannot touch the price", () => {
    const before = productInput();
    const after: ProductInput = { ...before, name: "Tên mới" };
    expect(
      productSavePlan(before, after, { spec: true, price: false }),
    ).toEqual({
      changes: [{ field: "name", before: before.name, after: "Tên mới" }],
      specRefused: false,
      priceRefused: false,
    });
  });

  it("saves spec and price when the actor holds both actions", () => {
    const before = productInput();
    const after: ProductInput = {
      ...before,
      name: "Tên mới",
      sellingPrice: 9400,
    };
    expect(
      productSavePlan(before, after, { spec: true, price: true }).changes,
    ).toHaveLength(2);
  });

  it("tracks materialSpec changes and validates custom brand naming & spec equality", () => {
    const base = parseProductInput({
      ...stockProduct,
      name: "Túi cà phê - Vạn Phát",
      sealType: "none",
      spoutMm: 16,
      productGroup: "laminated_pouch",
      sizeClass: null,
      colour: null,
      materialSpec: "PET / MPET / PE Sữa",
    });
    const variant = parseProductInput({
      ...stockProduct,
      name: "Túi trà xanh - Vạn Phát",
      sealType: "none",
      spoutMm: 16,
      productGroup: "laminated_pouch",
      sizeClass: null,
      colour: null,
      materialSpec: "PET / MPET / PE Sữa",
    });
    const differentSize = parseProductInput({
      ...variant,
      lengthMm: 300,
    });
    const {
      name: _n1,
      sellingPrice: _s1,
      customerId: _c1,
      pendingPlateFee: _p1,
      ...s1
    } = base;
    const {
      name: _n2,
      sellingPrice: _s2,
      customerId: _c2,
      pendingPlateFee: _p2,
      ...s2
    } = variant;
    const {
      name: _n3,
      sellingPrice: _s3,
      customerId: _c3,
      pendingPlateFee: _p3,
      ...s3
    } = differentSize;

    expect(hasBrandInName(base.name, "vạn phát")).toBe(true);
    expect(hasBrandInName(base.name, "Khác")).toBe(false);
    expect(physicalSpecsEqual(s1, s2)).toBe(true);
    expect(physicalSpecsEqual(s1, s3)).toBe(false);
    expect(
      productChanges(base, { ...base, materialSpec: "OPP / AL / PE Trong" }),
    ).toEqual([
      {
        field: "material_spec",
        before: "PET / MPET / PE Sữa",
        after: "OPP / AL / PE Trong",
      },
    ]);
  });
});
