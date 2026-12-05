import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient, getAuthUserId } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeMediaUrl } from "@/lib/url";
import { notifyWorker } from "@/lib/worker";
import { type Category } from "@/lib/types";

const DAILY_INGEST_LIMIT = 30;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  let body: {
    url?: string;
    manual?: boolean;
    title?: string;
    category?: Category;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "잘못된 JSON 요청입니다." }, { status: 400 });
  }

  const ingestKey = request.headers.get("x-ingest-key")?.trim();
  const supabase = await createClient();
  let db: ReturnType<typeof createAdminClient> | typeof supabase = supabase;
  let userId: string | null = null;

  if (ingestKey) {
    if (!UUID_RE.test(ingestKey)) {
      return NextResponse.json({ error: "유효하지 않은 X-Ingest-Key입니다." }, { status: 401 });
    }
    const keyHash = createHash("sha256").update(ingestKey.toLowerCase()).digest("hex");
    const admin = createAdminClient();
    const { data: profile, error: profileErr } = await admin
      .from("profiles")
      .select("id")
      .eq("ingest_key_hash", keyHash)
      .maybeSingle();

    if (profileErr || !profile) {
      return NextResponse.json({ error: "인증되지 않은 X-Ingest-Key입니다." }, { status: 401 });
    }
    userId = profile.id;
    db = admin;
  } else {
    userId = await getAuthUserId(supabase);
    if (!userId) {
      return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
    }
  }

  // 1) 일반 빈 메모 직접 생성 (릴스 URL 없음)
  if (body.manual) {
    const category: Category = body.category?.trim() || "기타";
    const { data: manualReel, error: insertErr } = await db
      .from("reels")
      .insert({
        user_id: userId,
        kind: "memo",
        source_url: null,
        canonical_url: null,
        platform: "manual",
        status: "completed",
        title: body.title?.trim() || "새 메모",
        category,
        content_md: "",
        is_user_edited: true,
      })
      .select("*")
      .single();

    if (insertErr || !manualReel) {
      return NextResponse.json(
        { error: "메모 생성에 실패했습니다.", detail: insertErr?.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ status: "created", reel: manualReel }, { status: 201 });
  }

  // 2) 릴스/쇼츠 URL 수집
  const rawUrl = body.url?.trim();
  if (!rawUrl) {
    return NextResponse.json({ error: "url 필드가 필요합니다." }, { status: 400 });
  }

  let normalized;
  try {
    normalized = normalizeMediaUrl(rawUrl);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "유효하지 않은 URL입니다." },
      { status: 400 }
    );
  }

  // 중복 URL 확인 -> 기존 row 200 OK 반환
  const { data: existing } = await db
    .from("reels")
    .select("*")
    .eq("user_id", userId)
    .eq("canonical_url", normalized.canonicalUrl)
    .maybeSingle();

  if (existing) {
    return NextResponse.json({ status: "duplicate", reel: existing }, { status: 200 });
  }

  // 24시간 일일 한도(30건) 체크
  const sinceIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error: countErr } = await db
    .from("reels")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("kind", "memo")
    .not("source_url", "is", null)
    .gte("created_at", sinceIso);

  if (!countErr && (count ?? 0) >= DAILY_INGEST_LIMIT) {
    return NextResponse.json(
      { error: `24시간 수집 한도(${DAILY_INGEST_LIMIT}건)를 초과했습니다.` },
      { status: 429 }
    );
  }

  // 신규 pending row insert (영속 큐 기반: 워커가 DB 폴링으로 처리)
  const { data: inserted, error: insertErr } = await db
    .from("reels")
    .insert({
      user_id: userId,
      kind: "memo",
      source_url: rawUrl,
      canonical_url: normalized.canonicalUrl,
      platform: normalized.platform,
      status: "pending",
    })
    .select("*")
    .single();

  if (insertErr) {
    // 동시 요청으로 인한 Partial Unique Index 충돌 시 기존 row 반환
    if (insertErr.code === "23505") {
      const { data: raceExisting } = await db
        .from("reels")
        .select("*")
        .eq("user_id", userId)
        .eq("canonical_url", normalized.canonicalUrl)
        .maybeSingle();
      if (raceExisting) {
        return NextResponse.json({ status: "duplicate", reel: raceExisting }, { status: 200 });
      }
    }
    return NextResponse.json(
      { error: "메모 저장에 실패했습니다.", detail: insertErr.message },
      { status: 500 }
    );
  }

  // 워커 즉시 깨우기 (타임아웃/일시 장애여도 pending row는 영속 큐 폴러가 자동 처리)
  await notifyWorker(inserted.id);

  return NextResponse.json({ status: "accepted", reel: inserted }, { status: 202 });
}
