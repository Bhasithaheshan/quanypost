import { NextResponse } from "next/server";
import {
  isAuthConfigured,
  isAuthEnforced,
  isCurrentRequestAuthenticated,
} from "@/lib/auth";

export async function GET() {
  const authenticated = await isCurrentRequestAuthenticated();
  return NextResponse.json({
    authenticated,
    authConfigured: isAuthConfigured(),
    authEnforced: isAuthEnforced(),
  });
}
