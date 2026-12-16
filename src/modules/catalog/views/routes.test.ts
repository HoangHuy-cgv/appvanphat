import { afterEach, describe, expect, it, vi } from "vitest";

import { catalogAction, catalogLoader } from "./CatalogPage.tsx";
import { clearCatalogScreenCache } from "./catalog-screen-cache.ts";

const me = {
  employee: { name: "Bảo", role: "director", roleLabel: "Giám đốc" },
  screens: ["catalog"],
  actions: ["unlock_locked_account"],
};

function stubFetch(handler: (request: Request) => Response) {
  const calls: Request[] = [];
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(
        new URL(String(input), "http://localhost:5173").href,
        init,
      );
      calls.push(request);
      return handler(request);
    },
  );
  return calls;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function pathOf(call: Request | undefined): string {
  return call === undefined ? "" : new URL(call.url).pathname;
}

function unlockForm(phone: string): FormData {
  const form = new FormData();
  form.set("intent", "unlock");
  form.set("phone", phone);
  return form;
}

afterEach(() => {
  clearCatalogScreenCache();
});

describe("catalog route data functions", () => {
  it("refuses the screen for a role without the catalog screen and reads no list", async () => {
    const calls = stubFetch((request) =>
      new URL(request.url).pathname === "/api/access/me"
        ? json({ ...me, screens: ["inventory"] })
        : json({ error: "no_permission" }, 403),
    );
    await expect(catalogLoader()).resolves.toEqual({ screen: "refused" });
    expect(calls.map((call) => pathOf(call))).toEqual([
      "/api/access/me",
      "/api/catalog/screen",
    ]);
    vi.unstubAllGlobals();
  });

  it("loads the partner and material lists for a role that holds the catalog screen", async () => {
    const partner = {
      id: "p1",
      code: "DT-00001",
      name: "Đối tác thử",
      fullName: null,
      taxCode: null,
      contactName: null,
      contactPhone: null,
      shippingAddress: null,
      brands: [],
      status: "active",
      paymentMode: "prepaid",
      customer: { salespersonId: null },
      supplier: null,
    };
    const calls = stubFetch((request) => {
      const path = new URL(request.url).pathname;
      if (path === "/api/access/me") return json(me);
      if (path === "/api/catalog/screen") {
        return json({
          partners: [partner],
          salespeople: [],
          materials: [],
          products: [],
          printTools: [],
          employees: [],
        });
      }
      return json({ error: "unexpected" }, 500);
    });
    await expect(catalogLoader()).resolves.toEqual({
      screen: "ok",
      partners: [partner],
      salespeople: [],
      materials: [],
      products: [],
      printTools: [],
      employees: [],
    });
    expect(calls.map((call) => pathOf(call))).toEqual([
      "/api/access/me",
      "/api/catalog/screen",
    ]);
    vi.unstubAllGlobals();
  });

  it("loads only own partners for sales without requesting materials, products, print tools, or employees", async () => {
    const calls = stubFetch((request) => {
      const path = new URL(request.url).pathname;
      if (path === "/api/access/me") {
        return json({
          employee: { name: "Sale", role: "sales", roleLabel: "Kinh doanh" },
          screens: ["catalog", "quotations", "sales"],
          actions: [],
        });
      }
      if (path === "/api/catalog/screen") {
        return json({
          partners: [],
          salespeople: [],
          materials: [],
          products: [],
          printTools: [],
          employees: [],
        });
      }
      return json({ error: "no_permission" }, 403);
    });
    const loaded = await catalogLoader();
    expect(loaded.screen).toBe("ok");
    expect(calls.map((c) => pathOf(c))).toEqual([
      "/api/access/me",
      "/api/catalog/screen",
    ]);
    vi.unstubAllGlobals();
  });

  it("sends both roles and one shared payment mode for a partner create", async () => {
    const calls = stubFetch((request) =>
      new URL(request.url).pathname === "/api/catalog/partners"
        ? json(
            { partner: { id: "p1", code: "DT-00001", status: "active" } },
            201,
          )
        : json({ history: [] }),
    );
    const form = new FormData();
    form.set("intent", "create_partner");
    form.set("name", "An Phát");
    form.append("roles", "customer");
    form.append("roles", "supplier");
    form.set("paymentMode", "prepaid");
    form.set("salespersonId", "");
    form.set("supplierKind", "silk");
    const result = await catalogAction({
      request: new Request("http://localhost:5173/catalog", {
        method: "POST",
        body: form,
      }),
      params: {},
      context: {},
    } as never);
    expect(pathOf(calls[0])).toBe("/api/catalog/partners");
    expect(calls[0]?.method).toBe("POST");
    expect(await calls[0]?.clone().json()).toEqual({
      name: "An Phát",
      taxCode: "",
      roles: ["customer", "supplier"],
      paymentMode: "prepaid",
      salespersonId: "",
      supplierKind: "silk",
    });
    expect(result).toEqual({
      status: 201,
      code: "DT-00001",
      partnerStatus: "active",
      history: [],
    });
    vi.unstubAllGlobals();
  });

  it("sends a tax code and no field of an unticked role for a partner create", async () => {
    const calls = stubFetch((request) =>
      new URL(request.url).pathname === "/api/catalog/partners"
        ? json(
            { partner: { id: "p1", code: "DT-00001", status: "active" } },
            201,
          )
        : json({ history: [] }),
    );
    const form = new FormData();
    form.set("intent", "create_partner");
    form.set("name", "An Phát");
    form.set("fullName", "An Phát");
    form.set("taxCode", "0312345678");
    form.append("roles", "customer");
    form.set("paymentMode", "prepaid");
    form.set("salespersonId", "");
    form.set("supplierKind", "silk");
    form.set("supplierPaymentMode", "postpaid");
    await catalogAction({
      request: new Request("http://localhost:5173/catalog", {
        method: "POST",
        body: form,
      }),
      params: {},
      context: {},
    } as never);
    expect(await calls[0]?.clone().json()).toEqual({
      name: "An Phát",
      fullName: "An Phát",
      taxCode: "0312345678",
      roles: ["customer"],
      paymentMode: "prepaid",
      salespersonId: "",
    });
    vi.unstubAllGlobals();
  });

  it("sends a product spec and its price to the product route", async () => {
    const calls = stubFetch((request) => {
      const path = new URL(request.url).pathname;
      if (path === "/api/catalog/products") {
        return json(
          {
            product: { id: "p1", code: "SP-00001" },
            changed: 0,
            priceRefused: true,
          },
          201,
        );
      }
      return json({ history: [] });
    });
    const form = new FormData();
    form.set("intent", "create_product");
    form.set("name", "Túi NGCS đỏ lớn");
    form.set("fullName", "NGCS Đỏ Lớn 3.5kg");
    form.set("productGroup", "tui_ngcs");
    form.set("printType", "silk_screen");
    form.set("pouchStyle", "stand_up_pouch");
    form.set("sealType", "back_center");
    form.set("closure", "spout");
    form.append("features", "tear_notch");
    form.set("handleType", "none");
    form.set("cutPitchMm", "200");
    form.set("webWidthMm", "700");
    form.set("finishedWidthMm", "350");
    form.set("lengthMm", "240");
    form.set("widthMm", "160");
    form.set("thicknessMic", "60");
    form.set("bottomGussetMm", "40");
    form.set("sideGussetMm", "");
    form.set("sizeClass", "large");
    form.set("colour", "red");
    form.set("sellingPrice", "9400");
    const result = await catalogAction({
      request: new Request("http://localhost:5173/catalog", {
        method: "POST",
        body: form,
      }),
      params: {},
      context: {},
    } as never);
    expect(pathOf(calls[0])).toBe("/api/catalog/products");
    expect(calls[0]?.method).toBe("POST");
    expect(await calls[0]?.clone().json()).toEqual({
      name: "Túi NGCS đỏ lớn",
      fullName: "NGCS Đỏ Lớn 3.5kg",
      productGroup: "tui_ngcs",
      printType: "silk_screen",
      pouchStyle: "stand_up_pouch",
      sealType: "back_center",
      closure: "spout",
      features: ["tear_notch"],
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
      customerId: "",
      sellingPrice: "9400",
    });
    expect(result).toEqual({
      status: 201,
      code: "SP-00001",
      priceRefused: true,
      history: [],
    });
    vi.unstubAllGlobals();
  });

  it("sends a cylinder with its engraving code, product, customer and location", async () => {
    const calls = stubFetch((request) =>
      new URL(request.url).pathname === "/api/catalog/print-tools"
        ? json({ printTool: { id: "cti-1", code: "G4010806" } }, 201)
        : json({ history: [] }),
    );
    const form = new FormData();
    form.set("intent", "create_print_tool");
    form.set("code", "G4010806");
    form.set("product", "Túi cà phê 250g");
    form.set("partnerId", "p1");
    form.set("location", "vanphat");
    const result = await catalogAction({
      request: new Request("http://localhost:5173/catalog", {
        method: "POST",
        body: form,
      }),
      params: {},
      context: {},
    } as never);
    expect(pathOf(calls[0])).toBe("/api/catalog/print-tools");
    expect(calls[0]?.method).toBe("POST");
    expect(await calls[0]?.clone().json()).toEqual({
      code: "G4010806",
      product: "Túi cà phê 250g",
      partnerId: "p1",
      location: "vanphat",
    });
    expect(result).toEqual({
      status: 201,
      code: "G4010806",
      history: [],
    });
    vi.unstubAllGlobals();
  });

  it("sends a location move as an edit and includes the code", async () => {
    const calls = stubFetch((request) => {
      const path = new URL(request.url).pathname;
      if (path.endsWith("/history")) {
        return json({
          history: [
            {
              actorId: "user-director",
              actorName: "Bảo",
              field: "location",
              before: "vanphat",
              after: "tue_nhi",
              at: 1,
            },
          ],
        });
      }
      return json({ printTool: { id: "tool-1", code: "G4010806" } });
    });
    const form = new FormData();
    form.set("intent", "update_print_tool");
    form.set("id", "tool-1");
    form.set("code", "G4010806");
    form.set("product", "Túi cà phê 250g");
    form.set("partnerId", "p1");
    form.set("location", "tue_nhi");
    const result = await catalogAction({
      request: new Request("http://localhost:5173/catalog", {
        method: "POST",
        body: form,
      }),
      params: {},
      context: {},
    } as never);
    expect(pathOf(calls[0])).toBe("/api/catalog/print-tools/tool-1");
    expect(calls[0]?.method).toBe("PATCH");
    expect(await calls[0]?.clone().json()).toEqual({
      code: "G4010806",
      product: "Túi cà phê 250g",
      partnerId: "p1",
      location: "tue_nhi",
    });
    expect(result).toMatchObject({
      status: 200,
      code: "G4010806",
      history: [
        expect.objectContaining({
          field: "location",
          before: "vanphat",
          after: "tue_nhi",
        }),
      ],
    });
    vi.unstubAllGlobals();
  });

  it("sends an anonymous load to sign-in", async () => {
    stubFetch(() => json({ error: "unauthorized" }, 401));
    const thrown = await (catalogLoader() as Promise<unknown>).catch(
      (error: unknown) => error,
    );
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).headers.get("location")).toBe("/sign-in");
    vi.unstubAllGlobals();
  });

  it("threads the generated temp password from the hire response into the action data", async () => {
    stubFetch((request) => {
      const path = new URL(request.url).pathname;
      if (path === "/api/access/employees") {
        return json(
          {
            employee: { id: "e1", code: "NV-00036" },
            tempPassword: "K7mQ9xR2pT4w",
          },
          201,
        );
      }
      return json({ history: [] });
    });
    const form = new FormData();
    form.set("intent", "create_employee");
    form.set("name", "Tho moi");
    form.set("phone", "0901000020");
    form.set("role", "sales");
    const result = await catalogAction({
      request: new Request("http://localhost:5173/catalog", {
        method: "POST",
        body: form,
      }),
      params: {},
      context: {},
    } as never);
    expect(result).toEqual({
      status: 201,
      code: "NV-00036",
      tempPassword: "K7mQ9xR2pT4w",
      history: [],
    });
    vi.unstubAllGlobals();
  });

  it("threads the reset temp password from the reset response into the action data", async () => {
    const calls = stubFetch((request) => {
      const path = new URL(request.url).pathname;
      if (path === "/api/access/employees/target/reset-password") {
        return json(
          {
            employee: { id: "target", code: "NV-00010" },
            tempPassword: "K7mQ9xR2pT4w",
            passwordReset: true,
          },
          200,
        );
      }
      return json({ history: [] });
    });
    const form = new FormData();
    form.set("intent", "reset_password");
    form.set("id", "target");
    const result = await catalogAction({
      request: new Request("http://localhost:5173/catalog", {
        method: "POST",
        body: form,
      }),
      params: {},
      context: {},
    } as never);
    expect(pathOf(calls[0])).toBe(
      "/api/access/employees/target/reset-password",
    );
    expect(calls[0]?.method).toBe("POST");
    expect(result).toEqual({
      status: 200,
      code: "NV-00010",
      tempPassword: "K7mQ9xR2pT4w",
      passwordReset: true,
      history: [],
    });
    vi.unstubAllGlobals();
  });

  it("posts the unlock intent to the access route and reports done", async () => {
    const calls = stubFetch(() => json({ unlocked: true }));
    const result = await catalogAction({
      request: new Request("http://localhost:5173/catalog", {
        method: "POST",
        body: unlockForm("0901000002"),
      }),
      params: {},
      context: {},
    } as never);
    expect(pathOf(calls[0])).toBe("/api/access/unlock");
    expect(calls[0]?.method).toBe("POST");
    expect(await calls[0]?.clone().json()).toEqual({ phone: "0901000002" });
    expect(result).toEqual({ status: 200, unlock: "done" });
    vi.unstubAllGlobals();
  });

  it("reports a phone that holds no lock", async () => {
    stubFetch(() => json({ unlocked: false }));
    await expect(
      catalogAction({
        request: new Request("http://localhost:5173/catalog", {
          method: "POST",
          body: unlockForm("0901000002"),
        }),
        params: {},
        context: {},
      } as never),
    ).resolves.toEqual({ status: 200, unlock: "not_locked" });
    vi.unstubAllGlobals();
  });

  it("carries the endpoint refusal for a role without the unlock action", async () => {
    stubFetch(() =>
      json({ error: "no_permission", action: "unlock_locked_account" }, 403),
    );
    await expect(
      catalogAction({
        request: new Request("http://localhost:5173/catalog", {
          method: "POST",
          body: unlockForm("0901000002"),
        }),
        params: {},
        context: {},
      } as never),
    ).resolves.toEqual({ status: 403, error: "no_permission" });
    vi.unstubAllGlobals();
  });
});
