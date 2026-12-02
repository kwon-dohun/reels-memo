import { NextResponse } from "next/server";
import { createClient, getAuthUserId } from "@/lib/supabase/server";
import { reclassifyMemosWithGemini } from "@/lib/gemini";
import { normalizeCategories } from "@/lib/types";

export async function POST() {
  const supabase = await createClient();
  const userId = await getAuthUserId(supabase);

  if (!userId) {
    return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  }

  const [{ data: profile }, { data: memos, error: memosErr }] = await Promise.all([
    supabase.from("profiles").select("categories").eq("id", userId).maybeSingle(),
    supabase
      .from("reels")
      .select("id, title, one_liner, tags, category")
      .eq("user_id", userId)
      .eq("status", "completed")
      .or("canonical_url.is.null,canonical_url.neq.system://todo")
      .order("created_at", { ascending: false })
      .limit(120),
  ]);

  if (memosErr) {
    return NextResponse.json(
      { error: "메모 목록 조회에 실패했습니다.", detail: memosErr.message },
      { status: 500 }
    );
  }

  const categories = normalizeCategories(profile?.categories);
  const targetMemos = memos ?? [];
  if (targetMemos.length === 0) {
    return NextResponse.json({ updatedCount: 0, totalCount: 0 });
  }

  let assignments: Map<string, string>;
  try {
    assignments = await reclassifyMemosWithGemini(targetMemos, categories);
  } catch (err) {
    return NextResponse.json(
      {
        error: "AI 재분류에 실패했습니다.",
        detail: err instanceof Error ? err.message : "unknown",
      },
      { status: 500 }
    );
  }

  // 변경된 카테고리별로 그룹핑해 일괄 UPDATE (쿼리 수 최소화)
  const groupedIds = new Map<string, string[]>();
  for (const memo of targetMemos) {
    const nextCat = assignments.get(memo.id);
    if (!nextCat || nextCat === memo.category) continue;
    const list = groupedIds.get(nextCat) ?? [];
    list.push(memo.id);
    groupedIds.set(nextCat, list);
  }

  let updatedCount = 0;
  for (const [nextCat, ids] of groupedIds.entries()) {
    const { error: updateErr } = await supabase
      .from("reels")
      .update({ category: nextCat })
      .eq("user_id", userId)
      .in("id", ids);

    if (!updateErr) {
      updatedCount += ids.length;
    }
  }

  return NextResponse.json({
    updatedCount,
    totalCount: targetMemos.length,
  });
}
