import { NextResponse, type NextRequest } from "next/server";
import { createClient, getAuthUserId } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Reel } from "@/lib/types";

async function getOrCreateTodoReel(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string
): Promise<Reel> {
  const { data: existing } = await supabase
    .from("reels")
    .select("*")
    .eq("user_id", userId)
    .eq("kind", "todo")
    .maybeSingle();

  if (existing) {
    return existing as Reel;
  }

  const admin = createAdminClient();
  const { data: created, error } = await admin
    .from("reels")
    .insert({
      user_id: userId,
      kind: "todo",
      source_url: null,
      canonical_url: null,
      platform: "manual",
      status: "completed",
      title: "내 할 일",
      category: "기타",
      one_liner: "",
      content_md: "",
      is_user_edited: true,
    })
    .select("*")
    .single();

  if (error?.code === "23505") {
    const { data: raceExisting } = await supabase
      .from("reels")
      .select("*")
      .eq("user_id", userId)
      .eq("kind", "todo")
      .single();
    if (raceExisting) return raceExisting as Reel;
  }

  if (error || !created) {
    throw new Error(error?.message ?? "Failed to create todo memo");
  }

  return created as Reel;
}

export async function GET() {
  const supabase = await createClient();
  const userId = await getAuthUserId(supabase);

  if (!userId) {
    return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  }

  const reel = await getOrCreateTodoReel(supabase, userId);
  return NextResponse.json({ reel });
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const userId = await getAuthUserId(supabase);

  if (!userId) {
    return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  }

  let body: { text?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "잘못된 JSON 요청입니다." }, { status: 400 });
  }

  const rawText = body.text?.trim() ?? "";
  if (!rawText) {
    return NextResponse.json({ error: "추가할 내용을 선택해 주세요." }, { status: 400 });
  }

  // 여러 줄을 드래그한 경우 각 줄을 체크리스트 항목으로 정리
  const newLines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const cleaned = line
        .replace(/^[-*]\s*\[[ xX]\]\s*/, "")
        .replace(/^[-*]\s+/, "")
        .replace(/^\d+\.\s+/, "");
      return `- [ ] ${cleaned}`;
    })
    .join("\n");

  // 낙관적 락 충돌 시 최대 2회 재조회 후 병합
  for (let attempt = 0; attempt < 2; attempt++) {
    const todo = await getOrCreateTodoReel(supabase, userId);
    const currentMd = (todo.content_md ?? "")
      .replace(/^- \[[ xX]\] 릴스에서 실행할 항목을 드래그해 추가해 보세요\r?\n?/gm, "")
      .trimEnd();
    const nextMd = currentMd ? `${currentMd}\n${newLines}` : newLines;

    const { data: updated, error } = await supabase
      .from("reels")
      .update({
        content_md: nextMd,
        version: todo.version + 1,
        is_user_edited: true,
      })
      .eq("id", todo.id)
      .eq("user_id", userId)
      .eq("version", todo.version)
      .select("id, version")
      .maybeSingle();

    if (error) {
      console.error("Todo update error:", error.message);
      return NextResponse.json({ error: "할 일 추가에 실패했습니다." }, { status: 500 });
    }

    if (updated) {
      return NextResponse.json({ ok: true, id: updated.id });
    }
  }

  return NextResponse.json(
    { error: "할 일 목록이 다른 창에서 수정 중입니다. 다시 시도해 주세요." },
    { status: 409 }
  );
}
