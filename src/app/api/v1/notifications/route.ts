import { NextResponse } from "next/server";
import { listNotifications } from "@/lib/services/notifications";

export const dynamic = "force-dynamic";

export function GET(request: Request): NextResponse {
  const url = new URL(request.url);
  const afterId = Number.parseInt(url.searchParams.get("afterId") ?? "0", 10) || 0;
  return NextResponse.json(listNotifications(afterId), {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
