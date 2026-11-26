import { NextResponse } from "next/server";
import { listUserActionAudit } from "@/lib/services/actions";

export const dynamic = "force-dynamic";

export function GET(): NextResponse {
  return NextResponse.json(
    { items: listUserActionAudit(1) },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
