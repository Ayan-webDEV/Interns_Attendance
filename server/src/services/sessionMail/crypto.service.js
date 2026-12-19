import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

/**
 * Reads and validates the configured 256-bit encryption key.
 *
 * IMPORTANT:
 * Keep SESSION_MAIL_ENCRYPTION_KEY unchanged after saving
 * encrypted API credentials.
 */
function getEncryptionKey() {
  const raw = String(process.env.SESSION_MAIL_ENCRYPTION_KEY || "").trim();

  if (!raw) {
    const error = new Error("SESSION_MAIL_ENCRYPTION_KEY is missing.");

    error.code = "SESSION_MAIL_ENCRYPTION_KEY_MISSING";

    throw error;
  }

  const key = Buffer.from(raw, "base64");

  if (key.length !== 32) {
    const error = new Error(
      "SESSION_MAIL_ENCRYPTION_KEY must decode to exactly 32 bytes.",
    );

    error.code = "SESSION_MAIL_ENCRYPTION_KEY_INVALID";

    throw error;
  }

  return key;
}

/**
 * Converts a Mongoose subdocument or plain object
 * into a regular JavaScript object.
 */
function normalizeEncryptedRecord(encrypted) {
  if (!encrypted || typeof encrypted !== "object") {
    return null;
  }

  if (typeof encrypted.toObject === "function") {
    return encrypted.toObject({
      getters: false,
      virtuals: false,
      depopulate: true,
      minimize: false,
    });
  }

  return encrypted;
}

/**
 * Validates a base64 encoded encrypted field.
 */
function decodeBase64Field(value, fieldName, expectedLength = null) {
  if (typeof value !== "string" || !value.trim()) {
    const error = new Error(
      `Encrypted credential field "${fieldName}" is missing.`,
    );

    error.code = "ENCRYPTED_CREDENTIAL_INCOMPLETE";

    throw error;
  }

  const buffer = Buffer.from(value, "base64");

  if (!buffer.length || buffer.toString("base64") !== value) {
    const error = new Error(
      `Encrypted credential field "${fieldName}" is invalid.`,
    );

    error.code = "ENCRYPTED_CREDENTIAL_INVALID";

    throw error;
  }

  if (expectedLength !== null && buffer.length !== expectedLength) {
    const error = new Error(
      `Encrypted credential field "${fieldName}" has an invalid length.`,
    );

    error.code = "ENCRYPTED_CREDENTIAL_INVALID";

    throw error;
  }

  return buffer;
}

/**
 * Encrypts a provider API key using AES-256-GCM.
 *
 * Stored fields:
 * ciphertext, iv, authTag, algorithm, keyVersion.
 */
export function encryptSecret(plainText) {
  const value = String(plainText ?? "").trim();

  if (!value) {
    const error = new Error("Cannot encrypt an empty API credential.");

    error.code = "EMPTY_API_CREDENTIAL";

    throw error;
  }

  const key = getEncryptionKey();
  const iv = randomBytes(IV_LENGTH);

  const cipher = createCipheriv(ALGORITHM, key, iv);

  const ciphertext = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);

  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    algorithm: ALGORITHM,
    keyVersion: 1,
  };
}

/**
 * Decrypts a previously encrypted provider API key.
 *
 * Accepts either:
 * - A plain JavaScript object.
 * - A Mongoose encryptedApiKey subdocument.
 */
export function decryptSecret(encrypted) {
  const record = normalizeEncryptedRecord(encrypted);

  if (!record) {
    const error = new Error(
      "Encrypted credential is missing or unavailable. Confirm that the query selected +encryptedApiKey.",
    );

    error.code = "ENCRYPTED_CREDENTIAL_MISSING";

    throw error;
  }

  if (record.algorithm && record.algorithm !== ALGORITHM) {
    const error = new Error(
      `Unsupported credential encryption algorithm: ${record.algorithm}`,
    );

    error.code = "UNSUPPORTED_ENCRYPTION_ALGORITHM";

    throw error;
  }

  const key = getEncryptionKey();

  const iv = decodeBase64Field(record.iv, "iv", IV_LENGTH);

  const authTag = decodeBase64Field(record.authTag, "authTag", AUTH_TAG_LENGTH);

  const ciphertext = decodeBase64Field(record.ciphertext, "ciphertext");

  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv);

    decipher.setAuthTag(authTag);

    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);

    const result = plaintext.toString("utf8");

    if (!result) {
      const error = new Error("Decrypted API credential is empty.");

      error.code = "EMPTY_DECRYPTED_CREDENTIAL";

      throw error;
    }

    return result;
  } catch (cause) {
    if (cause?.code === "EMPTY_DECRYPTED_CREDENTIAL") {
      throw cause;
    }

    const error = new Error(
      "Credential decryption failed. The stored credential may have been encrypted using a different SESSION_MAIL_ENCRYPTION_KEY.",
      { cause },
    );

    error.code = "CREDENTIAL_DECRYPTION_FAILED";

    throw error;
  }
}

/**
 * Produces a masked display value.
 * Never use this function to store an API key.
 */
export function maskSecret(value) {
  const secret = String(value || "");

  if (secret.length <= 8) {
    return "•".repeat(secret.length);
  }

  return (
    secret.slice(0, 4) +
    "•".repeat(Math.min(secret.length - 8, 24)) +
    secret.slice(-4)
  );
}
