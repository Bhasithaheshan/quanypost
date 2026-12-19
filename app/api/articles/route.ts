import { NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { listArticles } from "@/lib/storage";

export async function GET() {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const articles = await listArticles();
    return NextResponse.json({ articles });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load article history.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
