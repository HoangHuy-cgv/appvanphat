import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

const directory = path.resolve(import.meta.dirname, "../../../../drizzle");

function files(): string[] {
  return readdirSync(directory)
    .filter((name) => name.endsWith(".sql"))
    .sort();
}

function applyFile(db: DatabaseSync, name: string): void {
  const source = readFileSync(path.join(directory, name), "utf8");
  for (const statement of source.split("--> statement-breakpoint")) {
    const sql = statement.trim();
    if (sql !== "") db.exec(sql);
  }
}

function through(db: DatabaseSync, last: number): void {
  for (const name of files()) {
    if (Number(name.slice(0, 4)) > last) continue;
    applyFile(db, name);
  }
}

function order(
  db: DatabaseSync,
  overrides: Record<string, string | number | null> = {},
): string {
  const row = {
    id: "wo-1",
    code: "SX-2611-001",
    origin: "sales",
    sales_order_id: "order-1",
    sales_order_line_id: "line-1",
    product_id: "product-1",
    product_name: "Tui",
    product_group: "laminated_pouch",
    print_type: "rotogravure",
    route: "in_house",
    quantity_micros: 1_000_000_000,
    state: "draft",
    note: null,
    rework_of_id: null,
    created_by: "employee-1",
    created_at: 10,
    approved_at: null,
    done_at: null,
    updated_at: 10,
    ...overrides,
  };
  const columns = Object.keys(row);
  const marks = columns.map(() => "?").join(", ");
  db.prepare(
    `insert into work_order (${columns.join(", ")}) values (${marks})`,
  ).run(...columns.map((column) => row[column as keyof typeof row]));
  return String(row.id);
}

describe("production migration", () => {
  it("creates the five work order tables", () => {
    const db = new DatabaseSync(":memory:");
    through(db, 42);
    const rows = db
      .prepare(
        "select name from sqlite_master where type = 'table' and name like 'work_order%' order by name",
      )
      .all() as { name: string }[];
    expect(rows.map((row) => row.name)).toEqual([
      "work_order",
      "work_order_issue",
      "work_order_material",
      "work_order_step",
      "work_order_step_scrap",
    ]);
  });

  it("refuses a sales work order with no sales line and a stock run that is not tui_ngcs", () => {
    const db = new DatabaseSync(":memory:");
    through(db, 42);
    expect(() =>
      order(db, { sales_order_id: null, sales_order_line_id: null }),
    ).toThrow();
    expect(() =>
      order(db, {
        id: "wo-2",
        code: "SX-2611-002",
        origin: "stock",
        sales_order_id: null,
        sales_order_line_id: null,
        product_group: "laminated_pouch",
      }),
    ).toThrow();
    expect(() =>
      order(db, {
        id: "wo-3",
        code: "SX-2611-003",
        origin: "stock",
        sales_order_id: null,
        sales_order_line_id: null,
        product_group: "tui_ngcs",
      }),
    ).not.toThrow();
  });

  it("refuses a done step that never recorded its scrap weigh", () => {
    const db = new DatabaseSync(":memory:");
    through(db, 42);
    const id = order(db);
    db.exec(
      `insert into work_order_step (id, work_order_id, step, sequence, state, good_micros, scrap_recorded, waste_warning) ` +
        `values ('step-1', '${id}', 'cut', 1, 'done', 900000000, 1, 0)`,
    );
    expect(() =>
      db.exec(
        `insert into work_order_step (id, work_order_id, step, sequence, state, good_micros, scrap_recorded, waste_warning) ` +
          `values ('step-2', '${id}', 'fit_tag', 2, 'done', 0, 0, 0)`,
      ),
    ).toThrow();
    db.exec(
      `insert into work_order_step (id, work_order_id, step, sequence, state, good_micros, scrap_recorded, waste_warning) ` +
        `values ('step-3', '${id}', 'fit_tag', 3, 'done', 0, 1, 0)`,
    );
  });

  it("accepts a work_order ledger reference, refuses another, and keeps the ledger append-only", () => {
    const db = new DatabaseSync(":memory:");
    through(db, 42);
    const insert = (id: string, reference: string) =>
      db.exec(
        `insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, created_by, created_at) ` +
          `values ('${id}', 'issue', 'material-1', null, 'van_phat', 'meter', -1000000, '${reference}', 'wo-1', 'employee-1', 10)`,
      );
    insert("ledger-1", "work_order");
    expect(() => insert("ledger-2", "bogus")).toThrow();
    expect(() =>
      db.exec(
        "update stock_ledger_entry set quantity_micros = -2000000 where id = 'ledger-1'",
      ),
    ).toThrow("append only");
    expect(() =>
      db.exec("delete from stock_ledger_entry where id = 'ledger-1'"),
    ).toThrow("append only");
  });

  it("folds the existing accessory step rows into one merged stage total", () => {
    const db = new DatabaseSync(":memory:");
    through(db, 43);
    const first = order(db);
    db.exec(
      `insert into work_order_step (id, work_order_id, step, sequence, state, good_micros, scrap_recorded, waste_warning, reported_at) values ` +
        `('s-cut', '${first}', 'cut', 1, 'done', 900000000, 1, 0, 20), ` +
        `('s-spout', '${first}', 'fit_spout', 2, 'done', 900000000, 1, 0, 21), ` +
        `('s-handle', '${first}', 'fit_handle', 3, 'done', 900000000, 1, 0, 22), ` +
        `('s-tag', '${first}', 'fit_tag', 4, 'done', 880000000, 1, 0, 23)`,
    );
    db.exec(
      `insert into work_order_step_scrap (id, step_id, kind, quantity_micros) values ` +
        `('sc-1', 's-cut', 'laminated_film', 1500000), ` +
        `('sc-2', 's-spout', 'laminated_film', 500000), ` +
        `('sc-3', 's-handle', 'laminated_film', 250000)`,
    );
    const second = order(db, {
      id: "wo-2",
      code: "SX-2611-002",
      state: "ready",
    });
    db.exec(
      `insert into work_order_step (id, work_order_id, step, sequence, state, good_micros, scrap_recorded, waste_warning, reported_at) values ` +
        `('s-tag-2', '${second}', 'fit_tag', 1, 'done', 500000000, 1, 0, 30)`,
    );
    applyFile(db, "0044_production_stage_board.sql");
    const cut = db
      .prepare(
        "select output_micros, done_at, scrap_kind, scrap_micros from work_order_stage where work_order_id = ? and stage = 'cut'",
      )
      .get(first) as {
      output_micros: number;
      done_at: number;
      scrap_kind: string;
      scrap_micros: number;
    };
    expect(cut).toEqual({
      output_micros: 900_000_000,
      done_at: 20,
      scrap_kind: "laminated_film",
      scrap_micros: 1_500_000,
    });
    const accessories = db
      .prepare(
        "select output_micros, done_at, scrap_kind, scrap_micros from work_order_stage where work_order_id = ? and stage = 'accessories'",
      )
      .get(first) as {
      output_micros: number;
      done_at: number;
      scrap_kind: string;
      scrap_micros: number;
    };
    expect(accessories).toEqual({
      output_micros: 900_000_000,
      done_at: 23,
      scrap_kind: "laminated_film",
      scrap_micros: 750_000,
    });
    const zero = db
      .prepare(
        "select output_micros, done_at, scrap_kind, scrap_micros from work_order_stage where work_order_id = ? and stage = 'accessories'",
      )
      .get(second) as {
      output_micros: number;
      done_at: number;
      scrap_kind: string | null;
      scrap_micros: number;
    };
    expect(zero).toEqual({
      output_micros: 500_000_000,
      done_at: 30,
      scrap_kind: null,
      scrap_micros: 0,
    });
    expect(
      (
        db.prepare("select count(*) as total from work_order_flag").get() as {
          total: number;
        }
      ).total,
    ).toBe(2);
  });

  it("refuses a stage row without a valid stage, output, tick, or scrap weigh", () => {
    const db = new DatabaseSync(":memory:");
    through(db, 44);
    const id = order(db);
    const insert = (suffix: string, values: string) =>
      db.exec(
        `insert into work_order_stage (id, work_order_id, stage, sequence, output_micros, done_at, scrap_kind, scrap_micros, reported_by, created_at, updated_at) ` +
          `values ('stage-${suffix}', '${id}', ${values}, 10, 10)`,
      );
    insert("ok", "'cut', 2, 0, null, null, null, null");
    expect(() =>
      insert("negative", "'cut', 3, -1, null, null, null, null"),
    ).toThrow();
    expect(() =>
      insert("duplicate", "'cut', 4, 0, null, null, null, null"),
    ).toThrow();
    expect(() =>
      insert("blowing", "'blowing', 5, 0, null, null, null, null"),
    ).toThrow();
    expect(() =>
      insert("sequence", "'accessories', 0, 0, null, null, null, null"),
    ).toThrow();
    expect(() =>
      insert("tick", "'accessories', 5, 0, 10, null, null, 'employee-1'"),
    ).toThrow();
    expect(() =>
      insert(
        "scrap",
        "'accessories', 5, 0, 10, 'laminated_film', null, 'employee-1'",
      ),
    ).toThrow();
    expect(() =>
      insert("done", "'accessories', 5, 0, 10, null, null, 'employee-1'"),
    ).toThrow();
    expect(() =>
      insert("kind", "'accessories', 5, 0, 10, 'bogus', 5, 'employee-1'"),
    ).toThrow();
    expect(() =>
      insert("zero", "'accessories', 5, 0, 10, null, 0, null"),
    ).not.toThrow();
  });

  it("refuses a flag row without a paired pause reason or a boolean priority", () => {
    const db = new DatabaseSync(":memory:");
    through(db, 43);
    const id = order(db);
    applyFile(db, "0044_production_stage_board.sql");
    expect(
      (
        db
          .prepare(
            "select priority from work_order_flag where work_order_id = ?",
          )
          .get(id) as { priority: number }
      ).priority,
    ).toBe(0);
    const insert = (suffix: string, values: string) => {
      db.exec(
        `insert or ignore into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, product_group, print_type, route, quantity_micros, state, created_by, created_at, updated_at) ` +
          `values ('wo-${suffix}', 'SX-2611-1${suffix.charCodeAt(0) % 10}${suffix.charCodeAt(0) % 7}', 'stock', null, null, 'product-1', 'Tui', 'tui_ngcs', 'no_print', null, 1000000, 'ready', 'employee-1', 10, 10)`,
      );
      db.exec(
        `insert into work_order_flag (work_order_id, priority, paused_at, pause_reason, updated_at) values ('wo-${suffix}', ${values}, 10)`,
      );
    };
    insert("a", "0, null, null");
    expect(() => insert("a", "0, null, null")).toThrow();
    expect(() => insert("c", "2, null, null")).toThrow();
    expect(() => insert("d", "0, 10, null")).toThrow();
    expect(() => insert("e", "0, null, 'Het mang'")).toThrow();
    expect(() => insert("f", "0, 10, '   '")).toThrow();
    expect(() => insert("g", "0, 10, 'Het mang'")).not.toThrow();
  });

  it("claims in-flight stages with output and stores an editable laminate target", () => {
    const db = new DatabaseSync(":memory:");
    through(db, 57);
    const active = order(db, {
      id: "wo-active",
      code: "SX-2611-010",
      state: "ready",
    });
    const idle = order(db, {
      id: "wo-idle",
      code: "SX-2611-011",
      state: "ready",
    });
    const paused = order(db, {
      id: "wo-paused",
      code: "SX-2611-012",
      state: "in_progress",
    });
    const stage = (suffix: string, id: string, values: string) =>
      db.exec(
        `insert into work_order_stage (id, work_order_id, stage, sequence, output_micros, done_at, scrap_kind, scrap_micros, reported_by, created_at, updated_at) ` +
          `values ('stage-${suffix}', '${id}', ${values}, 10, 12)`,
      );
    stage("a1", active, "'laminate', 1, 8000000, null, null, null, null");
    stage("a2", active, "'cut', 2, 0, null, null, null, null");
    stage("i1", idle, "'cut', 1, 0, null, null, null, null");
    stage("p1", paused, "'cut', 1, 5000000, null, null, null, null");
    for (const id of [active, idle, paused]) {
      db.exec(
        `insert into work_order_flag (work_order_id, priority, paused_at, pause_reason, updated_at) values ('${id}', 0, null, null, 10)`,
      );
    }
    db.exec(
      `update work_order_flag set paused_at = 11, pause_reason = 'Het mang', updated_at = 11 where work_order_id = 'wo-paused'`,
    );
    applyFile(db, "0058_production_claim_and_laminate_target.sql");
    const claimed = (id: string, name: string) =>
      (
        db
          .prepare(
            "select claimed_at from work_order_stage where work_order_id = ? and stage = ?",
          )
          .get(id, name) as {
          claimed_at: number | null;
        }
      ).claimed_at;
    expect(claimed(active, "laminate")).toBe(12);
    expect(claimed(active, "cut")).toBeNull();
    expect(claimed(idle, "cut")).toBeNull();
    expect(claimed(paused, "cut")).toBeNull();
    db.exec(
      `update work_order set laminate_target_micros = 12000000 where id = '${active}'`,
    );
    expect(
      (
        db
          .prepare("select laminate_target_micros from work_order where id = ?")
          .get(active) as {
          laminate_target_micros: number | null;
        }
      ).laminate_target_micros,
    ).toBe(12_000_000);
    expect(
      (
        db
          .prepare("select laminate_target_micros from work_order where id = ?")
          .get(idle) as {
          laminate_target_micros: number | null;
        }
      ).laminate_target_micros,
    ).toBeNull();
  });
});
