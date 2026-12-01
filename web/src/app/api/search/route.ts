import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { generateNormalizedEmbedding } from "@/lib/gemini";
import type { HybridSearchHit, Reel } from "@/lib/types";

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

  const { data: hits, error } = await supabase.rpc("search_reels_hybrid", {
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

  const hitList = (hits as HybridSearchHit[]) ?? [];
  if (hitList.length === 0) {
    return NextResponse.json({ results: [] });
  }

  const ids = hitList.map((h) => h.id);
  const { data: rows } = await supabase
    .from("reels")
    .select("*")
    .in("id", ids)
    .or("canonical_url.is.null,canonical_url.neq.system://todo");

  const rowMap = new Map(((rows as Reel[]) ?? []).map((r) => [r.id, r]));
  const orderedReels = ids
    .map((id) => rowMap.get(id))
    .filter((r): r is Reel => Boolean(r));

  return NextResponse.json({ results: orderedReels });
}
