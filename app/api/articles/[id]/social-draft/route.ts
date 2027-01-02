import { NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { generateSocialPostText } from "@/lib/gemini";
import { getArticle } from "@/lib/storage";
import { socialDraftSchema } from "@/lib/validation";

export const maxDuration = 30;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isCurrentRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const article = await getArticle(id);
  if (!article) {
    return NextResponse.json({ error: "Article not found." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = socialDraftSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid social platform." },
      { status: 400 }
    );
  }

  const text = await generateSocialPostText(article, parsed.data.platform, {
    angle: parsed.data.angle,
    includeUtm: parsed.data.includeUtm,
  });
  return NextResponse.json({
    text,
    platform: parsed.data.platform,
    angle: parsed.data.angle,
    includeUtm: parsed.data.includeUtm,
  });
}
