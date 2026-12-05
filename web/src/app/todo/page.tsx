import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient, getAuthUserId } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Reel } from "@/lib/types";
import { HeaderBar } from "@/components/HeaderBar";
import { TiptapEditor } from "@/components/TiptapEditor";
import { DetailSkeleton } from "@/components/PageSkeleton";

async function TodoLoader() {
  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("reels")
    .select("*")
    .eq("kind", "todo")
    .maybeSingle();

  let todoReel = existing as Reel | null;

  if (!todoReel) {
    const userId = await getAuthUserId(supabase);
    if (!userId) {
      redirect("/login");
    }

    const admin = createAdminClient();
    const { data: created, error } = await admin
      .from("reels")
      .insert({
        user_id: userId,
        kind: "todo",
        source_url: null,
        canonical_url: null,
        platform: "manual",
        status: "completed",
        title: "내 할 일",
        category: "기타",
        one_liner: "",
        content_md: "",
        is_user_edited: true,
      })
      .select("*")
      .single();

    if (error?.code === "23505") {
      const { data: raceExisting } = await supabase
        .from("reels")
        .select("*")
        .eq("kind", "todo")
        .single();
      todoReel = raceExisting as Reel;
    } else {
      todoReel = created as Reel;
    }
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
        hideTodoButton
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

      <Suspense fallback={<DetailSkeleton />}>
        <TodoLoader />
      </Suspense>
    </div>
  );
}
