import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import type { Env } from "../../platform/public.ts";
import {
  jsonResponse as json,
  readSession,
  resetCredentialPassword,
} from "../../platform/public.ts";
import { employee } from "../schema.ts";
import { readMe } from "./employee.ts";
import { DEV_SEED_PASSWORD } from "./dev-password.ts";
import { clearPasswordChangeRequired } from "./password.ts";
import { SEEDED_DEV_PHONES } from "./seed.ts";
import { signIn } from "./sign-in.ts";

const DEV_PHONE = "0901000003";

export async function openDevSession(
  env: Env,
  request: Request,
): Promise<Response> {
  if (env.DEV_AUTH_BYPASS !== "1") return json({ error: "not_dev" }, 404);
  const seedKey = env.DEV_SEED_KEY;
  if (!seedKey) return json({ error: "not_dev" }, 404);
  if (request.headers.get("x-seed-key") !== seedKey)
    return json({ error: "forbidden" }, 403);
  let phone: string | null = null;
  try {
    const body: unknown = await request.clone().json();
    if (body !== null && typeof body === "object" && "phone" in body) {
      if (typeof body.phone !== "string" || body.phone.trim() === "") {
        return json({ error: "bad_request" }, 400);
      }
      phone = body.phone.trim();
    }
  } catch {
    phone = null;
  }
  if (phone !== null && !SEEDED_DEV_PHONES.includes(phone))
    return json({ error: "forbidden" }, 403);
  const current = await readSession(env, request);
  if (phone === null) {
    if (current) return json({ ok: true }, 200);
    phone = DEV_PHONE;
  }
  const row = await drizzle(env.DB, { schema: { employee } })
    .select({ userId: employee.userId, status: employee.status })
    .from(employee)
    .where(eq(employee.phone, phone))
    .get();
  if (current && row && row.userId === current.userId) {
    const me = await readMe(env, request);
    return json({ ok: true, me: me.ok ? await me.json() : null }, 200);
  }
  if (!row) return json({ error: "dev_seed_missing" }, 409);
  if (row.status !== "active") return json({ error: "inactive_employee" }, 403);
  const origin = new URL(request.url).origin;
  const attempt = (password: string) =>
    signIn(
      env,
      new Request(`${origin}/api/auth/sign-in/phone-number`, {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body: JSON.stringify({ phoneNumber: phone, password }),
      }),
    );
  let signed = await attempt(DEV_SEED_PASSWORD);
  if (!signed.ok) {
    await resetCredentialPassword(env, {
      userId: row.userId,
      password: DEV_SEED_PASSWORD,
    });
    signed = await attempt(DEV_SEED_PASSWORD);
  }
  await clearPasswordChangeRequired(env, row.userId);
  if (!signed.ok) return json({ error: "dev_sign_in_failed" }, 500);
  const cookies = signed.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  const me = await readMe(
    env,
    new Request(`${origin}/api/access/me`, { headers: { cookie: cookies } }),
  );
  const meBody = me.ok ? await me.json() : null;
  const headers = new Headers({ "content-type": "application/json" });
  for (const cookie of signed.headers.getSetCookie())
    headers.append("set-cookie", cookie);
  return new Response(JSON.stringify({ ok: true, me: meBody }), {
    status: 200,
    headers,
  });
}
