import { NextResponse } from "next/server";
import { OAUTH_SESSION_COOKIE, OAUTH_UID_COOKIE } from "@/lib/auth/oauth";

export const dynamic = "force-dynamic";

export function POST(): NextResponse {
  const response = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(OAUTH_SESSION_COOKIE, "", { maxAge: 0, path: "/" });
  response.cookies.set(OAUTH_UID_COOKIE, "", { maxAge: 0, path: "/" });
  return response;
}
