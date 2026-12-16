import { hashPassword as hashLegacyScrypt } from "better-auth/crypto";
import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

const legacyCalls = vi.hoisted(() => ({ verify: 0 }));

vi.mock("better-auth/crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("better-auth/crypto")>();
  return {
    ...actual,
    verifyPassword: (...args: Parameters<typeof actual.verifyPassword>) => {
      legacyCalls.verify += 1;
      return actual.verifyPassword(...args);
    },
  };
});

import { freshDatabase } from "../../../testing/db.ts";
import {
  createCredentialUser,
  handleAuth,
  resetCredentialPassword,
  type Env,
} from "./auth.ts";
import {
  hashPassword,
  isPbkdf2Hash,
  PBKDF2_ITERATIONS,
  verifyPasswordHash,
} from "./password.ts";

const PASSWORD = "correct horse battery";

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

function isolatedEnv(env: Env): Env {
  return { ...env, BETTER_AUTH_SECRET: `test-secret-${crypto.randomUUID()}` };
}

function postJson(body: unknown, headers: Record<string, string> = {}) {
  return {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  };
}

function readCredentialHash(db: DatabaseSync, userId: string): string {
  const row = db
    .prepare(
      "select password from account where user_id = ? and provider_id = 'credential'",
    )
    .get(userId) as { password: string } | undefined;
  if (!row) throw new Error("credential account not found");
  return row.password;
}

function rewriteCredentialHash(
  db: DatabaseSync,
  userId: string,
  hash: string,
): void {
  db.prepare(
    "update account set password = ? where user_id = ? and provider_id = 'credential'",
  ).run(hash, userId);
}

function insertEmployee(
  db: DatabaseSync,
  input: { userId: string; phone: string; role?: string },
): void {
  db.exec(
    "insert into employee (id, code, name, phone, role, must_change_password, user_id, status, created_at) values (" +
      `'employee-${input.userId}', 'NV-00001', 'Ke toan', '${input.phone}', '${input.role ?? "accountant"}', 0, '${input.userId}', 'active', 0)`,
  );
}

async function createAccount() {
  const fresh = freshDatabase("v3-password-");
  const env = isolatedEnv(fresh.env);
  const created = await createCredentialUser(env, {
    name: "Ke toan",
    email: "0901000002@baobivanphat.invalid",
    password: PASSWORD,
    phone: "0901000002",
  });
  insertEmployee(fresh.db, { userId: created.userId, phone: "0901000002" });
  return { ...fresh, env, userId: created.userId };
}

beforeEach(() => {
  legacyCalls.verify = 0;
});

describe("PBKDF2-SHA-256 password hashing", () => {
  it("produces a versioned PBKDF2 hash with a random 16-byte salt under the Workers cap", async () => {
    expect(PBKDF2_ITERATIONS).toBeLessThanOrEqual(100_000);
    const first = await hashPassword(PASSWORD);
    const second = await hashPassword(PASSWORD);
    expect(first).not.toBe(second);
    expect(isPbkdf2Hash(first)).toBe(true);
    const parts = first.split("$");
    expect(parts).toHaveLength(5);
    expect(parts[0]).toBe("pbkdf2-sha256");
    expect(parts[1]).toBe("1");
    expect(Number(parts[2])).toBeLessThanOrEqual(100_000);
    expect(parts[3]).toMatch(/^[0-9a-f]{32}$/);
    expect(parts[4]).toMatch(/^[0-9a-f]{64}$/);
    const saltA = parts[3];
    const saltB = second.split("$")[3];
    expect(saltA).not.toBe(saltB);
    expect(await verifyPasswordHash(first, PASSWORD)).toEqual({
      valid: true,
      needsRehash: false,
    });
  });

  it("rejects a wrong password and any malformed hash without throwing", async () => {
    const hash = await hashPassword(PASSWORD);
    expect(await verifyPasswordHash(hash, "wrong-password")).toEqual({
      valid: false,
      needsRehash: false,
    });
    const salt16 = "00".repeat(16);
    const key32 = "00".repeat(32);
    for (const malformed of [
      "",
      "not-a-hash",
      "pbkdf2-sha256$",
      "pbkdf2-sha256$1$100000$zz$zz",
      "pbkdf2-sha256$9$100000$" + salt16 + "$" + key32,
      "pbkdf2-sha256$1$200000$" + salt16 + "$" + key32,
      "pbkdf2-sha256$1$1$" + salt16 + "$" + key32,
      "pbkdf2-sha256$1$9999$" + salt16 + "$" + key32,
      "pbkdf2-sha256$1$100001$" + salt16 + "$" + key32,
      "pbkdf2-sha256$1$25000$" + "00".repeat(15) + "$" + key32,
      "pbkdf2-sha256$1$25000$" + "00".repeat(17) + "$" + key32,
      "pbkdf2-sha256$1$25000$" + salt16 + "$" + "00".repeat(31),
      "pbkdf2-sha256$1$25000$" + salt16 + "$" + "00".repeat(33),
      "salt:key",
      ":",
    ]) {
      expect(await verifyPasswordHash(malformed, PASSWORD)).toEqual({
        valid: false,
        needsRehash: false,
      });
    }
  });

  it("flags a valid PBKDF2 hash below the current iteration count for rehash", async () => {
    const salt = new Uint8Array(16).fill(7);
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(PASSWORD),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt,
        iterations: 10_000,
      },
      keyMaterial,
      256,
    );
    const hash = [
      "pbkdf2-sha256",
      "1",
      "10000",
      toHex(salt),
      toHex(new Uint8Array(bits)),
    ].join("$");
    expect(await verifyPasswordHash(hash, PASSWORD)).toEqual({
      valid: true,
      needsRehash: true,
    });
    expect(await verifyPasswordHash(hash, "wrong-password")).toEqual({
      valid: false,
      needsRehash: false,
    });
  });

  it("verifies a legacy scrypt hash and requests a rehash", async () => {
    const legacy = await hashLegacyScrypt(PASSWORD);
    expect(legacy).toMatch(/^[0-9a-f]+:[0-9a-f]+$/);
    expect(await verifyPasswordHash(legacy, PASSWORD)).toEqual({
      valid: true,
      needsRehash: true,
    });
    expect(await verifyPasswordHash(legacy, "wrong-password")).toEqual({
      valid: false,
      needsRehash: false,
    });
  });

  it("createCredentialUser and resetCredentialPassword persist PBKDF2 hashes", async () => {
    const { db, env, userId } = await createAccount();
    const createdHash = readCredentialHash(db, userId);
    expect(isPbkdf2Hash(createdHash)).toBe(true);
    expect((await verifyPasswordHash(createdHash, PASSWORD)).valid).toBe(true);

    await resetCredentialPassword(env, {
      userId,
      password: "new-password-9",
    });
    const resetHash = readCredentialHash(db, userId);
    expect(isPbkdf2Hash(resetHash)).toBe(true);
    expect(resetHash).not.toBe(createdHash);
    expect((await verifyPasswordHash(resetHash, "new-password-9")).valid).toBe(
      true,
    );
    expect((await verifyPasswordHash(resetHash, PASSWORD)).valid).toBe(false);
  });

  it("change-password stores a PBKDF2 hash and verifies a legacy old password", async () => {
    const { db, env, userId } = await createAccount();
    const legacyOld = await hashLegacyScrypt(PASSWORD);
    rewriteCredentialHash(db, userId, legacyOld);

    const signIn = await handleAuth(
      env,
      new Request(
        "http://localhost/api/auth/sign-in/phone-number",
        postJson({
          phoneNumber: "0901000002",
          password: PASSWORD,
        }),
      ),
    );
    // The existing legacy hash is upgraded on sign-in before change-password runs.
    expect(signIn.status).toBe(200);
    expect(isPbkdf2Hash(readCredentialHash(db, userId))).toBe(true);
    const cookie = signIn.headers.getSetCookie()[0]?.split(";")[0] ?? "";

    // Make the account legacy again to prove change-password still verifies it.
    rewriteCredentialHash(db, userId, legacyOld);
    const changed = await handleAuth(
      env,
      new Request("http://localhost/api/auth/change-password", {
        ...postJson(
          {
            currentPassword: PASSWORD,
            newPassword: "brand-new-pass-1",
          },
          { cookie },
        ),
      }),
    );
    expect(changed.status).toBe(200);
    const changedHash = readCredentialHash(db, userId);
    expect(isPbkdf2Hash(changedHash)).toBe(true);
    expect(
      (await verifyPasswordHash(changedHash, "brand-new-pass-1")).valid,
    ).toBe(true);
  });
});

describe("legacy scrypt sign-in fallback and transparent re-hash", () => {
  it("signs in a legacy scrypt account and upgrades its stored hash to PBKDF2", async () => {
    const { db, env, userId } = await createAccount();
    const legacy = await hashLegacyScrypt(PASSWORD);
    rewriteCredentialHash(db, userId, legacy);

    legacyCalls.verify = 0;
    const first = await handleAuth(
      env,
      new Request(
        "http://localhost/api/auth/sign-in/phone-number",
        postJson({
          phoneNumber: "0901000002",
          password: PASSWORD,
        }),
      ),
    );
    expect(first.status).toBe(200);
    expect(legacyCalls.verify).toBe(1);
    const upgraded = readCredentialHash(db, userId);
    expect(isPbkdf2Hash(upgraded)).toBe(true);
    expect(upgraded).not.toBe(legacy);
    expect((await verifyPasswordHash(upgraded, PASSWORD)).valid).toBe(true);

    const second = await handleAuth(
      env,
      new Request(
        "http://localhost/api/auth/sign-in/phone-number",
        postJson({
          phoneNumber: "0901000002",
          password: PASSWORD,
        }),
      ),
    );
    expect(second.status).toBe(200);
    expect(legacyCalls.verify).toBe(1);
    expect(readCredentialHash(db, userId)).toBe(upgraded);
  });

  it("upgrades a legacy hash after the isolate auth cache is warm", async () => {
    const { db, env, userId } = await createAccount();
    await handleAuth(env, new Request("http://localhost/api/auth/get-session"));
    const legacy = await hashLegacyScrypt(PASSWORD);
    rewriteCredentialHash(db, userId, legacy);

    const response = await handleAuth(
      env,
      new Request(
        "http://localhost/api/auth/sign-in/phone-number",
        postJson({
          phoneNumber: "0901000002",
          password: PASSWORD,
        }),
      ),
    );
    expect(response.status).toBe(200);
    const upgraded = readCredentialHash(db, userId);
    expect(isPbkdf2Hash(upgraded)).toBe(true);
    expect(upgraded).not.toBe(legacy);
  });

  it("rejects a wrong password against a legacy hash without overwriting it", async () => {
    const { db, env, userId } = await createAccount();
    const legacy = await hashLegacyScrypt(PASSWORD);
    rewriteCredentialHash(db, userId, legacy);

    const response = await handleAuth(
      env,
      new Request(
        "http://localhost/api/auth/sign-in/phone-number",
        postJson({
          phoneNumber: "0901000002",
          password: "wrong-password",
        }),
      ),
    );
    expect(response.status).toBe(401);
    expect(readCredentialHash(db, userId)).toBe(legacy);
  });

  it("rejects a wrong password against a PBKDF2 hash without overwriting it", async () => {
    const { db, env, userId } = await createAccount();
    const before = readCredentialHash(db, userId);
    expect(isPbkdf2Hash(before)).toBe(true);

    const response = await handleAuth(
      env,
      new Request(
        "http://localhost/api/auth/sign-in/phone-number",
        postJson({
          phoneNumber: "0901000002",
          password: "wrong-password",
        }),
      ),
    );
    expect(response.status).toBe(401);
    expect(readCredentialHash(db, userId)).toBe(before);
  });
});
