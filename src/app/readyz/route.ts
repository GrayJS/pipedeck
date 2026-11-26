import { NextResponse } from "next/server";
import { checkDbHealth } from "@/lib/db";
import { getConfig } from "@/lib/config";

export const dynamic = "force-dynamic";

export function GET(): NextResponse {
  const dbOk = checkDbHealth();
  if (!dbOk) {
    return NextResponse.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const config = getConfig();
  return NextResponse.json(
    { status: "ready", mode: config.DEMO_MODE ? "demo" : "live" },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
