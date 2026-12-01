import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  }

  const { data, error } = await supabase.rpc("rotate_ingest_key");
  if (error) {
    return NextResponse.json(
      { error: "키 재발급에 실패했습니다.", detail: error.message },
      { status: 500 }
    );
  }

  return NextResponse.json({ ingest_key: data });
}
