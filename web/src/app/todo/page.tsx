import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { Reel } from "@/lib/types";
import { HeaderBar } from "@/components/HeaderBar";
import { TiptapEditor } from "@/components/TiptapEditor";

export const preferredRegion = "icn1";

async function TodoLoader() {
  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("reels")
    .select("*")
    .eq("canonical_url", "system://todo")
    .maybeSingle();

  let todoReel = existing as Reel | null;

  if (!todoReel) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      redirect("/login");
    }

    const { data: created } = await supabase
      .from("reels")
      .insert({
        user_id: user.id,
        source_url: null,
        canonical_url: "system://todo",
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

    todoReel = created as Reel;
  }

  return (
    <main className="max-w-3xl mx-auto px-4 pt-5">
      <TiptapEditor initialReel={todoReel} isTodoMode />
    </main>
  );
}

export default function TodoPage() {
  return (
    <div className="min-h-screen pb-16">
      <HeaderBar
        rightSlot={
          <Link
            href="/"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg text-[#57534A] hover:text-[#1C1B18] hover:bg-[#EDEAE2]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            목록
          </Link>
        }
      />

      <Suspense
        fallback={
          <div className="max-w-3xl mx-auto px-4 pt-10 text-xs font-mono text-[#6E6A61]">
            할 일 불러오는 중...
          </div>
        }
      >
        <TodoLoader />
      </Suspense>
    </div>
  );
}
