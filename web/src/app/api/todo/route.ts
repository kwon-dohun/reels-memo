import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { Reel } from "@/lib/types";

export const TODO_CANONICAL_URL = "system://todo";

async function getOrCreateTodoReel(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string
): Promise<Reel> {
  const { data: existing } = await supabase
    .from("reels")
    .select("*")
    .eq("user_id", userId)
    .eq("canonical_url", TODO_CANONICAL_URL)
    .maybeSingle();

  if (existing) {
    return existing as Reel;
  }

  const { data: created, error } = await supabase
    .from("reels")
    .insert({
      user_id: userId,
      source_url: null,
      canonical_url: TODO_CANONICAL_URL,
      platform: "manual",
      status: "completed",
      title: "내 할 일",
      category: "기타",
      one_liner: "릴스에서 뽑아온 나만의 실행 체크리스트",
      content_md: "- [ ] 릴스에서 실행할 항목을 드래그해 추가해 보세요",
      is_user_edited: true,
    })
    .select("*")
    .single();

  if (error || !created) {
    throw new Error(error?.message ?? "Failed to create todo memo");
  }

  return created as Reel;
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  }

  const reel = await getOrCreateTodoReel(supabase, user.id);
  return NextResponse.json({ reel });
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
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

  const todo = await getOrCreateTodoReel(supabase, user.id);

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

  const currentMd = (todo.content_md ?? "").trimEnd();
  const nextMd = currentMd ? `${currentMd}\n${newLines}` : newLines;

  const { data: updated, error } = await supabase
    .from("reels")
    .update({
      content_md: nextMd,
      version: todo.version + 1,
      is_user_edited: true,
    })
    .eq("id", todo.id)
    .eq("user_id", user.id)
    .select("id, version")
    .single();

  if (error || !updated) {
    return NextResponse.json(
      { error: "할 일 추가에 실패했습니다.", detail: error?.message },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, id: updated.id });
}
