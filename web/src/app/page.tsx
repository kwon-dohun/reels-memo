import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { normalizeCategories, type Reel } from "@/lib/types";
import { HomeFeedClient } from "@/components/HomeFeedClient";

export const preferredRegion = "icn1";

async function HomeFeedLoader() {
  const supabase = await createClient();
  const [{ data: reelsData }, { data: profileData }] = await Promise.all([
    supabase
      .from("reels")
      .select("*")
      .or("canonical_url.is.null,canonical_url.neq.system://todo")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("profiles").select("categories").maybeSingle(),
  ]);

  return (
    <HomeFeedClient
      initialReels={(reelsData as Reel[]) ?? []}
      initialCategories={normalizeCategories(profileData?.categories)}
    />
  );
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
