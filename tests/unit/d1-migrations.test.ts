import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

import {
  PRECONDITIONS,
  REPORTS,
  formatReportLine,
  parseCodes,
  parseCount,
  parseDatabaseId,
  parseMigrationNames,
  parseNames,
  preflight,
  preconditionFor,
  reportsFor,
} from "../../scripts/lib/d1-migrations.mjs";
import { migrationFiles } from "../../scripts/lib/schema.mjs";

const LAST_TWO = [
  "0030_sales_order_line_quantity_micros_positive.sql",
  "0031_drop_sales_quantity_lock.sql",
] as const;

const MATERIAL_STRUCTURE = [
  "0032_print_tool_four_locations.sql",
  "0033_payment_modes_credit.sql",
  "0034_material_structured_attrs.sql",
] as const;

function through(files: string[], last: number): string[] {
  return files.filter((file) => Number(file.slice(0, 4)) <= last);
}

function pendingFrom30(files: string[]): string[] {
  return files.filter((file) => Number(file.slice(0, 4)) >= 30);
}

function withoutLastTwo(files: string[]): string[] {
  return through(files, 29);
}

function countPayload(rows: unknown[], envelope: "array" | "object"): string {
  const result = { success: true, results: rows, meta: {} };
  return JSON.stringify(envelope === "array" ? [result] : { result: [result] });
}

function applyThrough(db: DatabaseSync, file: string) {
  const source = readFileSync(
    new URL(`../../drizzle/${file}`, import.meta.url),
    "utf8",
  );
  for (const statement of source.split("--> statement-breakpoint")) {
    const sql = statement.trim();
    if (sql !== "") db.exec(sql);
  }
}

function scalar(db: DatabaseSync, sql: string): number {
  const row = db.prepare(sql).get() as { n: number } | undefined;
  if (!row) throw new Error(`no row for ${sql}`);
  return row.n;
}

function codesPayload(
  rows: { code: string }[],
  envelope: "array" | "object",
): string {
  const result = { success: true, results: rows, meta: {} };
  return JSON.stringify(envelope === "array" ? [result] : { result: [result] });
}

function materialColumns(db: DatabaseSync): Set<string> {
  const rows = db.prepare("pragma table_info(material)").all() as {
    name: string;
  }[];
  return new Set(rows.map((row) => row.name));
}

function assertMaterialStructureMigrations(
  db: DatabaseSync,
  mode: "fresh" | "from0031",
): void {
  expect(
    scalar(
      db,
      "select count(*) as n from print_tool where location = 'at_customer'",
    ),
  ).toBe(0);
  expect(
    scalar(
      db,
      mode === "fresh"
        ? "select count(*) as n from partner where supplier_kind = 'silk' and payment_mode <> 'credit'"
        : "select count(*) as n from partner where supplier_kind = 'silk' and supplier_payment_mode = 'postpaid'",
    ),
  ).toBe(0);
  const columns = materialColumns(db);
  for (const column of [
    "full_name",
    "width_mm",
    "thickness_mic",
    "kind",
    "pack_kg",
    "mix_note",
    "size_mm",
    "colour",
    "length_mm",
    "height_mm",
    "ply",
  ]) {
    expect(columns.has(column)).toBe(true);
  }
}

describe("d1 migration parsers", () => {
  it("reads the production database uuid from an array or an envelope", () => {
    const entry = { uuid: "6f2a", name: "baobivanphat-v3" };
    expect(parseDatabaseId(JSON.stringify([entry]), "baobivanphat-v3")).toBe(
      "6f2a",
    );
    expect(
      parseDatabaseId(
        JSON.stringify({ result: [entry], result_info: {} }),
        "baobivanphat-v3",
      ),
    ).toBe("6f2a");
  });

  it("refuses a malformed list, zero matches, and two matches", () => {
    expect(() => parseDatabaseId("not json", "baobivanphat-v3")).toThrow();
    expect(() =>
      parseDatabaseId(
        JSON.stringify([{ uuid: "a", name: "other" }]),
        "baobivanphat-v3",
      ),
    ).toThrow();
    const twice = [
      { uuid: "a", name: "baobivanphat-v3" },
      { uuid: "b", name: "baobivanphat-v3" },
    ];
    expect(() =>
      parseDatabaseId(JSON.stringify(twice), "baobivanphat-v3"),
    ).toThrow();
  });

  it("reads one numeric cell from a count query in either envelope", () => {
    expect(parseCount(countPayload([{ n: 3 }], "array"))).toBe(3);
    expect(parseCount(countPayload([{ n: 0 }], "object"))).toBe(0);
  });

  it("refuses a count without exactly one numeric cell", () => {
    expect(() => parseCount(countPayload([], "array"))).toThrow();
    expect(() => parseCount(countPayload([{ a: 1, b: 2 }], "array"))).toThrow();
    expect(() => parseCount(countPayload([{ name: "x" }], "array"))).toThrow();
    expect(() => parseCount("not json")).toThrow();
  });

  it("reads applied names in either envelope", () => {
    expect(
      parseNames(
        countPayload([{ name: "0000_a.sql" }, { name: "0001_b.sql" }], "array"),
      ),
    ).toEqual(["0000_a.sql", "0001_b.sql"]);
    expect(
      parseNames(countPayload([{ name: "0000_a.sql" }], "object")),
    ).toEqual(["0000_a.sql"]);
    expect(() => parseNames(countPayload([{ id: 1 }], "array"))).toThrow();
  });

  it("reads code cells from a d1 query", () => {
    expect(
      parseCodes(
        codesPayload([{ code: "PT-001" }, { code: "PT-002" }], "array"),
      ),
    ).toEqual(["PT-001", "PT-002"]);
    expect(() => parseCodes(countPayload([{ code: 1 }], "array"))).toThrow();
  });

  it("formats migration report lines for codes and counts", () => {
    const atCustomer = REPORTS.find(
      (entry) => entry.file === MATERIAL_STRUCTURE[0],
    );
    const silk = REPORTS.find((entry) => entry.file === MATERIAL_STRUCTURE[1]);
    expect(atCustomer).toBeDefined();
    expect(silk).toBeDefined();
    expect(formatReportLine(atCustomer!, [])).toBe(
      "report 0032 at_customer: 0",
    );
    expect(formatReportLine(atCustomer!, ["A", "B"])).toBe(
      "report 0032 at_customer: 2 A,B",
    );
    expect(formatReportLine(silk!, 0)).toBe("report 0033 silk_postpaid: 0");
    expect(reportsFor(MATERIAL_STRUCTURE[0]).map((entry) => entry.id)).toEqual([
      "0032 at_customer",
    ]);
    expect(reportsFor(MATERIAL_STRUCTURE[1]).map((entry) => entry.id)).toEqual([
      "0033 silk_postpaid",
    ]);
  });

  it("reads cf migration names from objects, strings, or an envelope", () => {
    expect(
      parseMigrationNames(JSON.stringify([{ Name: "0030_a.sql" }])),
    ).toEqual(["0030_a.sql"]);
    expect(parseMigrationNames(JSON.stringify(["0030_a.sql"]))).toEqual([
      "0030_a.sql",
    ]);
    expect(
      parseMigrationNames(JSON.stringify({ result: [{ Name: "0030_a.sql" }] })),
    ).toEqual(["0030_a.sql"]);
    expect(() =>
      parseMigrationNames(
        JSON.stringify({ result: [{ Other: "0030_a.sql" }] }),
      ),
    ).toThrow();
    expect(() =>
      parseMigrationNames(JSON.stringify({ result: { Name: "0030_a.sql" } })),
    ).toThrow();
  });
});

describe("production migration preflight", () => {
  it("reports nothing pending when every file is applied", async () => {
    const files = await migrationFiles();
    const result = preflight({
      files,
      bookkeepingExists: true,
      applied: [...files],
      appTableCount: 20,
      cliPending: [],
      preconditionResults: [],
    });
    expect(result.pending).toEqual([]);
    expect(result.failures).toEqual([]);
  });

  it("passes 0030 and 0031 when the data is clean and cf agrees", async () => {
    const files = await migrationFiles();
    const result = preflight({
      files,
      bookkeepingExists: true,
      applied: withoutLastTwo(files),
      appTableCount: 20,
      cliPending: pendingFrom30(files),
      preconditionResults: [
        { file: LAST_TWO[0], count: 0 },
        { file: LAST_TWO[1], count: 0 },
      ],
    });
    expect(result.pending).toEqual(pendingFrom30(files));
    expect(result.failures).toEqual([]);
  });

  it("fails 0030 when a non-positive quantity_micros row exists", async () => {
    const files = await migrationFiles();
    const result = preflight({
      files,
      bookkeepingExists: true,
      applied: withoutLastTwo(files),
      appTableCount: 20,
      cliPending: pendingFrom30(files),
      preconditionResults: [
        { file: LAST_TWO[0], count: 4 },
        { file: LAST_TWO[1], count: 0 },
      ],
    });
    expect(result.failures).toEqual([
      `${LAST_TWO[0]}: sales_order_line.quantity_micros <= 0 must be 0, found 4`,
    ]);
  });

  it("fails 0031 when the lock table still holds rows", async () => {
    const files = await migrationFiles();
    const result = preflight({
      files,
      bookkeepingExists: true,
      applied: withoutLastTwo(files),
      appTableCount: 20,
      cliPending: pendingFrom30(files),
      preconditionResults: [
        { file: LAST_TWO[0], count: 0 },
        { file: LAST_TWO[1], count: 2 },
      ],
    });
    const failure = result.failures.find((entry) =>
      entry.includes(LAST_TWO[1]),
    );
    expect(failure).toContain("found 2");
  });

  it("fails a pending precondition whose query errored, whatever the table exemption", async () => {
    const precondition = preconditionFor(LAST_TWO[1]);
    expect(precondition?.missingTableIsZero).toBe(true);
    const files = await migrationFiles();
    const result = preflight({
      files,
      bookkeepingExists: true,
      applied: withoutLastTwo(files),
      appTableCount: 20,
      cliPending: pendingFrom30(files),
      preconditionResults: [
        { file: LAST_TWO[0], count: 0 },
        { file: LAST_TWO[1], error: "no such table: sales_quantity_lock" },
      ],
    });
    const failure = result.failures.find((entry) =>
      entry.includes(LAST_TWO[1]),
    );
    expect(failure).toContain("no such table");
  });

  it("fails when d1_migrations is missing but application tables exist", async () => {
    const files = await migrationFiles();
    const result = preflight({
      files,
      bookkeepingExists: false,
      applied: [],
      appTableCount: 20,
      cliPending: null,
      preconditionResults: [
        { file: LAST_TWO[0], count: 0 },
        { file: LAST_TWO[1], count: 0 },
      ],
    });
    expect(result.pending).toEqual(files);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]).toContain("d1_migrations is missing");
    expect(result.failures[0]).toContain("20 application tables");
  });

  it("plans every file on a fresh database with no bookkeeping table", async () => {
    const files = await migrationFiles();
    const result = preflight({
      files,
      bookkeepingExists: false,
      applied: [],
      appTableCount: 0,
      cliPending: null,
      preconditionResults: [
        { file: LAST_TWO[0], count: 0 },
        { file: LAST_TWO[1], count: 0 },
      ],
    });
    expect(result.pending).toEqual(files);
    expect(result.failures).toEqual([]);
  });

  it("fails a pending file with no numeric prefix", async () => {
    const result = preflight({
      files: ["0000_a.sql", "abc.sql"],
      bookkeepingExists: true,
      applied: ["0000_a.sql"],
      appTableCount: 20,
      cliPending: ["abc.sql"],
      preconditionResults: [],
    });
    expect(result.failures).toEqual(["abc.sql has no numeric prefix"]);
  });

  it("fails a pending file that is older than the newest applied file", async () => {
    const files = await migrationFiles();
    const applied = files.filter((file) => !file.startsWith("0029"));
    const result = preflight({
      files,
      bookkeepingExists: true,
      applied,
      appTableCount: 20,
      cliPending: ["0029_employee_name_repair.sql"],
      preconditionResults: [],
    });
    expect(result.pending).toEqual(["0029_employee_name_repair.sql"]);
    expect(result.failures).toEqual([
      `0029_employee_name_repair.sql is not newer than ${files.at(-1)}`,
    ]);
  });

  it("accepts 0031 as newer than an applied 0030", async () => {
    const files = await migrationFiles();
    const pendingAfter30 = files.filter(
      (file) => Number(file.slice(0, 4)) > 30,
    );
    const result = preflight({
      files,
      bookkeepingExists: true,
      applied: through(files, 30),
      appTableCount: 20,
      cliPending: pendingAfter30,
      preconditionResults: [{ file: LAST_TWO[1], count: 0 }],
    });
    expect(result.pending).toEqual(pendingAfter30);
    expect(result.failures).toEqual([]);
  });

  it("fails when cf reports pending files that differ from the local set", async () => {
    const files = await migrationFiles();
    const pending = pendingFrom30(files);
    const result = preflight({
      files,
      bookkeepingExists: true,
      applied: withoutLastTwo(files),
      appTableCount: 20,
      cliPending: [LAST_TWO[0]],
      preconditionResults: [
        { file: LAST_TWO[0], count: 0 },
        { file: LAST_TWO[1], count: 0 },
      ],
    });
    expect(result.failures).toEqual([
      `cf d1 migrations list reports ${LAST_TWO[0]} but drizzle/ minus d1_migrations is ${pending.join(",")}`,
    ]);
  });

  it("keeps the precondition table pinned to the two risky migrations", async () => {
    const files = await migrationFiles();
    expect(PRECONDITIONS.map((entry) => entry.file).sort()).toEqual(
      [...LAST_TWO].sort(),
    );
    for (const precondition of PRECONDITIONS) {
      expect(files).toContain(precondition.file);
      expect(precondition.missingTableIsZero).toBe(true);
    }
  });
});

describe("d1 migration structure 0032 through 0034 on sqlite", () => {
  it("applies on a fresh database and after stopping at 0031", async () => {
    const files = await migrationFiles();
    for (const mode of ["fresh", "from0031"] as const) {
      const db = new DatabaseSync(":memory:");
      db.exec("PRAGMA foreign_keys = OFF");
      db.exec(
        "create table if not exists d1_migrations (id integer primary key autoincrement, name text unique, applied_at timestamp default current_timestamp not null)",
      );
      const record = db.prepare("insert into d1_migrations (name) values (?)");
      if (mode === "fresh") {
        for (const file of files) {
          applyThrough(db, file);
          record.run(file);
        }
      } else {
        for (const file of files) {
          if (Number(file.slice(0, 4)) > 31) continue;
          applyThrough(db, file);
          record.run(file);
        }
        for (const file of MATERIAL_STRUCTURE) {
          applyThrough(db, file);
          record.run(file);
        }
      }
      assertMaterialStructureMigrations(db, mode);
      db.close();
    }
  });
});

describe("d1 migration preconditions on sqlite", () => {
  it("holds both preconditions at zero on a clean 0029 database and finds dirty rows", async () => {
    const files = await migrationFiles();
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = OFF");
    db.exec(
      "create table if not exists d1_migrations (id integer primary key autoincrement, name text unique, applied_at timestamp default current_timestamp not null)",
    );
    const record = db.prepare("insert into d1_migrations (name) values (?)");
    for (const file of files) {
      if (Number(file.slice(0, 4)) > 29) continue;
      applyThrough(db, file);
      record.run(file);
    }

    for (const precondition of PRECONDITIONS) {
      expect(scalar(db, precondition.sql)).toBe(0);
    }

    db.prepare(
      "insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, quantity, quantity_micros, spec_json, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(
      "line-1",
      "order-1",
      "product-1",
      "Pouch",
      "laminated_pouch",
      "no_print",
      5,
      0,
      "{}",
      1,
      1,
    );
    db.prepare(
      "insert into sales_quantity_lock (id, line_id, quantity, actor_id, at) values (?, ?, ?, ?, ?)",
    ).run("lock-1", "line-1", 5, "actor-1", 1);

    expect(scalar(db, PRECONDITIONS[0]?.sql ?? "")).toBe(1);
    expect(scalar(db, PRECONDITIONS[1]?.sql ?? "")).toBe(1);

    db.exec("drop table sales_quantity_lock");
    expect(() => scalar(db, PRECONDITIONS[1]?.sql ?? "")).toThrow(
      /no such table/,
    );
    db.close();
  });
});

describe("d1 migration 0069 material_group mandatory on sqlite", () => {
  it("backfills null, empty, and whitespace groups to accessory and blocks invalid writes", async () => {
    const files = await migrationFiles();
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = OFF");
    for (const file of files) {
      if (file > "0068_drop_sales_order_line_quantity.sql") break;
      applyThrough(db, file);
    }
    db.exec(
      "insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) values " +
        "('m-null', 'NVL-NULL', 'Null group', 'null group', NULL, 'meter', 'active', 1, 1), " +
        "('m-empty', 'NVL-EMPTY', 'Empty group', 'empty group', '', 'meter', 'active', 1, 1), " +
        "('m-ws', 'NVL-WS', 'WS group', 'ws group', '   ', 'meter', 'active', 1, 1), " +
        "('m-film', 'NVL-FILM', 'Film ok', 'film ok', 'film', 'meter', 'active', 1, 1)",
    );
    applyThrough(db, "0069_material_group_mandatory.sql");
    const groups = db
      .prepare("select id, material_group as g from material order by id")
      .all() as { id: string; g: string }[];
    expect(groups).toEqual([
      { id: "m-empty", g: "accessory" },
      { id: "m-film", g: "film" },
      { id: "m-null", g: "accessory" },
      { id: "m-ws", g: "accessory" },
    ]);
    const notNull = db
      .prepare(
        "select [notnull] as nn from pragma_table_info('material') where name = 'material_group'",
      )
      .get() as { nn: number };
    expect(notNull.nn).toBe(1);
    expect(() =>
      db.exec(
        "insert into material (id, code, name, created_at, updated_at) values ('x', 'NVL-X', 'No group', 1, 1)",
      ),
    ).toThrow();
    expect(() =>
      db.exec(
        "insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) values " +
          "('y', 'NVL-Y', 'Bad', 'bad', 'fabric', 'meter', 'active', 1, 1)",
      ),
    ).toThrow();
    expect(() =>
      db.exec("update material set material_group = '' where id = 'm-film'"),
    ).toThrow();
    expect(() =>
      db.exec("update material set material_group = '   ' where id = 'm-film'"),
    ).toThrow();
    for (const group of [
      "film",
      "chemical",
      "accessory",
      "packaging",
      "scrap",
    ]) {
      db.exec(
        `update material set material_group = '${group}' where id = 'm-film'`,
      );
    }
    db.close();
  });
});

describe("0070 strict invoice_number migration on sqlite", () => {
  function seedDirty(db: DatabaseSync): void {
    const variants: Array<[string, string | null]> = [
      ["null", null],
      ["empty", ""],
      ["blank", "   "],
    ];
    for (const [tag, num] of variants) {
      const literal = num === null ? "null" : `'${num}'`;
      db.exec(
        `insert into sales_order (id, code, customer_id, payment_mode, created_at, updated_at, invoiced, invoice_number) values ` +
          `('so-${tag}', 'DH-2601-${tag}', 'cust-1', 'prepaid', 1, 1, 1, ${literal})`,
      );
      db.exec(
        `insert into purchase_order (id, code, origin, supplier_id, created_by, created_at, updated_at, invoiced, invoice_number) values ` +
          `('po-${tag}', 'PO-2601-${tag}', 'stock', 'sup-1', 'director', 1, 1, 1, ${literal})`,
      );
      db.exec(
        `insert into print_job (id, code, supplier_id, created_by, created_at, updated_at, invoiced, invoice_number) values ` +
          `('pj-${tag}', 'IN-2601-${tag}', 'sup-1', 'director', 1, 1, 1, ${literal})`,
      );
      db.exec(
        `insert into blowing_film_sale (id, code, buyer, material_id, quantity_micros, unit_price, subtotal, vat_amount, total, created_by, created_at, updated_at, invoiced, invoice_number) values ` +
          `('bfs-${tag}', 'BM-2601-${tag}', 'van_phat', 'mat-1', 1000000, 10000, 10000, 800, 10800, 'director', 1, 1, 1, ${literal})`,
      );
    }
    db.exec(
      `insert into sales_order (id, code, customer_id, payment_mode, created_at, updated_at, invoiced, invoice_number) values ` +
        `('so-valid', 'DH-2601-valid', 'cust-1', 'prepaid', 1, 1, 1, 'HD-00123')`,
    );
  }

  function tables(): string[] {
    return ["sales_order", "purchase_order", "print_job", "blowing_film_sale"];
  }

  it("resets invalid pre-launch rows to uninvoiced and keeps valid numbers", async () => {
    const files = await migrationFiles();
    expect(files).toContain("0070_strict_invoice_number.sql");
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = OFF");
    db.exec(
      "create table if not exists d1_migrations (id integer primary key autoincrement, name text unique, applied_at timestamp default current_timestamp not null)",
    );
    const record = db.prepare("insert into d1_migrations (name) values (?)");
    for (const file of files) {
      if (Number(file.slice(0, 4)) >= 70) continue;
      applyThrough(db, file);
      record.run(file);
    }
    seedDirty(db);
    applyThrough(db, "0070_strict_invoice_number.sql");
    record.run("0070_strict_invoice_number.sql");

    for (const table of tables()) {
      const idCol = "id";
      for (const tag of ["null", "empty", "blank"]) {
        const prefix =
          table === "sales_order"
            ? "so"
            : table === "purchase_order"
              ? "po"
              : table === "print_job"
                ? "pj"
                : "bfs";
        const row = db
          .prepare(
            `select invoiced, invoice_number as invoiceNumber from ${table} where ${idCol} = ?`,
          )
          .get(`${prefix}-${tag}`) as {
          invoiced: number;
          invoiceNumber: string | null;
        };
        expect(row).toEqual({ invoiced: 0, invoiceNumber: null });
      }
    }
    expect(
      db
        .prepare(
          "select invoiced, invoice_number as invoiceNumber from sales_order where id = 'so-valid'",
        )
        .get(),
    ).toEqual({ invoiced: 1, invoiceNumber: "HD-00123" });
    db.close();
  });

  it("blocks invoiced=true with null, empty, or whitespace-only numbers", async () => {
    const files = await migrationFiles();
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = OFF");
    for (const file of files) {
      applyThrough(db, file);
    }
    db.exec(
      `insert into sales_order (id, code, customer_id, payment_mode, created_at, updated_at, invoiced, invoice_number) values ` +
        `('so-t', 'DH-2601-t', 'cust-1', 'prepaid', 1, 1, 0, null)`,
    );
    db.exec(
      `insert into purchase_order (id, code, origin, supplier_id, created_by, created_at, updated_at, invoiced, invoice_number) values ` +
        `('po-t', 'PO-2601-t', 'stock', 'sup-1', 'director', 1, 1, 0, null)`,
    );
    db.exec(
      `insert into print_job (id, code, supplier_id, created_by, created_at, updated_at, invoiced, invoice_number) values ` +
        `('pj-t', 'IN-2601-t', 'sup-1', 'director', 1, 1, 0, null)`,
    );
    db.exec(
      `insert into blowing_film_sale (id, code, buyer, material_id, quantity_micros, unit_price, subtotal, vat_amount, total, created_by, created_at, updated_at, invoiced, invoice_number) values ` +
        `('bfs-t', 'BM-2601-t', 'van_phat', 'mat-1', 1000000, 10000, 10000, 800, 10800, 'director', 1, 1, 0, null)`,
    );

    expect(() =>
      db.exec(
        `insert into sales_order (id, code, customer_id, payment_mode, created_at, updated_at, invoiced, invoice_number) values ` +
          `('so-bad', 'DH-2601-bad', 'cust-1', 'prepaid', 1, 1, 1, null)`,
      ),
    ).toThrow(/invalid_invoice_state/);
    expect(() =>
      db.exec(
        `update purchase_order set invoiced = 1, invoice_number = '   ' where id = 'po-t'`,
      ),
    ).toThrow(/invalid_invoice_state/);
    expect(() =>
      db.exec(`update print_job set invoiced = 1 where id = 'pj-t'`),
    ).toThrow(/invalid_invoice_state/);
    expect(() =>
      db.exec(
        `update blowing_film_sale set invoiced = 1, invoice_number = '' where id = 'bfs-t'`,
      ),
    ).toThrow(/invalid_invoice_state/);

    db.exec(
      `insert into blowing_film_sale (id, code, buyer, material_id, quantity_micros, unit_price, subtotal, vat_amount, total, created_by, created_at, updated_at, invoiced, invoice_number) values ` +
        `('bfs-ok', 'BM-2601-ok', 'van_phat', 'mat-1', 1000000, 10000, 10000, 800, 10800, 'director', 1, 1, 1, 'HD-00999')`,
    );
    expect(
      (
        db
          .prepare(
            "select invoice_number as invoiceNumber from blowing_film_sale where id = 'bfs-ok'",
          )
          .get() as { invoiceNumber: string }
      ).invoiceNumber,
    ).toBe("HD-00999");
    db.exec(
      `update sales_order set invoiced = 1, invoice_number = 'HD-00123' where id = 'so-t'`,
    );
    db.exec(
      `update sales_order set invoiced = 0, invoice_number = null where id = 'so-t'`,
    );
    expect(
      db.prepare("select invoiced from sales_order where id = 'so-t'").get(),
    ).toEqual({ invoiced: 0 });
    db.close();
  });
});
