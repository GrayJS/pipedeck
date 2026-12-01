import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { executeConfirmedAction, executeRequestSchema } from "@/lib/services/actions";
import { API_ERROR_CODES } from "@/shared/errors";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const config = getConfig();
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(config.DASHBOARD_ORIGIN).origin) {
    return NextResponse.json(
      { code: API_ERROR_CODES.FORBIDDEN, message: "Cross-origin action request rejected" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = executeRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { code: API_ERROR_CODES.VALIDATION_FAILED, message: "Missing confirmation token" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const outcome = await executeConfirmedAction({
    userId: 1,
    confirmationToken: parsed.data.confirmationToken,
  });

  if (!outcome.ok) {
    const status = outcome.code === "expired" ? 409 : outcome.code === "forbidden" ? 403 : 502;
    const code =
      outcome.code === "expired"
        ? API_ERROR_CODES.PREVIEW_EXPIRED
        : outcome.code === "forbidden"
          ? API_ERROR_CODES.FORBIDDEN
          : API_ERROR_CODES.SERVICE_UNAVAILABLE;
    return NextResponse.json(
      {
        code,
        message: outcome.message,
        audit: outcome.audit,
      },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(outcome, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
