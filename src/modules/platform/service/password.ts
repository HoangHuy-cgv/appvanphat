import { verifyPassword as verifyLegacyScryptPassword } from "better-auth/crypto";

// Cloudflare Workers caps crypto.subtle PBKDF2 at 100,000 iterations; 25,000 keeps p99 under 8 ms CPU.
export const PBKDF2_ITERATIONS = 25_000;
export const PBKDF2_MIN_ITERATIONS = 10_000;
export const PBKDF2_MAX_ITERATIONS = 100_000;
export const PBKDF2_PREFIX = "pbkdf2-sha256";
const PBKDF2_VERSION = "1";
const SALT_BYTES = 16;
const KEY_BYTES = 32;

const encoder = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;

function toHex(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) {
    out += byte.toString(16).padStart(2, "0");
  }
  return out;
}

function fromHex(hex: string): Bytes | null {
  if (hex.length === 0 || hex.length % 2 !== 0) return null;
  if (!/^[0-9a-f]+$/i.test(hex)) return null;
  const bytes: Bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= left[index]! ^ right[index]!;
  }
  return diff === 0;
}

async function derivePbkdf2(
  password: string,
  salt: Bytes,
  iterations: number,
): Promise<Bytes> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password.normalize("NFKC")),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations,
    },
    keyMaterial,
    KEY_BYTES * 8,
  );
  return new Uint8Array(bits);
}

export function isPbkdf2Hash(hash: string): boolean {
  return hash.startsWith(`${PBKDF2_PREFIX}$`);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const derived = await derivePbkdf2(password, salt, PBKDF2_ITERATIONS);
  return [
    PBKDF2_PREFIX,
    PBKDF2_VERSION,
    String(PBKDF2_ITERATIONS),
    toHex(salt),
    toHex(derived),
  ].join("$");
}

type ParsedPbkdf2 = {
  iterations: number;
  salt: Bytes;
  key: Bytes;
};

function parsePbkdf2Hash(hash: string): ParsedPbkdf2 | null {
  const parts = hash.split("$");
  if (parts.length !== 5) return null;
  const [prefix, version, iterationsText, saltHex, keyHex] = parts;
  if (prefix !== PBKDF2_PREFIX || version !== PBKDF2_VERSION) return null;
  if (!/^[0-9]+$/.test(iterationsText ?? "")) return null;
  const iterations = Number(iterationsText);
  if (
    !Number.isSafeInteger(iterations) ||
    iterations < PBKDF2_MIN_ITERATIONS ||
    iterations > PBKDF2_MAX_ITERATIONS
  ) {
    return null;
  }
  const salt = fromHex(saltHex ?? "");
  const key = fromHex(keyHex ?? "");
  if (!salt || !key) return null;
  if (salt.length !== SALT_BYTES || key.length !== KEY_BYTES) return null;
  return { iterations, salt, key };
}

export type PasswordVerification = {
  valid: boolean;
  needsRehash: boolean;
};

export async function verifyPasswordHash(
  hash: string,
  password: string,
): Promise<PasswordVerification> {
  if (isPbkdf2Hash(hash)) {
    const parsed = parsePbkdf2Hash(hash);
    if (!parsed) return { valid: false, needsRehash: false };
    const derived = await derivePbkdf2(
      password,
      parsed.salt,
      parsed.iterations,
    );
    const valid = constantTimeEqual(derived, parsed.key);
    return {
      valid,
      needsRehash: valid && parsed.iterations < PBKDF2_ITERATIONS,
    };
  }
  if (!hash.includes(":") || hash.includes("$")) {
    return { valid: false, needsRehash: false };
  }
  try {
    const valid = await verifyLegacyScryptPassword({ hash, password });
    return { valid, needsRehash: valid };
  } catch {
    return { valid: false, needsRehash: false };
  }
}
