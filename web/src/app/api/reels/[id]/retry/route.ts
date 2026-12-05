import { NextResponse, type NextRequest } from "next/server";
import { createClient, getAuthUserId } from "@/lib/supabase/server";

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

  const { data: locked, error: updateErr } = await supabase
    .from("reels")
    .update({
      status: "pending",
      error_code: null,
      error_message: null,
    })
    .eq("id", reel.id)
    .eq("user_id", userId)
    .eq("status", reel.status)
    .select("id")
    .maybeSingle();

  if (updateErr) {
    return NextResponse.json(
      { error: "상태 초기화에 실패했습니다.", detail: updateErr.message },
      { status: 500 }
    );
  }

  if (!locked) {
    return NextResponse.json(
      { error: "이미 재시도 요청이 처리 중입니다." },
      { status: 409 }
    );
  }

  const workerUrl = process.env.WORKER_URL?.replace(/\/+$/, "");
  const workerSecret = process.env.WORKER_SECRET;
  if (!workerUrl || !workerSecret) {
    await supabase
      .from("reels")
      .update({
        status: "failed",
        error_code: "UNKNOWN",
        error_message: "WORKER_URL 또는 WORKER_SECRET 환경변수가 설정되지 않았습니다.",
      })
      .eq("id", reel.id)
      .eq("user_id", userId);

    return NextResponse.json(
      { error: "WORKER_URL 또는 WORKER_SECRET 환경변수가 설정되지 않았습니다." },
      { status: 500 }
    );
  }

  try {
    const workerRes = await fetch(`${workerUrl}/process`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Worker-Secret": workerSecret,
      },
      body: JSON.stringify({ reel_id: reel.id }),
      signal: AbortSignal.timeout(5000),
    });

    if (!workerRes.ok) {
      const errText = await workerRes.text().catch(() => "");
      await supabase
        .from("reels")
        .update({
          status: "failed",
          error_code: "WORKER_INTERRUPTED",
          error_message: `워커 응답 오류 (${workerRes.status}): ${errText.slice(0, 200)}`,
        })
        .eq("id", reel.id)
        .eq("user_id", userId);

      return NextResponse.json(
        { error: "워커 재실행 요청에 실패했습니다." },
        { status: 502 }
      );
    }
  } catch (err) {
    await supabase
      .from("reels")
      .update({
        status: "failed",
        error_code: "WORKER_INTERRUPTED",
        error_message: `워커 연결 실패: ${err instanceof Error ? err.message : "timeout"}`,
      })
      .eq("id", reel.id)
      .eq("user_id", userId);

    return NextResponse.json(
      { error: "워커 서버에 연결할 수 없습니다." },
      { status: 502 }
    );
  }

  return NextResponse.json({ status: "accepted", reel_id: reel.id }, { status: 202 });
}
