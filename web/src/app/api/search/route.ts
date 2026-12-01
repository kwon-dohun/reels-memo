import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { generateNormalizedEmbedding } from "@/lib/gemini";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  }

  let body: { query?: string; matchCount?: number };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "잘못된 JSON 요청입니다." }, { status: 400 });
  }

  const query = body.query?.trim() ?? "";
  if (!query) {
    return NextResponse.json({ results: [] });
  }

  let embedding: number[] | null = null;
  try {
    embedding = await generateNormalizedEmbedding(query);
  } catch (err) {
    console.error("Search embedding error (falling back to trgm only):", err);
  }

  const { data, error } = await supabase.rpc("search_reels_hybrid", {
    query_text: query,
    query_embedding: embedding,
    match_count: body.matchCount ?? 20,
    rrf_k: 60,
  });

  if (error) {
    return NextResponse.json(
      { error: "검색 중 오류가 발생했습니다.", detail: error.message },
      { status: 500 }
    );
  }

  return NextResponse.json({ results: data ?? [] });
}
