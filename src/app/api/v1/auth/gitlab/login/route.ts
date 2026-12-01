import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { isGitLabOAuthConfigured, OAUTH_STATE_COOKIE } from "@/lib/auth/oauth";
import { getConfig } from "@/lib/config";
import { API_ERROR_CODES } from "@/shared/errors";

export const dynamic = "force-dynamic";

export function GET(): NextResponse {
  const config = getConfig();
  if (!isGitLabOAuthConfigured()) {
    return NextResponse.json(
      {
        code: API_ERROR_CODES.SERVICE_UNAVAILABLE,
        message:
          "GitLab OAuth is not configured (set GITLAB_OAUTH_CLIENT_ID and GITLAB_OAUTH_CLIENT_SECRET)",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const state = crypto.randomBytes(24).toString("hex");
  const redirectUri = `${config.DASHBOARD_ORIGIN.replace(/\/+$/, "")}/api/v1/auth/gitlab/callback`;
  const authorizeUrl = new URL(`${config.GITLAB_BASE_URL.replace(/\/+$/, "")}/oauth/authorize`);
  authorizeUrl.searchParams.set("client_id", config.GITLAB_OAUTH_CLIENT_ID!);
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("scope", "api read_user");
  authorizeUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(authorizeUrl.toString());
  response.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.DASHBOARD_ORIGIN.startsWith("https://"),
    maxAge: 600,
    path: "/",
  });
  return response;
}
