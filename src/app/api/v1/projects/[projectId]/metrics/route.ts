import { NextResponse } from "next/server";
import { getProjectMetricsWithBackfill } from "@/lib/services/metrics";
import { API_ERROR_CODES } from "@/shared/errors";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ projectId: string }> },
): Promise<NextResponse> {
  const { projectId } = await context.params;
  const pid = Number.parseInt(projectId, 10);
  if (!Number.isFinite(pid)) {
    return NextResponse.json(
      { code: API_ERROR_CODES.VALIDATION_FAILED, message: "Invalid projectId" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const url = new URL(request.url);
  const rawDays = Number.parseInt(url.searchParams.get("days") ?? "7", 10);
  const days: 7 | 30 | 90 = rawDays === 90 ? 90 : rawDays === 30 ? 30 : 7;
  const ref = url.searchParams.get("ref") ?? "all";

  const metrics = await getProjectMetricsWithBackfill(pid, days, ref);
  if (!metrics) {
    return NextResponse.json(
      { code: API_ERROR_CODES.NOT_FOUND, message: "Project not found in active scope" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(metrics, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
