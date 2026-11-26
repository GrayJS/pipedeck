import { NextResponse } from "next/server";
import { getAdminContext, verifySameOriginAndCsrf } from "@/lib/auth/admin";
import {
  MissingConfigKeyError,
  monitoringTestPayloadSchema,
  testMonitoringTargets,
} from "@/lib/services/monitoring";
import { API_ERROR_CODES } from "@/shared/errors";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const admin = await getAdminContext();
  if (!admin.isAdmin) {
    return NextResponse.json(
      { code: API_ERROR_CODES.FORBIDDEN, message: "Administrator privileges required" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const csrfOk = await verifySameOriginAndCsrf(request);
  if (!csrfOk) {
    return NextResponse.json(
      { code: API_ERROR_CODES.FORBIDDEN, message: "Invalid CSRF token or origin" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = monitoringTestPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { code: API_ERROR_CODES.VALIDATION_FAILED, message: "Invalid test payload" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const outcome = await testMonitoringTargets(parsed.data.targets, parsed.data.secretKey);
    return NextResponse.json(
      {
        ok: outcome.ok,
        discoveredCount: outcome.discoveredProjects.length,
        results: outcome.results,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    if (err instanceof MissingConfigKeyError) {
      return NextResponse.json(
        { code: API_ERROR_CODES.VALIDATION_FAILED, message: err.message },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { code: API_ERROR_CODES.SERVICE_UNAVAILABLE, message: "Failed to test GitLab targets" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
