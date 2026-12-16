import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

const ACTIVE = [
  "TRANG TÍN",
  "KIẾN TÂM",
  "TUỆ NHI",
  "ANH TÙNG",
  "SUNGDO",
  "DONG YUN",
  "TIẾN PHÁT",
  "KIM MINH",
  "VÒI ACCESS",
  "TẠ MINH",
  "DAO LINH ĐẠT THÀNH",
];
const RETIRED = [
  "MỘC ẤN",
  "BAO BÌ AB",
  "XANH DƯƠNG",
  "HẢI ÂU",
  "ĐÔNG VÂN MIỀN NAM",
];

function applyFile(db: DatabaseSync, name: string): void {
  const source = readFileSync(
    path.resolve(import.meta.dirname, "../../drizzle", name),
    "utf8",
  );
  for (const statement of source.split("--> statement-breakpoint")) {
    const sql = statement.trim();
    if (sql !== "") db.exec(sql);
  }
}

describe("supplier catalog cleanup", () => {
  it("retires the five dropped suppliers and keeps the three groups active", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(
      "CREATE TABLE `partner` (`name` text NOT NULL, `is_supplier` integer NOT NULL, `status` text NOT NULL)",
    );
    for (const name of [...ACTIVE, ...RETIRED]) {
      db.exec(
        `INSERT INTO \`partner\` (\`name\`, \`is_supplier\`, \`status\`) VALUES ('${name}', 1, 'active')`,
      );
    }

    applyFile(db, "0061_supplier_catalog_cleanup.sql");

    const rows = db
      .prepare("select name, status from `partner` order by name")
      .all() as {
      name: string;
      status: string;
    }[];
    expect(
      rows
        .filter((row) => row.status === "inactive")
        .map((row) => row.name)
        .sort(),
    ).toEqual([...RETIRED].sort());
    expect(
      rows
        .filter((row) => row.status === "active")
        .map((row) => row.name)
        .sort(),
    ).toEqual([...ACTIVE].sort());
  });
});
