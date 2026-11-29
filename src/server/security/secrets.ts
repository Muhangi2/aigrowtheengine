import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { AppError } from "@/lib/errors";

/**
 * Encryption for stored credentials (AES-256-GCM).
 *
 *   CREDENTIALS_ENCRYPTION_KEY           base64 of 32 random bytes (current key)
 *   CREDENTIALS_ENCRYPTION_KEY_PREVIOUS  optional, the key before the last rotation
 *
 * Ciphertexts record the key version that produced them, so keys can be
 * rotated: add the new key as current, keep the old one as previous until
 * every credential has been re-saved.
 *
 * Each ciphertext is bound to its context (organisation, website, provider)
 * through GCM's additional authenticated data, so a ciphertext copied into
 * another tenant's row fails to decrypt.
 *
 * Secrets are decrypted only on the server, just before use, and never
 * returned to the browser, logged or stored in workflow step results.
 */

const ALGORITHM = "aes-256-gcm";
const FORMAT = "v1";

type KeyRing = { current: { version: number; key: Buffer }; previous?: { version: number; key: Buffer } };

function parseKey(name: string, value: string | undefined): Buffer | undefined {
  if (!value) return undefined;
  const key = Buffer.from(value, "base64");
  if (key.length !== 32) throw new AppError("SERVICE_UNAVAILABLE", `${name} must be 32 bytes, base64-encoded (openssl rand -base64 32)`);
  return key;
}

function keyRing(): KeyRing {
  const current = parseKey("CREDENTIALS_ENCRYPTION_KEY", process.env.CREDENTIALS_ENCRYPTION_KEY);
  if (!current) {
    throw new AppError("SERVICE_UNAVAILABLE", "Credential encryption isn't configured. Set CREDENTIALS_ENCRYPTION_KEY.");
  }
  const version = Number(process.env.CREDENTIALS_ENCRYPTION_KEY_VERSION ?? "1");
  const previous = parseKey("CREDENTIALS_ENCRYPTION_KEY_PREVIOUS", process.env.CREDENTIALS_ENCRYPTION_KEY_PREVIOUS);
  return { current: { version, key: current }, previous: previous ? { version: version - 1, key: previous } : undefined };
}

export function isEncryptionConfigured(): boolean {
  return Boolean(process.env.CREDENTIALS_ENCRYPTION_KEY);
}

/** Encrypts a JSON-serialisable secret. Returns the ciphertext and the key version used. */
export function encryptSecret(secret: unknown, context: string): { ciphertext: string; keyVersion: number } {
  const { current } = keyRing();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, current.key, iv);
  cipher.setAAD(Buffer.from(context, "utf8"));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(secret), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ciphertext: [FORMAT, iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join("."),
    keyVersion: current.version,
  };
}

export function decryptSecret<T>(ciphertext: string, keyVersion: number, context: string): T {
  const ring = keyRing();
  const entry = [ring.current, ring.previous].find((k) => k?.version === keyVersion);
  if (!entry) throw new AppError("SERVICE_UNAVAILABLE", `No encryption key for version ${keyVersion}. Was the key rotated without keeping the previous one?`);

  const [format, iv, tag, data] = ciphertext.split(".");
  if (format !== FORMAT || !iv || !tag || !data) throw new AppError("INTERNAL_ERROR", "Stored credential is malformed");
  try {
    const decipher = createDecipheriv(ALGORITHM, entry.key, Buffer.from(iv, "base64url"));
    decipher.setAAD(Buffer.from(context, "utf8"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    const plain = Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]);
    return JSON.parse(plain.toString("utf8")) as T;
  } catch {
    // Wrong key, tampered data, or a ciphertext moved to another row.
    throw new AppError("INTERNAL_ERROR", "Stored credential couldn't be decrypted");
  }
}

/** The context a credential's ciphertext is bound to. */
export const credentialContext = (organizationId: string, websiteId: string, provider: string) =>
  `credential:${organizationId}:${websiteId}:${provider}`;
