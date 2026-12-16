import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { phoneNumber } from "better-auth/plugins/phone-number";
import { and, eq, relations } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import type { Actor } from "../model/actor.ts";
import * as schema from "../schema.ts";
import { hashPassword, verifyPasswordHash } from "./password.ts";

export type Env = {
  DB: D1Database;
  MEDIA: R2Bucket;
  BETTER_AUTH_URL: string;
  BETTER_AUTH_SECRET: string;
  DEV_SEED_KEY?: string;
  DEV_AUTH_BYPASS?: string;
  MEDIA_RETENTION_DAYS?: string;
  PRINT_PROFILE_JSON?: string;
};

export const MIN_PASSWORD_LENGTH = 8;

function assertPasswordLength(password: string): void {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error("refusing a password shorter than 8 characters");
  }
}

// Relations let the Drizzle adapter resolve session + user in one SQL query
// instead of two sequential selects, so a cookie-cache miss costs one auth
// query. No table or column changes.
const userRelations = relations(schema.user, ({ many }) => ({
  sessions: many(schema.session),
}));
const sessionRelations = relations(schema.session, ({ one }) => ({
  user: one(schema.user, {
    fields: [schema.session.userId],
    references: [schema.user.id],
  }),
}));
const authSchema = { ...schema, userRelations, sessionRelations };

function dbFor(env: Env) {
  return drizzle(env.DB, { schema: authSchema });
}

export function sessionCookieAttributes(env: Pick<Env, "BETTER_AUTH_URL">) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env.BETTER_AUTH_URL.startsWith("https://"),
  };
}

type LegacyVerification = { hash: string; password: string };

function createAuth(env: Env) {
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    advanced: {
      defaultCookieAttributes: sessionCookieAttributes(env),
      database: { joins: true },
    },
    database: drizzleAdapter(dbFor(env), {
      provider: "sqlite",
      schema: authSchema,
    }),
    // A 5-minute signed cookie cache keeps ordinary API reads off D1 auth;
    // Better Auth's sensitive session middleware still re-checks the database
    // for change-password and other sensitive flows.
    session: {
      cookieCache: { enabled: true, maxAge: 300, strategy: "compact" },
    },
    emailAndPassword: {
      enabled: true,
      password: {
        hash: (password) => hashPassword(password),
        verify: async ({ hash, password }) => {
          const result = await verifyPasswordHash(hash, password);
          if (result.valid && result.needsRehash) {
            try {
              await upgradeLegacyPasswordHash(env, { hash, password });
            } catch {
              // A failed opportunistic upgrade must never turn a valid login into an error.
            }
          }
          return result.valid;
        },
      },
    },
    plugins: [phoneNumber({ sendOTP: async () => {} })],
  });
}

type AuthInstance = ReturnType<typeof createAuth>;

// D1 bindings are bound per environment/request; keying by the binding keeps a
// cached auth instance from ever reusing another database's adapter.
const authByBinding = new WeakMap<D1Database, Map<string, AuthInstance>>();

function authFor(env: Env): AuthInstance {
  let byConfig = authByBinding.get(env.DB);
  if (byConfig === undefined) {
    byConfig = new Map();
    authByBinding.set(env.DB, byConfig);
  }
  const configKey = JSON.stringify([
    env.BETTER_AUTH_URL,
    env.BETTER_AUTH_SECRET,
  ]);
  let auth = byConfig.get(configKey);
  if (auth === undefined) {
    auth = createAuth(env);
    byConfig.set(configKey, auth);
  }
  return auth;
}

async function upgradeLegacyPasswordHash(
  env: Env,
  verification: LegacyVerification,
): Promise<void> {
  const upgraded = await hashPassword(verification.password);
  await dbFor(env)
    .update(schema.account)
    .set({ password: upgraded, updatedAt: new Date() })
    .where(
      and(
        eq(schema.account.providerId, "credential"),
        eq(schema.account.password, verification.hash),
      ),
    );
}

export async function handleAuth(
  env: Env,
  request: Request,
): Promise<Response> {
  return authFor(env).handler(request);
}

export async function readSession(
  env: Env,
  request: Request,
): Promise<Actor | null> {
  const session = await authFor(env).api.getSession({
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
  const signedUp = await authFor(env).api.signUpEmail({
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
