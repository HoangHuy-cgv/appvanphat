import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import type { Env } from "../../platform/public.ts";
import {
  createCredentialUser,
  jsonResponse,
  reserveSeriesValues,
  resetCredentialPassword,
} from "../../platform/public.ts";
import { type Role } from "../model/roles.ts";
import { employee, signInAttempt } from "../schema.ts";
import { DEV_SEED_PASSWORD } from "./dev-password.ts";

const SEED_EMPLOYEES: readonly {
  code: string;
  name: string;
  fullName: string;
  phone: string;
  role: Role;
}[] = [
  {
    code: "NV-00001",
    name: "Hùng",
    fullName: "Trần Văn Hùng",
    phone: "0901000001",
    role: "warehouse",
  },
  {
    code: "NV-00002",
    name: "Lan",
    fullName: "Nguyễn Thị Lan",
    phone: "0901000002",
    role: "accountant",
  },
  {
    code: "NV-00003",
    name: "Bảo",
    fullName: "Lê Quốc Bảo",
    phone: "0901000003",
    role: "director",
  },
  {
    code: "NV-00004",
    name: "Hồng",
    fullName: "Đỗ Thị Hồng",
    phone: "0901000004",
    role: "sales",
  },
  {
    code: "NV-00005",
    name: "Nam",
    fullName: "Vũ Văn Nam",
    phone: "0901000005",
    role: "workshop_manager",
  },
];

export const SEEDED_DEV_PHONES: readonly string[] = SEED_EMPLOYEES.map(
  (seed) => seed.phone,
);

export async function seedEmployees(env: Env): Promise<Response> {
  const db = drizzle(env.DB, { schema: { employee, signInAttempt } });
  let created = 0;
  for (const seed of SEED_EMPLOYEES) {
    const existing = await db
      .select({
        id: employee.id,
        userId: employee.userId,
        name: employee.name,
        fullName: employee.fullName,
        mustChangePassword: employee.mustChangePassword,
      })
      .from(employee)
      .where(eq(employee.phone, seed.phone))
      .get();
    if (existing) {
      if (
        existing.name !== seed.name ||
        existing.fullName !== seed.fullName ||
        !existing.mustChangePassword
      ) {
        await resetCredentialPassword(env, {
          userId: existing.userId,
          password: DEV_SEED_PASSWORD,
        });
        await db
          .update(employee)
          .set({
            name: seed.name,
            fullName: seed.fullName,
            mustChangePassword: true,
          })
          .where(eq(employee.id, existing.id));
      }
      continue;
    }
    const { userId } = await createCredentialUser(env, {
      name: seed.name,
      email: `${seed.phone}@baobivanphat.invalid`,
      password: DEV_SEED_PASSWORD,
      phone: seed.phone,
    });
    await db.insert(employee).values({
      id: crypto.randomUUID(),
      code: seed.code,
      name: seed.name,
      fullName: seed.fullName,
      phone: seed.phone,
      role: seed.role,
      status: "active",
      mustChangePassword: true,
      createdAt: new Date(),
      userId,
    });
    created += 1;
  }
  await db.delete(signInAttempt).where(
    inArray(
      signInAttempt.phone,
      SEED_EMPLOYEES.map((seed) => seed.phone),
    ),
  );
  await reserveSeriesValues(env, {
    series: "NV",
    values: SEED_EMPLOYEES.map((_, index) => index + 1),
    requester: "seed:NV",
  });
  return jsonResponse({ created }, 200);
}
