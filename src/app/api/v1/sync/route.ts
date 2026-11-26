import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { getSyncOverview, runSyncCycle } from "@/lib/services/sync";
import { API_ERROR_CODES } from "@/shared/errors";

export const dynamic = "force-dynamic";

const globalForManualSync = globalThis as typeof globalThis & {
  __pipedeckLastManualSyncAt?: number;
};

export function GET(): NextResponse {
  return NextResponse.json(getSyncOverview(), {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request): Promise<NextResponse> {
  const config = getConfig();
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(config.DASHBOARD_ORIGIN).origin) {
    return NextResponse.json(
      { code: API_ERROR_CODES.FORBIDDEN, message: "Cross-origin sync request rejected" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const now = Date.now();
  const last = globalForManualSync.__pipedeckLastManualSyncAt ?? 0;
  if (now - last < 60_000) {
    return NextResponse.json(
      { code: API_ERROR_CODES.RATE_LIMITED, message: "Manual sync is limited to once per minute" },
      { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" } },
    );
  }
  globalForManualSync.__pipedeckLastManualSyncAt = now;

  if (config.DEMO_MODE) {
    return NextResponse.json(
      { accepted: true, taskId: "demo-sync", mode: "demo" },
      { status: 202, headers: { "Cache-Control": "no-store" } },
    );
  }

  void runSyncCycle("manual");
  return NextResponse.json(
    { accepted: true, scheduledAt: new Date(now).toISOString() },
    { status: 202, headers: { "Cache-Control": "no-store" } },
  );
}
