import { NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { getSystemStatus } from "@/lib/status";

export async function GET() {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const status = await getSystemStatus(authenticated);
  return NextResponse.json(status);
}
