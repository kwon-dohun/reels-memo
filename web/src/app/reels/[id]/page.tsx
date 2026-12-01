import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { normalizeCategories, type Reel, type RelatedReelHit } from "@/lib/types";
import { HeaderBar } from "@/components/HeaderBar";
import { TiptapEditor } from "@/components/TiptapEditor";
import { RelatedReels } from "@/components/RelatedReels";

export const preferredRegion = "icn1";

async function ReelDetailLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: reel }, { data: related }, { data: profileData }] =
    await Promise.all([
      supabase.from("reels").select("*").eq("id", id).maybeSingle(),
      supabase.rpc("get_related_reels", {
        target_reel_id: id,
        min_similarity: 0.72,
        match_count: 3,
      }),
      supabase.from("profiles").select("categories").maybeSingle(),
    ]);

  if (!reel) {
    notFound();
  }

  return (
    <main className="max-w-3xl mx-auto px-4 pt-5">
      <TiptapEditor
        initialReel={reel as Reel}
        categories={normalizeCategories(profileData?.categories)}
      />
      <RelatedReels items={(related as RelatedReelHit[]) ?? []} />
    </main>
  );
}

export default function ReelDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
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
            메모 불러오는 중...
          </div>
        }
      >
        <ReelDetailLoader params={params} />
      </Suspense>
    </div>
  );
}
