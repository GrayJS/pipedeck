import { NextResponse } from "next/server";
import { executeConfirmedAction, executeRequestSchema } from "@/lib/services/actions";
import { API_ERROR_CODES } from "@/shared/errors";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const rawBody = await request.json().catch(() => null);
  const parsed = executeRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { code: API_ERROR_CODES.VALIDATION_FAILED, message: "Missing confirmation token" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const outcome = executeConfirmedAction({
    userId: 1,
    confirmationToken: parsed.data.confirmationToken,
  });

  if (!outcome.ok) {
    return NextResponse.json(
      {
        code:
          outcome.code === "expired" ? API_ERROR_CODES.PREVIEW_EXPIRED : API_ERROR_CODES.FORBIDDEN,
        message: outcome.message,
      },
      { status: outcome.code === "expired" ? 409 : 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(outcome, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
