import { NextResponse, type NextRequest } from "next/server";
import { createClient, getAuthUserId } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyWorker } from "@/lib/worker";

const STALE_PROCESSING_MS = 5 * 60 * 1000;

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const supabase = await createClient();
  const userId = await getAuthUserId(supabase);

  if (!userId) {
    return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  }

  const { data: reel, error } = await supabase
    .from("reels")
    .select("id, source_url, status, processing_started_at")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !reel) {
    return NextResponse.json({ error: "메모를 찾을 수 없습니다." }, { status: 404 });
  }

  if (!reel.source_url) {
    return NextResponse.json(
      { error: "릴스 URL이 없는 일반 메모는 재분석할 수 없습니다." },
      { status: 400 }
    );
  }

  if (reel.status === "processing" && reel.processing_started_at) {
    const elapsed = Date.now() - new Date(reel.processing_started_at).getTime();
    if (elapsed < STALE_PROCESSING_MS) {
      return NextResponse.json(
        { error: "현재 분석이 진행 중입니다. 잠시 후 다시 시도해 주세요." },
        { status: 409 }
      );
    }
  }

  const admin = createAdminClient();
  const { data: locked, error: updateErr } = await admin
    .from("reels")
    .update({
      status: "pending",
      attempt_count: 0,
      error_code: null,
      error_message: null,
    })
    .eq("id", reel.id)
    .eq("user_id", userId)
    .eq("status", reel.status)
    .select("id")
    .maybeSingle();

  if (updateErr) {
    console.error("Retry status reset error:", updateErr.message);
    return NextResponse.json({ error: "상태 초기화에 실패했습니다." }, { status: 500 });
  }

  if (!locked) {
    return NextResponse.json(
      { error: "이미 재시도 요청이 처리 중입니다." },
      { status: 409 }
    );
  }

  await notifyWorker(reel.id);

  return NextResponse.json({ status: "accepted", reel_id: reel.id }, { status: 202 });
}
