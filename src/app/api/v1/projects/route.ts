import { NextResponse } from "next/server";
import { listOverviewProjects } from "@/lib/services/dashboard";

export const dynamic = "force-dynamic";

export function GET(request: Request): NextResponse {
  const url = new URL(request.url);
  const data = listOverviewProjects({
    q: url.searchParams.get("q") ?? undefined,
    group: url.searchParams.get("group") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
    page: Number(url.searchParams.get("page") ?? "1") || 1,
    pageSize: Number(url.searchParams.get("pageSize") ?? "50") || 50,
  });

  return NextResponse.json(data, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
