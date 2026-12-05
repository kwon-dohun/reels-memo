import { NextResponse, type NextRequest } from "next/server";
import { createClient, getAuthUserId } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { MAX_CATEGORIES, normalizeCategories } from "@/lib/types";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const userId = await getAuthUserId(supabase);

  if (!userId) {
    return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  }

  let body: { name?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "잘못된 JSON 요청입니다." }, { status: 400 });
  }

  const name = body.name?.trim() ?? "";
  if (!name || name.length > 20) {
    return NextResponse.json(
      { error: "카테고리 이름은 1~20자여야 합니다." },
      { status: 400 }
    );
  }

  const { data: profile, error: fetchErr } = await supabase
    .from("profiles")
    .select("categories")
    .eq("id", userId)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json(
      { error: "프로필 카테고리 조회에 실패했습니다. DB 마이그레이션을 확인해 주세요." },
      { status: 500 }
    );
  }

  const current = normalizeCategories(profile?.categories);
  if (current.includes(name)) {
    return NextResponse.json(
      { error: "이미 존재하는 카테고리입니다." },
      { status: 409 }
    );
  }

  if (current.length >= MAX_CATEGORIES) {
    return NextResponse.json(
      { error: `카테고리는 최대 ${MAX_CATEGORIES}개까지 추가할 수 있습니다.` },
      { status: 400 }
    );
  }

  // '기타'는 항상 맨 뒤에 유지
  const withoutEtc = current.filter((c) => c !== "기타");
  const next = [...withoutEtc, name, "기타"];

  const admin = createAdminClient();
  const { error: updateErr } = await admin
    .from("profiles")
    .update({ categories: next })
    .eq("id", userId);

  if (updateErr) {
    console.error("Category add error:", updateErr.message);
    return NextResponse.json({ error: "카테고리 추가에 실패했습니다." }, { status: 500 });
  }

  return NextResponse.json({ categories: next });
}

export async function DELETE(request: NextRequest) {
  const supabase = await createClient();
  const userId = await getAuthUserId(supabase);

  if (!userId) {
    return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  }

  let body: { name?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "잘못된 JSON 요청입니다." }, { status: 400 });
  }

  const name = body.name?.trim() ?? "";
  if (!name || name === "기타") {
    return NextResponse.json(
      { error: "'기타' 카테고리는 삭제할 수 없습니다." },
      { status: 400 }
    );
  }

  const { data: profile, error: fetchErr } = await supabase
    .from("profiles")
    .select("categories")
    .eq("id", userId)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json(
      { error: "프로필 카테고리 조회에 실패했습니다." },
      { status: 500 }
    );
  }

  const current = normalizeCategories(profile?.categories);
  const next = current.filter((c) => c !== name);
  if (!next.includes("기타")) next.push("기타");

  // 삭제된 카테고리에 속한 기존 메모들을 일괄 '기타'로 이동
  const { error: moveErr } = await supabase
    .from("reels")
    .update({ category: "기타" })
    .eq("user_id", userId)
    .eq("category", name);

  if (moveErr) {
    console.error("Category delete move error:", moveErr.message);
    return NextResponse.json(
      { error: "기존 메모 이동 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }

  const admin = createAdminClient();
  const { error: updateErr } = await admin
    .from("profiles")
    .update({ categories: next })
    .eq("id", userId);

  if (updateErr) {
    console.error("Category delete update error:", updateErr.message);
    return NextResponse.json({ error: "카테고리 삭제에 실패했습니다." }, { status: 500 });
  }

  return NextResponse.json({ categories: next });
}

export async function PATCH(request: NextRequest) {
  const supabase = await createClient();
  const userId = await getAuthUserId(supabase);

  if (!userId) {
    return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  }

  let body: { categories?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "잘못된 JSON 요청입니다." }, { status: 400 });
  }

  if (!Array.isArray(body.categories)) {
    return NextResponse.json({ error: "categories 배열이 필요합니다." }, { status: 400 });
  }

  const next = normalizeCategories(
    body.categories.map((c) => String(c ?? "").trim()).filter(Boolean)
  );

  const admin = createAdminClient();
  const { error: updateErr } = await admin
    .from("profiles")
    .update({ categories: next })
    .eq("id", userId);

  if (updateErr) {
    console.error("Category reorder error:", updateErr.message);
    return NextResponse.json({ error: "카테고리 순서 저장에 실패했습니다." }, { status: 500 });
  }

  return NextResponse.json({ categories: next });
}
