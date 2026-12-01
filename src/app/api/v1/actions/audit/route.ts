import { NextResponse } from "next/server";
import { getCurrentOperator } from "@/lib/auth/oauth";
import { listUserActionAudit } from "@/lib/services/actions";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const operator = await getCurrentOperator();
  const items = listUserActionAudit(operator.userId ?? undefined);
  return NextResponse.json({ items }, { status: 200, headers: { "Cache-Control": "no-store" } });
}
