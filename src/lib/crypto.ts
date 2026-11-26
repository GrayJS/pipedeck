import crypto from "node:crypto";
import fs from "node:fs";
import { getConfig } from "@/lib/config";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const VERSION_PREFIX = "v1:";

function deriveKeyFromMaterial(material: string): Buffer {
  return crypto.createHash("sha256").update(material, "utf8").digest();
}

export function loadConfigEncryptionKey(): Buffer | null {
  const config = getConfig();
  if (!config.DASHBOARD_CONFIG_KEY_FILE) {
    return null;
  }
  const raw = fs.readFileSync(config.DASHBOARD_CONFIG_KEY_FILE, "utf8").trim();
  if (!raw) {
    throw new Error("DASHBOARD_CONFIG_KEY_FILE is empty");
  }
  return deriveKeyFromMaterial(raw);
}

export function encryptSecret(plaintext: string, key: Buffer): string {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${VERSION_PREFIX}${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptSecret(payload: string, key: Buffer): string {
  if (!payload.startsWith(VERSION_PREFIX)) {
    throw new Error("Unsupported encrypted secret format");
  }
  const parts = payload.slice(VERSION_PREFIX.length).split(":");
  if (parts.length !== 3) {
    throw new Error("Malformed encrypted secret payload");
  }
  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(tagB64, "base64");
  const data = Buffer.from(dataB64, "base64");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return decrypted.toString("utf8");
}

export function loadFileSecretKey(): string | null {
  const config = getConfig();
  if (!config.GITLAB_SECRET_KEY_FILE) return null;
  const content = fs.readFileSync(config.GITLAB_SECRET_KEY_FILE, "utf8").trim();
  return content || null;
}
