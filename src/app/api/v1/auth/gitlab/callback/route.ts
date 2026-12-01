import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  isGitLabOAuthConfigured,
  OAUTH_SESSION_COOKIE,
  OAUTH_STATE_COOKIE,
  OAUTH_UID_COOKIE,
  sealOAuthSession,
} from "@/lib/auth/oauth";
import { getConfig } from "@/lib/config";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  const config = getConfig();
  const baseDashboardUrl = config.DASHBOARD_ORIGIN.replace(/\/+$/, "");
  if (!isGitLabOAuthConfigured()) {
    return NextResponse.redirect(`${baseDashboardUrl}/?authError=oauth_not_configured`);
  }

  const url = new URL(request.url);
  const code = url.searchParams.get("code")?.trim();
  const state = url.searchParams.get("state")?.trim();
  const cookieStore = await cookies();
  const expectedState = cookieStore.get(OAUTH_STATE_COOKIE)?.value;

  const stateValid =
    Boolean(code && state && expectedState) &&
    Buffer.byteLength(state!) === Buffer.byteLength(expectedState!) &&
    crypto.timingSafeEqual(Buffer.from(state!), Buffer.from(expectedState!));

  if (!stateValid) {
    return NextResponse.redirect(`${baseDashboardUrl}/?authError=invalid_state`);
  }

  try {
    const gitlabBase = config.GITLAB_BASE_URL.replace(/\/+$/, "");
    const redirectUri = `${baseDashboardUrl}/api/v1/auth/gitlab/callback`;
    const tokenRes = await fetch(`${gitlabBase}/oauth/token`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        client_id: config.GITLAB_OAUTH_CLIENT_ID,
        client_secret: config.GITLAB_OAUTH_CLIENT_SECRET,
        code,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
      }),
    });

    if (!tokenRes.ok) {
      logger.warn({ status: tokenRes.status }, "GitLab OAuth token exchange failed");
      return NextResponse.redirect(`${baseDashboardUrl}/?authError=token_exchange_failed`);
    }

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!tokenData.access_token) {
      return NextResponse.redirect(`${baseDashboardUrl}/?authError=missing_token`);
    }

    const userRes = await fetch(`${gitlabBase}/api/v4/user`, {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: "application/json",
      },
    });

    if (!userRes.ok) {
      logger.warn({ status: userRes.status }, "GitLab OAuth user profile lookup failed");
      return NextResponse.redirect(`${baseDashboardUrl}/?authError=user_fetch_failed`);
    }

    const user = (await userRes.json()) as {
      id: number;
      username: string;
      name?: string;
    };

    const ttlSeconds =
      typeof tokenData.expires_in === "number" && tokenData.expires_in > 0
        ? Math.min(tokenData.expires_in, 60 * 60 * 12)
        : 60 * 60 * 8;

    const sealed = sealOAuthSession({
      userId: user.id,
      username: user.username,
      name: user.name || user.username,
      accessToken: tokenData.access_token,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });

    const isHttps = config.DASHBOARD_ORIGIN.startsWith("https://");
    const response = NextResponse.redirect(`${baseDashboardUrl}/`);
    response.cookies.set(OAUTH_STATE_COOKIE, "", { maxAge: 0, path: "/" });
    response.cookies.set(OAUTH_SESSION_COOKIE, sealed, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      maxAge: ttlSeconds,
      path: "/",
    });
    response.cookies.set(OAUTH_UID_COOKIE, String(user.id), {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      maxAge: ttlSeconds,
      path: "/",
    });
    return response;
  } catch (err) {
    logger.error({ err }, "GitLab OAuth callback failed");
    return NextResponse.redirect(`${baseDashboardUrl}/?authError=callback_error`);
  }
}
