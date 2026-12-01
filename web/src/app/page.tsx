import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Reel } from "@/lib/types";
import { HomeFeedClient } from "@/components/HomeFeedClient";

async function HomeFeedLoader() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data } = await supabase
    .from("reels")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  return <HomeFeedClient initialReels={(data as Reel[]) ?? []} />;
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center text-xs font-mono text-[#6E6A61]">
          불러오는 중...
        </div>
      }
    >
      <HomeFeedLoader />
    </Suspense>
  );
}
