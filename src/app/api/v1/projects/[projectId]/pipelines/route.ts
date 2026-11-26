import { NextResponse } from "next/server";
import { listProjectPipelineHistory } from "@/lib/services/dashboard";
import { API_ERROR_CODES } from "@/shared/errors";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ projectId: string }> },
): Promise<NextResponse> {
  const { projectId } = await context.params;
  const numericProjectId = Number.parseInt(projectId, 10);
  if (!Number.isFinite(numericProjectId)) {
    return NextResponse.json(
      { code: API_ERROR_CODES.VALIDATION_FAILED, message: "Invalid projectId" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const url = new URL(request.url);
  const data = listProjectPipelineHistory(numericProjectId, {
    ref: url.searchParams.get("ref") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
    page: Number(url.searchParams.get("page") ?? "1") || 1,
    pageSize: Number(url.searchParams.get("pageSize") ?? "50") || 50,
  });

  if (!data) {
    return NextResponse.json(
      { code: API_ERROR_CODES.NOT_FOUND, message: "Project not found in active scope" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(data, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
