import { describe, expect, it } from "vitest";

import {
  allowedClosuresForStyle,
  buildQuotePayload,
  defaultsForStyleClosure,
  defaultUiClosureForStyle,
  emptyQuoteDraft,
  exceptionChipsFor,
  QUOTE_POUCH_OPTIONS_BY_GROUP,
  uiClosureOf,
} from "./quotation-frame.ts";

describe("option A pouch matrix", () => {
  it("lists six laminated styles and four single-film styles", () => {
    expect(QUOTE_POUCH_OPTIONS_BY_GROUP.laminated_pouch).toEqual([
      "stand_up_pouch",
      "three_side_seal",
      "pillow_bag",
      "side_gusset",
      "flat_bottom_pouch",
      "quad_seal",
    ]);
    expect(QUOTE_POUCH_OPTIONS_BY_GROUP.single_film_pouch).toEqual([
      "t_shirt_bag",
      "die_cut_handle",
      "adhesive_tape_bag",
      "flat_open_bag",
    ]);
  });

  it("merges zipper and zipper_slider into one zipper closure on every laminated style", () => {
    expect(allowedClosuresForStyle("stand_up_pouch")).toEqual([
      "open",
      "zipper",
      "spout_10",
      "spout_16",
    ]);
    for (const style of [
      "three_side_seal",
      "pillow_bag",
      "side_gusset",
      "flat_bottom_pouch",
      "quad_seal",
    ]) {
      expect(allowedClosuresForStyle(style)).toEqual(["open", "zipper"]);
    }
    expect(defaultUiClosureForStyle("stand_up_pouch")).toBe("open");
  });

  it("derives spout size, seal, and handle from stand_up spout closures", () => {
    expect(
      defaultsForStyleClosure("laminated_pouch", "stand_up_pouch", "spout_16"),
    ).toEqual({
      sealType: "none",
      closure: "spout",
      spoutMm: "16",
      handleType: "fit_handle",
      features: [],
    });
    expect(
      defaultsForStyleClosure("laminated_pouch", "stand_up_pouch", "spout_10"),
    ).toEqual({
      sealType: "none",
      closure: "spout",
      spoutMm: "10",
      handleType: "none",
      features: [],
    });
    expect(
      defaultsForStyleClosure("laminated_pouch", "stand_up_pouch", "zipper")
        .handleType,
    ).toBe("none");
  });

  it("pins back seals on side_gusset and pillow_bag and clears the rest", () => {
    expect(
      defaultsForStyleClosure("laminated_pouch", "side_gusset", "open")
        .sealType,
    ).toBe("back_center");
    expect(
      defaultsForStyleClosure("laminated_pouch", "pillow_bag", "zipper")
        .sealType,
    ).toBe("back_center");
    expect(
      defaultsForStyleClosure("laminated_pouch", "three_side_seal", "open"),
    ).toEqual({
      sealType: "none",
      closure: "open",
      spoutMm: "",
      handleType: "none",
      features: [],
    });
  });

  it("fixes single-film closures per style with no seal, handle, or features", () => {
    expect(
      defaultsForStyleClosure(
        "single_film_pouch",
        "adhesive_tape_bag",
        "adhesive_tape",
      ),
    ).toEqual({
      sealType: "none",
      closure: "adhesive_tape",
      spoutMm: "",
      handleType: "none",
      features: [],
    });
    expect(
      defaultsForStyleClosure("single_film_pouch", "flat_open_bag", "open")
        .closure,
    ).toBe("open");
  });

  it("reads the spout ui key back from a stored spec", () => {
    expect(uiClosureOf({ closure: "spout", spoutMm: "16" })).toBe("spout_16");
    expect(uiClosureOf({ closure: "spout", spoutMm: "10" })).toBe("spout_10");
    expect(uiClosureOf({ closure: "spout", spoutMm: "" })).toBe("spout_10");
    expect(uiClosureOf({ closure: "zipper", spoutMm: "" })).toBe("zipper");
  });

  it("offers the locked exception chips per style", () => {
    const spout16 = exceptionChipsFor(
      "laminated_pouch",
      "stand_up_pouch",
      "spout_16",
    ).map((entry) => entry.key);
    expect(spout16).toEqual(["no_handle", "side_handle"]);
    expect(
      exceptionChipsFor("laminated_pouch", "stand_up_pouch", "spout_10").map(
        (entry) => entry.key,
      ),
    ).toEqual(["add_fit_handle"]);
    expect(
      exceptionChipsFor("single_film_pouch", "flat_open_bag", "open").map(
        (entry) => entry.key,
      ),
    ).toEqual(["zipper_mouth", "tube_side_gusset"]);
    const zipperMouth = exceptionChipsFor(
      "single_film_pouch",
      "flat_open_bag",
      "open",
    )[0]!;
    expect(zipperMouth.on).toMatchObject({ closure: "zipper" });
    expect(zipperMouth.off).toMatchObject({ closure: "open" });
    const tag = exceptionChipsFor(
      "laminated_pouch",
      "three_side_seal",
      "open",
    ).find((entry) => entry.key === "add_tag")!;
    expect(tag.on).toMatchObject({ toggleFeature: "tag" });
  });

  it("keeps the typed product name as-is on the payload", () => {
    const draft = {
      ...emptyQuoteDraft(),
      customerId: "c1",
      brand: "Hương Việt",
      primaryName: "Túi Bún Bò Hương Việt",
      primaryQty: "1000",
    };
    const payload = JSON.parse(buildQuotePayload(draft)) as {
      lines: { productName: string }[];
    };
    expect(payload.lines).toHaveLength(1);
    expect(payload.lines[0]?.productName).toBe("Túi Bún Bò Hương Việt");
  });
});
