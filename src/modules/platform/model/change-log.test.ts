import { describe, expect, it } from "vitest";

import {
  ChangeLogError,
  assertChangeEntry,
  isEdit,
  type ChangeEntity,
} from "./change-log.ts";

const base = {
  entity: "sales_order" as ChangeEntity,
  entityId: "so-1",
  field: "state",
  before: null,
  after: "sale",
};

describe("change log entry", () => {
  it("keeps an edit of one field with its actor-facing values", () => {
    const entry = assertChangeEntry({
      ...base,
      field: "unit_price_vnd",
      before: "1000",
      after: "1200",
    });
    expect(entry.entity).toBe("sales_order");
    expect(entry.field).toBe("unit_price_vnd");
    expect(entry.before).toBe("1000");
    expect(entry.after).toBe("1200");
    expect(entry.reason).toBeNull();
  });

  it("carries a reason when the rule asks for one", () => {
    const entry = assertChangeEntry({
      ...base,
      entity: "sales_order_line",
      entityId: "line-1",
      field: "quantity",
      before: "100",
      after: "120",
      reason: "customer added 20",
    });
    expect(entry.reason).toBe("customer added 20");
  });

  it("refuses a row that names no entity, no id, or no field", () => {
    expect(() =>
      assertChangeEntry({ ...base, entity: " " as ChangeEntity }),
    ).toThrow(ChangeLogError);
    expect(() => assertChangeEntry({ ...base, entityId: "" })).toThrow(
      ChangeLogError,
    );
    expect(() => assertChangeEntry({ ...base, field: "" })).toThrow(
      ChangeLogError,
    );
  });

  it("refuses an entity the audit trail does not know", () => {
    expect(() =>
      assertChangeEntry({ ...base, entity: "salesorders" as ChangeEntity }),
    ).toThrow("is not a logged entity");
  });

  it("treats an unchanged value as no edit", () => {
    expect(isEdit({ before: "1000", after: "1000" })).toBe(false);
    expect(isEdit({ before: null, after: null })).toBe(false);
    expect(isEdit({ before: null, after: "" })).toBe(true);
    expect(isEdit({ before: "1000", after: "1200" })).toBe(true);
  });
});
