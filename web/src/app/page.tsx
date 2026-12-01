import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { normalizeCategories, type Reel } from "@/lib/types";
import { HomeFeedClient } from "@/components/HomeFeedClient";
import { HeaderBar } from "@/components/HeaderBar";
import { FeedSkeleton } from "@/components/PageSkeleton";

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

  const reels = (reelsData as Reel[]) ?? [];
  const feedKey = `${reels.length}:${reels[0]?.id ?? ""}:${reels[0]?.updated_at ?? ""}`;

  return (
    <HomeFeedClient
      key={feedKey}
      initialReels={reels}
      initialCategories={normalizeCategories(profileData?.categories)}
    />
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8F7F4]">
          <HeaderBar />
          <FeedSkeleton />
        </div>
      }
    >
      <HomeFeedLoader />
    </Suspense>
  );
}
