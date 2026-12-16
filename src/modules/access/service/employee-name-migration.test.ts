import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

const migrationsDirectory = path.resolve(
  import.meta.dirname,
  "../../../../drizzle",
);

const NAME_MIGRATION = "0027_employee_name_full_name.sql";

type LegacyEmployee = {
  id: string;
  code: string;
  legalName: string;
  shortName: string;
  phone: string;
};

function migrationFiles(): string[] {
  return readdirSync(migrationsDirectory)
    .filter((file) => file.endsWith(".sql"))
    .sort();
}

function applyMigrations(db: DatabaseSync, files: readonly string[]): void {
  for (const file of files) {
    const sql = readFileSync(path.join(migrationsDirectory, file), "utf8");
    for (const statement of sql.split("--> statement-breakpoint")) {
      const trimmed = statement.trim();
      if (trimmed !== "") db.exec(trimmed);
    }
  }
}

function filesFrom(name: string): string[] {
  const files = migrationFiles();
  return files.slice(files.indexOf(name));
}

function filesAfter(name: string): string[] {
  const files = migrationFiles();
  return files.slice(files.indexOf(name) + 1);
}

function openAtBeforeName(): DatabaseSync {
  const directory = mkdtempSync(path.join(os.tmpdir(), "v3-employee-name-"));
  const db = new DatabaseSync(path.join(directory, "name.sqlite"));
  const files = migrationFiles();
  applyMigrations(db, files.slice(0, files.indexOf(NAME_MIGRATION)));
  return db;
}

function insertLegacy(db: DatabaseSync, employee: LegacyEmployee): void {
  db.exec(
    `insert into "user" (id, name, email, email_verified, created_at, updated_at) values ('user-${employee.id}', '${employee.legalName}', '${employee.id}@x.invalid', 0, 0, 0)`,
  );
  db.exec(
    `insert into employee (id, code, name, short_name, phone, role, user_id, status, created_at) values ('${employee.id}', '${employee.code}', '${employee.legalName}', '${employee.shortName}', '${employee.phone}', 'sales', 'user-${employee.id}', 'active', 0)`,
  );
}

function leaveOldMigrationOutput(
  db: DatabaseSync,
  employee: LegacyEmployee,
): void {
  db.exec(`update employee set name = '' where id = '${employee.id}'`);
  db.exec(
    `update "user" set name = '${employee.legalName}' where id = 'user-${employee.id}'`,
  );
}

function readEmployee(
  db: DatabaseSync,
  id: string,
): { name: string; full_name: string | null } {
  return db
    .prepare(`select name, full_name from employee where id = '${id}'`)
    .get() as { name: string; full_name: string | null };
}

function readActor(db: DatabaseSync, id: string): { name: string } {
  return db
    .prepare(`select name from "user" where id = 'user-${id}'`)
    .get() as { name: string };
}

const HUNG: LegacyEmployee = {
  id: "e1",
  code: "NV-00009",
  legalName: "Trần Văn Hùng",
  shortName: "Hùng",
  phone: "0901000009",
};

const LAN: LegacyEmployee = {
  id: "e2",
  code: "NV-00002",
  legalName: "Nguyễn Thị Lan",
  shortName: "",
  phone: "0901000002",
};

const HONG: LegacyEmployee = {
  id: "e3",
  code: "NV-00004",
  legalName: "Đỗ Thị Hồng",
  shortName: "",
  phone: "0901000004",
};

describe("employee name migration", () => {
  it("names the employee short and the legal name whole, and labels the actor the same way", () => {
    const db = openAtBeforeName();
    insertLegacy(db, HUNG);

    applyMigrations(db, filesFrom(NAME_MIGRATION));

    expect(readEmployee(db, HUNG.id)).toEqual({
      name: "Hùng",
      full_name: "Trần Văn Hùng",
    });
    expect(readActor(db, HUNG.id).name).toBe("Hùng");
    const columns = (
      db.prepare("select name from pragma_table_info('employee')").all() as {
        name: string;
      }[]
    ).map((column) => column.name);
    expect(columns).toContain("full_name");
    expect(columns).not.toContain("short_name");
  });

  it("gives an employee with no short name the legal name as both name and full_name", () => {
    const db = openAtBeforeName();
    insertLegacy(db, LAN);

    applyMigrations(db, filesFrom(NAME_MIGRATION));

    expect(readEmployee(db, LAN.id)).toEqual({
      name: "Nguyễn Thị Lan",
      full_name: "Nguyễn Thị Lan",
    });
    expect(readActor(db, LAN.id).name).toBe("Nguyễn Thị Lan");
  });

  it("repairs a row the old mapping already left with an empty name", () => {
    const db = openAtBeforeName();
    insertLegacy(db, HONG);
    applyMigrations(db, [NAME_MIGRATION]);
    leaveOldMigrationOutput(db, HONG);

    applyMigrations(db, filesAfter(NAME_MIGRATION));

    expect(readEmployee(db, HONG.id)).toEqual({
      name: "Đỗ Thị Hồng",
      full_name: "Đỗ Thị Hồng",
    });
    expect(readActor(db, HONG.id).name).toBe("Đỗ Thị Hồng");
  });
});
