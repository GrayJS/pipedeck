import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import { getConfig } from "@/lib/config";

export const ADMIN_CSRF_COOKIE = "pipedeck-admin-csrf";

export interface AdminContext {
  isAdmin: boolean;
  userId: string | null;
  source: "demo" | "local-dev" | "proxy" | "oauth" | "none";
}

export async function getAdminContext(): Promise<AdminContext> {
  const config = getConfig();
  if (config.DEMO_MODE) {
    return { isAdmin: true, userId: "demo-admin", source: "demo" };
  }

  const isLoopbackOrigin = (() => {
    try {
      const host = new URL(config.DASHBOARD_ORIGIN).hostname;
      return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
    } catch {
      return false;
    }
  })();

  if (
    (process.env.NODE_ENV !== "production" || isLoopbackOrigin) &&
    config.DASHBOARD_SETTINGS_ADMIN_IDS.length === 0
  ) {
    return { isAdmin: true, userId: "local-dev-admin", source: "local-dev" };
  }

  const headerStore = await headers();
  const proxyUser =
    headerStore.get("x-auth-request-user")?.trim() ||
    headerStore.get("x-forwarded-user")?.trim() ||
    null;

  if (proxyUser) {
    const allowed = config.DASHBOARD_SETTINGS_ADMIN_IDS.includes(proxyUser);
    return { isAdmin: allowed, userId: proxyUser, source: "proxy" };
  }

  const cookieStore = await cookies();
  const oauthUserId = cookieStore.get("pipedeck-oauth-uid")?.value?.trim() || null;
  if (oauthUserId) {
    const allowed = config.DASHBOARD_SETTINGS_ADMIN_IDS.includes(oauthUserId);
    return { isAdmin: allowed, userId: oauthUserId, source: "oauth" };
  }

  return { isAdmin: false, userId: null, source: "none" };
}

export async function getOrCreateAdminCsrfToken(): Promise<{ token: string; isNew: boolean }> {
  const cookieStore = await cookies();
  const existing = cookieStore.get(ADMIN_CSRF_COOKIE)?.value;
  if (existing && existing.length >= 32) {
    return { token: existing, isNew: false };
  }
  return { token: crypto.randomBytes(24).toString("hex"), isNew: true };
}

export async function verifySameOriginAndCsrf(request: Request): Promise<boolean> {
  const config = getConfig();
  const expectedOrigin = new URL(config.DASHBOARD_ORIGIN).origin;
  const originHeader = request.headers.get("origin");
  if (originHeader && originHeader !== expectedOrigin) {
    return false;
  }

  const cookieStore = await cookies();
  const cookieToken = cookieStore.get(ADMIN_CSRF_COOKIE)?.value;
  const headerToken = request.headers.get("x-csrf-token");
  if (!cookieToken || !headerToken) {
    return false;
  }

  const a = Buffer.from(cookieToken);
  const b = Buffer.from(headerToken);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
