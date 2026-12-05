import { NextResponse } from "next/server";
import { createClient, getAuthUserId } from "@/lib/supabase/server";

export async function POST() {
  const supabase = await createClient();
  const userId = await getAuthUserId(supabase);

  if (!userId) {
    return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  }

  const { data, error } = await supabase.rpc("rotate_ingest_key");
  if (error) {
    console.error("Rotate ingest key error:", error.message);
    return NextResponse.json({ error: "키 재발급에 실패했습니다." }, { status: 500 });
  }

  return NextResponse.json({ ingest_key: data });
}
