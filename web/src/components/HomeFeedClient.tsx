"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Film, Search, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { CATEGORIES, type HybridSearchHit, type Reel } from "@/lib/types";
import { HeaderBar } from "./HeaderBar";
import { ReelCard } from "./ReelCard";
import { BottomIngestBar } from "./BottomIngestBar";

type FilterKey = "전체" | "즐겨찾기" | (typeof CATEGORIES)[number];

export function HomeFeedClient({ initialReels }: { initialReels: Reel[] }) {
  const [reels, setReels] = useState<Reel[]>(initialReels);
  const [filter, setFilter] = useState<FilterKey>("전체");
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchHits, setSearchHits] = useState<HybridSearchHit[] | null>(null);

  const refreshReels = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from("reels")
      .select("*")
      .or("canonical_url.is.null,canonical_url.neq.system://todo")
      .order("created_at", { ascending: false })
      .limit(100);
    if (data) {
      setReels(data as Reel[]);
    }
  }, []);

  // pending / processing 상태 항목이 있으면 4초마다 자동 폴링
  const hasActiveJobs = useMemo(
    () =>
      reels.some(
        (r) => r.status === "pending" || r.status === "processing"
      ),
    [reels]
  );

  useEffect(() => {
    if (!hasActiveJobs) return;
    const interval = setInterval(() => {
      void refreshReels();
    }, 4000);
    return () => clearInterval(interval);
  }, [hasActiveJobs, refreshReels]);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setSearchHits(null);
      return;
    }
    setSearching(true);
    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q, matchCount: 20 }),
      });
      if (res.ok) {
        const data = await res.json();
        setSearchHits(data.results ?? []);
      }
    } finally {
      setSearching(false);
    }
  }

  function clearSearch() {
    setSearchQuery("");
    setSearchHits(null);
  }

  async function handleToggleFavorite(
    id: string,
    nextValue: boolean,
    version: number
  ) {
    setReels((prev) =>
      prev.map((r) => (r.id === id ? { ...r, is_favorite: nextValue } : r))
    );
    const res = await fetch(`/api/reels/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedVersion: version,
        is_favorite: nextValue,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.reel) {
        setReels((prev) => prev.map((r) => (r.id === id ? data.reel : r)));
      }
    } else {
      void refreshReels();
    }
  }

  const displayedReels = useMemo(() => {
    if (searchHits !== null) {
      const reelMap = new Map(reels.map((r) => [r.id, r]));
      return searchHits
        .map((hit) => reelMap.get(hit.id))
        .filter((r): r is Reel => Boolean(r));
    }

    if (filter === "전체") return reels;
    if (filter === "즐겨찾기") return reels.filter((r) => r.is_favorite);
    return reels.filter((r) => r.category === filter);
  }, [reels, filter, searchHits]);

  const filterChips: FilterKey[] = ["전체", "즐겨찾기", ...CATEGORIES];

  return (
    <div className="min-h-screen pb-24">
      <HeaderBar />

      <main className="max-w-3xl mx-auto px-4 pt-4 space-y-4">
        {/* 하이브리드 검색 바 */}
        <form onSubmit={handleSearch} className="relative">
          <Search className="w-4 h-4 text-[#6E6A61] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (!e.target.value.trim()) setSearchHits(null);
            }}
            placeholder="키워드 또는 의미로 메모 검색 (예: 릴스 자동화, 파스타 소스)..."
            className="w-full pl-10 pr-20 py-2.5 text-sm bg-white border border-[#E6E2D8] rounded-xl focus:outline-none focus:border-[#1F4E46]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={clearSearch}
              aria-label="검색 초기화"
              className="absolute right-14 top-1/2 -translate-y-1/2 p-1 text-[#6E6A61] hover:text-[#1C1B18] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="submit"
            disabled={searching}
            className="absolute right-2 top-1/2 -translate-y-1/2 px-2.5 py-1 text-xs font-medium rounded-lg bg-[#F1EFEA] hover:bg-[#E6E2D8] text-[#1C1B18] cursor-pointer"
          >
            {searching ? "..." : "검색"}
          </button>
        </form>

        {/* 무채색 카테고리 칩 */}
        {searchHits === null && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {filterChips.map((chip) => {
              const active = filter === chip;
              return (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setFilter(chip)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? "bg-[#1C1B18] text-[#F8F7F4]"
                      : "bg-white border border-[#E6E2D8] text-[#57534A] hover:bg-[#EDEAE2]"
                  }`}
                >
                  {chip}
                </button>
              );
            })}
          </div>
        )}

        {searchHits !== null && (
          <div className="flex items-center justify-between text-xs text-[#6E6A61] px-1">
            <span>하이브리드 검색 결과 {displayedReels.length}건</span>
            <button
              type="button"
              onClick={clearSearch}
              className="underline underline-offset-2 hover:text-[#1C1B18] cursor-pointer"
            >
              전체 목록으로
            </button>
          </div>
        )}

        {/* 메모 피드 */}
        {displayedReels.length === 0 ? (
          <div className="bg-white border border-[#E6E2D8] rounded-2xl p-10 text-center space-y-2">
            <div className="w-10 h-10 rounded-xl bg-[#F1EFEA] text-[#1C1B18] flex items-center justify-center mx-auto">
              <Film className="w-5 h-5" />
            </div>
            <p className="text-sm font-medium text-[#1C1B18]">
              {searchHits !== null
                ? "일치하는 메모가 없습니다."
                : "아직 저장된 메모가 없습니다."}
            </p>
            <p className="text-xs text-[#6E6A61]">
              아래 입력창에 인스타 릴스 URL을 붙여넣거나 빈 메모를 만들어 보세요.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {displayedReels.map((reel) => (
              <ReelCard
                key={reel.id}
                reel={reel}
                onRetried={() => void refreshReels()}
                onToggleFavorite={handleToggleFavorite}
              />
            ))}
          </div>
        )}
      </main>

      <BottomIngestBar onIngested={() => void refreshReels()} />
    </div>
  );
}
