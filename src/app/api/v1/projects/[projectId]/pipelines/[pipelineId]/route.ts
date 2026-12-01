import { NextResponse } from "next/server";
import { getPipelineDetailWithLiveJobs } from "@/lib/services/dashboard";
import { API_ERROR_CODES } from "@/shared/errors";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; pipelineId: string }> },
): Promise<NextResponse> {
  const { projectId, pipelineId } = await context.params;
  const pid = Number.parseInt(projectId, 10);
  const plId = Number.parseInt(pipelineId, 10);
  if (!Number.isFinite(pid) || !Number.isFinite(plId)) {
    return NextResponse.json(
      { code: API_ERROR_CODES.VALIDATION_FAILED, message: "Invalid projectId or pipelineId" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const detail = await getPipelineDetailWithLiveJobs(pid, plId);
  if (!detail) {
    return NextResponse.json(
      { code: API_ERROR_CODES.NOT_FOUND, message: "Pipeline not found in active scope" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(detail, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
