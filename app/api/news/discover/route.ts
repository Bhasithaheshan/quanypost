import { NextRequest, NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { discoverLatestNews } from "@/lib/news-discovery";
import { discoverNewsSchema } from "@/lib/validation";

export async function POST(request: NextRequest) {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = discoverNewsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid search query." },
      { status: 400 }
    );
  }

  try {
    const result = await discoverLatestNews({
      focusQuery: parsed.data.focusQuery,
      newsCategory: parsed.data.newsCategory,
      newsSubcategory: parsed.data.newsSubcategory,
    });
    return NextResponse.json({
      items: result.items,
      excludedCount: result.excludedCount,
      newsCategory: parsed.data.newsCategory,
      newsSubcategory: parsed.data.newsSubcategory,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to fetch latest news.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
