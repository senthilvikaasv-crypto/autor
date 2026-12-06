import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";

function getEncryptionKey(): Buffer {
  const secret =
    process.env.VAULT_ENCRYPTION_KEY ||
    "steward-dev-vault-key-change-in-production-32b";
  return crypto.createHash("sha256").update(secret).digest();
}

export function encryptJson<T>(data: T): {
  encryptedData: string;
  iv: string;
  authTag: string;
} {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const json = JSON.stringify(data);
  let encrypted = cipher.update(json, "utf8", "hex");
  encrypted += cipher.final("hex");
  const authTag = cipher.getAuthTag().toString("hex");

  return {
    encryptedData: encrypted,
    iv: iv.toString("hex"),
    authTag,
  };
}

export function decryptJson<T>(
  encryptedData: string,
  ivHex: string,
  authTagHex: string
): T {
  const key = getEncryptionKey();
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(encryptedData, "hex", "utf8");
  decrypted += decipher.final("utf8");
  return JSON.parse(decrypted) as T;
}

export function encryptString(value: string): string {
  const { encryptedData, iv, authTag } = encryptJson({ value });
  return `${iv}:${authTag}:${encryptedData}`;
}

export function decryptString(payload: string): string {
  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted string payload");
  }
  const [iv, authTag, encryptedData] = parts;
  const parsed = decryptJson<{ value: string }>(encryptedData, iv, authTag);
  return parsed.value;
}
