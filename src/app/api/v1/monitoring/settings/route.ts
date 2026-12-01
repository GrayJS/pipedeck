import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import {
  ADMIN_CSRF_COOKIE,
  getAdminContext,
  getOrCreateAdminCsrfToken,
  verifySameOriginAndCsrf,
} from "@/lib/auth/admin";
import {
  getMonitoringSettingsView,
  MissingConfigKeyError,
  MonitoringConflictError,
  monitoringSavePayloadSchema,
  saveMonitoringSettings,
} from "@/lib/services/monitoring";
import { runSyncCycle } from "@/lib/services/sync";
import { API_ERROR_CODES } from "@/shared/errors";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const admin = await getAdminContext();
  if (!admin.isAdmin) {
    return NextResponse.json(
      { code: API_ERROR_CODES.FORBIDDEN, message: "Administrator privileges required" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { token, isNew } = await getOrCreateAdminCsrfToken();
  const view = getMonitoringSettingsView();

  const response = NextResponse.json(
    { ...view, csrfToken: token },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );

  if (isNew) {
    const isHttpsOrigin = getConfig().DASHBOARD_ORIGIN.startsWith("https://");
    response.cookies.set(ADMIN_CSRF_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttpsOrigin,
      path: "/",
    });
  }

  return response;
}

export async function PUT(request: Request): Promise<NextResponse> {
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
  const parsed = monitoringSavePayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Invalid monitoring settings payload",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const result = await saveMonitoringSettings({
      configVersion: parsed.data.configVersion,
      targets: parsed.data.targets,
      secretKey: parsed.data.secretKey,
    });

    if (!result.saved) {
      return NextResponse.json(
        {
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "One or more monitoring targets failed verification",
          results: result.results,
        },
        { status: 422, headers: { "Cache-Control": "no-store" } },
      );
    }

    void runSyncCycle("manual");

    return NextResponse.json(
      { saved: true, results: result.results, settings: result.view },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    if (err instanceof MonitoringConflictError) {
      return NextResponse.json(
        { code: API_ERROR_CODES.CONFLICT, message: err.message },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (err instanceof MissingConfigKeyError) {
      return NextResponse.json(
        { code: API_ERROR_CODES.VALIDATION_FAILED, message: err.message },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { code: API_ERROR_CODES.SERVICE_UNAVAILABLE, message: "Failed to save monitoring settings" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
