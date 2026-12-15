import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { phoneNumber } from "better-auth/plugins/phone-number";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import type { Actor } from "../model/actor.ts";
import * as schema from "../schema.ts";
import {
  hashPassword,
  isPbkdf2Hash,
  verifyPassword,
  verifyPasswordHash,
} from "./password.ts";

export type Env = {
  DB: D1Database;
  MEDIA: R2Bucket;
  BETTER_AUTH_URL: string;
  BETTER_AUTH_SECRET: string;
  DEV_SEED_KEY?: string;
  DEV_AUTH_BYPASS?: string;
  MEDIA_RETENTION_DAYS?: string;
};

export const MIN_PASSWORD_LENGTH = 8;

function assertPasswordLength(password: string): void {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error("refusing a password shorter than 8 characters");
  }
}

function dbFor(env: Env) {
  return drizzle(env.DB, { schema });
}

export function sessionCookieAttributes(env: Pick<Env, "BETTER_AUTH_URL">) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env.BETTER_AUTH_URL.startsWith("https://"),
  };
}

function createAuth(env: Env) {
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    advanced: { defaultCookieAttributes: sessionCookieAttributes(env) },
    database: drizzleAdapter(dbFor(env), { provider: "sqlite", schema }),
    emailAndPassword: {
      enabled: true,
      password: {
        hash: (password) => hashPassword(password),
        verify: ({ hash, password }) => verifyPassword(hash, password),
      },
    },
    plugins: [phoneNumber({ sendOTP: async () => {} })],
  });
}

async function upgradeLegacyPasswordHash(
  env: Env,
  phoneNumber: string,
  password: string,
): Promise<void> {
  const db = dbFor(env);
  const row = await db
    .select({
      id: schema.account.id,
      password: schema.account.password,
    })
    .from(schema.account)
    .innerJoin(schema.user, eq(schema.account.userId, schema.user.id))
    .where(
      and(
        eq(schema.user.phoneNumber, phoneNumber),
        eq(schema.account.providerId, "credential"),
      ),
    )
    .get();
  if (!row?.password || isPbkdf2Hash(row.password)) return;
  const verification = await verifyPasswordHash(row.password, password);
  if (!verification.valid || !verification.needsRehash) return;
  const upgraded = await hashPassword(password);
  await db
    .update(schema.account)
    .set({ password: upgraded, updatedAt: new Date() })
    .where(
      and(
        eq(schema.account.id, row.id),
        eq(schema.account.password, row.password),
      ),
    );
}

export async function handleAuth(
  env: Env,
  request: Request,
): Promise<Response> {
  const isPhoneSignIn =
    request.method === "POST" &&
    new URL(request.url).pathname.endsWith("/api/auth/sign-in/phone-number");
  const signInBody = isPhoneSignIn
    ? request
        .clone()
        .json()
        .catch(() => null)
    : null;
  const response = await createAuth(env).handler(request);
  if (response.status === 200 && signInBody) {
    const parsed = (await signInBody) as {
      phoneNumber?: unknown;
      password?: unknown;
    } | null;
    if (
      typeof parsed?.phoneNumber === "string" &&
      typeof parsed.password === "string"
    ) {
      try {
        await upgradeLegacyPasswordHash(
          env,
          parsed.phoneNumber,
          parsed.password,
        );
      } catch {
        // A failed opportunistic upgrade must never turn a valid login into an error.
      }
    }
  }
  return response;
}

export async function readSession(
  env: Env,
  request: Request,
): Promise<Actor | null> {
  const session = await createAuth(env).api.getSession({
    headers: request.headers,
  });
  if (!session) return null;
  const user: {
    id: string;
    name: string;
    phoneNumber?: string | null | undefined;
  } = session.user;
  return { userId: user.id, phone: user.phoneNumber ?? null, name: user.name };
}

export async function createCredentialUser(
  env: Env,
  input: { name: string; email: string; password: string; phone: string },
): Promise<{ userId: string }> {
  assertPasswordLength(input.password);
  const signedUp = await createAuth(env).api.signUpEmail({
    body: { name: input.name, email: input.email, password: input.password },
  });
  const userId = signedUp.user.id;
  const db = dbFor(env);
  await db
    .update(schema.user)
    .set({ phoneNumber: input.phone, updatedAt: new Date() })
    .where(eq(schema.user.id, userId));
  const stored = await db
    .select({ phoneNumber: schema.user.phoneNumber })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .get();
  const credential = await db
    .select({ password: schema.account.password })
    .from(schema.account)
    .where(
      and(
        eq(schema.account.userId, userId),
        eq(schema.account.providerId, "credential"),
      ),
    )
    .get();
  if (stored?.phoneNumber !== input.phone || !credential?.password) {
    throw new Error(
      "createCredentialUser did not leave a phone number and a credential account",
    );
  }
  return { userId };
}

export async function revokeUserSessions(
  env: Env,
  userId: string,
): Promise<void> {
  await dbFor(env)
    .delete(schema.session)
    .where(eq(schema.session.userId, userId));
}

export async function resetCredentialPassword(
  env: Env,
  input: { userId: string; password: string },
): Promise<void> {
  assertPasswordLength(input.password);
  const db = dbFor(env);
  const credential = await db
    .select({ id: schema.account.id })
    .from(schema.account)
    .where(
      and(
        eq(schema.account.userId, input.userId),
        eq(schema.account.providerId, "credential"),
      ),
    )
    .get();
  if (!credential) {
    throw new Error("resetCredentialPassword found no credential account");
  }
  await db
    .update(schema.account)
    .set({
      password: await hashPassword(input.password),
      updatedAt: new Date(),
    })
    .where(eq(schema.account.id, credential.id));
}
