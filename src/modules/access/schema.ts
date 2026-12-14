import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { user } from "../platform/public.ts";
import type { Outcome } from "./model/lockout.ts";
import type { EmployeeRole } from "./model/roles.ts";

export const employee = sqliteTable("employee", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  fullName: text("full_name"),
  email: text("email"),
  phone: text("phone").notNull().unique(),
  role: text("role").$type<EmployeeRole>().notNull(),
  mustChangePassword: integer("must_change_password", { mode: "boolean" })
    .notNull()
    .default(true),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => user.id),
  status: text("status").notNull().default("active"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const signInAttempt = sqliteTable(
  "sign_in_attempt",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    phone: text("phone").notNull(),
    employeeId: text("employee_id"),
    outcome: text("outcome").$type<Outcome>().notNull(),
    attemptedAt: integer("attempted_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [index("sign_in_attempt_phone_id").on(table.phone, table.id)],
);
