import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "ai-beyond-ai-tools-publisher",
    timestamp: new Date().toISOString(),
  });
}
