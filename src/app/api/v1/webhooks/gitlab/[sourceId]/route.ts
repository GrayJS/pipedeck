import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { ingestGitLabWebhook, MAX_WEBHOOK_BODY_BYTES } from "@/lib/services/webhook";
import { API_ERROR_CODES } from "@/shared/errors";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ sourceId: string }> },
): Promise<NextResponse> {
  const { sourceId } = await context.params;
  const contentLength = Number.parseInt(request.headers.get("content-length") ?? "0", 10);
  if (contentLength > MAX_WEBHOOK_BODY_BYTES) {
    return NextResponse.json(
      { code: API_ERROR_CODES.VALIDATION_FAILED, message: "Webhook payload too large" },
      { status: 413, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_WEBHOOK_BODY_BYTES) {
    return NextResponse.json(
      { code: API_ERROR_CODES.VALIDATION_FAILED, message: "Webhook payload too large" },
      { status: 413, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const outcome = ingestGitLabWebhook({
      sourceId,
      headers: request.headers,
      rawBody,
    });

    if (outcome.kind === "not_found") {
      return NextResponse.json(
        { code: API_ERROR_CODES.NOT_FOUND, message: "Webhook source not found" },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (outcome.kind === "unauthorized") {
      return NextResponse.json(
        { code: API_ERROR_CODES.UNAUTHORIZED, message: "Invalid webhook credential" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (outcome.kind === "out_of_scope") {
      return NextResponse.json(
        { accepted: false, reason: "project_out_of_scope" },
        { status: 202, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (outcome.kind === "unsupported_event") {
      return NextResponse.json(
        { accepted: false, reason: "unsupported_event" },
        { status: 202, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      {
        accepted: true,
        deduplicated: outcome.deduplicated,
        applied: outcome.applied,
        eventType: outcome.eventType,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    logger.error({ err, sourceId }, "Failed to process GitLab webhook");
    return NextResponse.json(
      {
        code: API_ERROR_CODES.SERVICE_UNAVAILABLE,
        message: "Webhook storage temporarily unavailable",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
