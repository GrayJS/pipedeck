import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import { getConfig } from "@/lib/config";
import { decryptSecret, encryptSecret, loadConfigEncryptionKey } from "@/lib/crypto";

export const OAUTH_SESSION_COOKIE = "pipedeck-oauth-session";
export const OAUTH_UID_COOKIE = "pipedeck-oauth-uid";
export const OAUTH_STATE_COOKIE = "pipedeck-oauth-state";

export interface OAuthSessionPayload {
  userId: number;
  username: string;
  name: string;
  accessToken: string;
  expiresAt: number;
}

export interface OperatorIdentity {
  authenticated: boolean;
  userId: number | null;
  username: string | null;
  name: string | null;
  accessToken: string | null;
  source: "demo" | "oauth" | "proxy" | "none";
}

const globalForSessionKey = globalThis as typeof globalThis & {
  __pipedeckEphemeralSessionKey?: Buffer;
};

function getSessionKey(): Buffer {
  const configured = loadConfigEncryptionKey();
  if (configured) return configured;
  const config = getConfig();
  if (config.GITLAB_OAUTH_CLIENT_SECRET) {
    return crypto
      .createHash("sha256")
      .update(`pipedeck-oauth:${config.GITLAB_OAUTH_CLIENT_SECRET}`, "utf8")
      .digest();
  }
  if (!globalForSessionKey.__pipedeckEphemeralSessionKey) {
    globalForSessionKey.__pipedeckEphemeralSessionKey = crypto.randomBytes(32);
  }
  return globalForSessionKey.__pipedeckEphemeralSessionKey;
}

export function isGitLabOAuthConfigured(): boolean {
  const config = getConfig();
  return Boolean(config.GITLAB_OAUTH_CLIENT_ID && config.GITLAB_OAUTH_CLIENT_SECRET);
}

export function sealOAuthSession(payload: OAuthSessionPayload): string {
  return encryptSecret(JSON.stringify(payload), getSessionKey());
}

export function unsealOAuthSession(sealed: string): OAuthSessionPayload | null {
  try {
    const raw = decryptSecret(sealed, getSessionKey());
    const parsed = JSON.parse(raw) as Partial<OAuthSessionPayload>;
    if (
      typeof parsed.userId !== "number" ||
      typeof parsed.username !== "string" ||
      typeof parsed.accessToken !== "string" ||
      typeof parsed.expiresAt !== "number"
    ) {
      return null;
    }
    if (parsed.expiresAt <= Date.now()) {
      return null;
    }
    return {
      userId: parsed.userId,
      username: parsed.username,
      name: typeof parsed.name === "string" ? parsed.name : parsed.username,
      accessToken: parsed.accessToken,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

function stableNumericIdFromUsername(username: string): number {
  const digest = crypto.createHash("sha256").update(username, "utf8").digest();
  return (digest.readUInt32BE(0) % 900_000) + 100_000;
}

export async function getCurrentOperator(): Promise<OperatorIdentity> {
  const config = getConfig();
  if (config.DEMO_MODE) {
    return {
      authenticated: true,
      userId: 1,
      username: "lin",
      name: "lin",
      accessToken: null,
      source: "demo",
    };
  }

  const cookieStore = await cookies();
  const sealed = cookieStore.get(OAUTH_SESSION_COOKIE)?.value;
  if (sealed) {
    const session = unsealOAuthSession(sealed);
    if (session) {
      return {
        authenticated: true,
        userId: session.userId,
        username: session.username,
        name: session.name,
        accessToken: session.accessToken,
        source: "oauth",
      };
    }
  }

  const headerStore = await headers();
  const proxyUser =
    headerStore.get("x-auth-request-user")?.trim() ||
    headerStore.get("x-forwarded-user")?.trim() ||
    null;
  if (proxyUser) {
    return {
      authenticated: true,
      userId: stableNumericIdFromUsername(proxyUser),
      username: proxyUser,
      name: proxyUser,
      accessToken: null,
      source: "proxy",
    };
  }

  return {
    authenticated: false,
    userId: null,
    username: null,
    name: null,
    accessToken: null,
    source: "none",
  };
}
