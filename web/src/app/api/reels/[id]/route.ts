import { after, NextResponse, type NextRequest } from "next/server";
import { createClient, getAuthUserId } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildEmbeddingInput, generateNormalizedEmbedding } from "@/lib/gemini";
import { type Category } from "@/lib/types";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const supabase = await createClient();
  const userId = await getAuthUserId(supabase);

  if (!userId) {
    return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  }

  let body: {
    expectedVersion?: number;
    forceOverwrite?: boolean;
    title?: string;
    category?: Category;
    one_liner?: string;
    content_md?: string;
    tags?: string[];
    is_favorite?: boolean;
    is_pinned?: boolean;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "잘못된 JSON 요청입니다." }, { status: 400 });
  }

  const { data: current, error: fetchErr } = await supabase
    .from("reels")
    .select("id, title, category, one_liner, content_md, tags, is_favorite, is_user_edited, version")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (fetchErr || !current) {
    return NextResponse.json({ error: "메모를 찾을 수 없습니다." }, { status: 404 });
  }

  const expectedVersion = body.forceOverwrite
    ? current.version
    : body.expectedVersion;

  if (typeof expectedVersion !== "number") {
    return NextResponse.json({ error: "expectedVersion이 필요합니다." }, { status: 400 });
  }

  const nextCategory = body.category?.trim() || current.category;

  const isContentEdit =
    body.title !== undefined ||
    body.one_liner !== undefined ||
    body.content_md !== undefined ||
    body.tags !== undefined ||
    body.category !== undefined;

  const updateFields: Record<string, unknown> = {
    version: expectedVersion + 1,
  };
  if (body.title !== undefined) updateFields.title = body.title;
  if (body.category !== undefined) updateFields.category = nextCategory;
  if (body.one_liner !== undefined) updateFields.one_liner = body.one_liner;
  if (body.content_md !== undefined) updateFields.content_md = body.content_md;
  if (body.tags !== undefined) updateFields.tags = body.tags;
  if (body.is_favorite !== undefined) updateFields.is_favorite = body.is_favorite;
  if (body.is_pinned !== undefined) updateFields.is_pinned = body.is_pinned;
  if (isContentEdit) updateFields.is_user_edited = true;

  const { data: updated, error: updateErr } = await supabase
    .from("reels")
    .update(updateFields)
    .eq("id", id)
    .eq("user_id", userId)
    .eq("version", expectedVersion)
    .select("*")
    .maybeSingle();

  if (updateErr) {
    console.error("Reel PATCH error:", updateErr.message);
    return NextResponse.json({ error: "저장에 실패했습니다." }, { status: 500 });
  }

  if (!updated) {
    return NextResponse.json(
      { error: "CONFLICT", message: "다른 기기에서 먼저 수정되었습니다." },
      { status: 409 }
    );
  }

  // 알고리즘 2: title/tags 변경 또는 content_md 길이 20% 이상 변동 시에만 비동기 재임베딩
  const titleChanged = body.title !== undefined && body.title !== current.title;
  const tagsChanged =
    body.tags !== undefined &&
    JSON.stringify(body.tags) !== JSON.stringify(current.tags);
  const oldLen = (current.content_md ?? "").length;
  const newLen = (updated.content_md ?? "").length;
  const bodyChangedSignificantly =
    body.content_md !== undefined &&
    (oldLen === 0
      ? newLen > 20
      : Math.abs(newLen - oldLen) / oldLen >= 0.2);

  if (titleChanged || tagsChanged || bodyChangedSignificantly) {
    after(async () => {
      try {
        const embedInput = buildEmbeddingInput({
          category: updated.category,
          title: updated.title,
          one_liner: updated.one_liner,
          content_md: updated.content_md,
          tags: updated.tags,
        });
        const embedding = await generateNormalizedEmbedding(embedInput);
        if (embedding) {
          const admin = createAdminClient();
          await admin
            .from("reels")
            .update({ embedding })
            .eq("id", updated.id)
            .eq("user_id", userId);
        }
      } catch (err) {
        console.error("Background re-embedding failed:", err);
      }
    });
  }

  return NextResponse.json({ reel: updated });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const supabase = await createClient();
  const userId = await getAuthUserId(supabase);

  if (!userId) {
    return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  }

  const { error } = await supabase
    .from("reels")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);

  if (error) {
    console.error("Reel DELETE error:", error.message);
    return NextResponse.json({ error: "삭제에 실패했습니다." }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
