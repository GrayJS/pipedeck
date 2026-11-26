import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { createActionPreview, previewRequestSchema } from "@/lib/services/actions";
import { API_ERROR_CODES } from "@/shared/errors";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const config = getConfig();
  const rawBody = await request.json().catch(() => null);
  const parsed = previewRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { code: API_ERROR_CODES.VALIDATION_FAILED, message: "Invalid preview request" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const preview = createActionPreview({
      userId: config.DEMO_MODE ? 1 : 1,
      username: config.DEMO_MODE ? "lin" : "operator",
      ...parsed.data,
    });
    return NextResponse.json(preview, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return NextResponse.json(
      {
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: err instanceof Error ? err.message : "Variable validation failed",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
