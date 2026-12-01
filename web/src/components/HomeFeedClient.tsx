"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Film, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { MAX_CATEGORIES, type Reel } from "@/lib/types";
import { HeaderBar } from "./HeaderBar";
import { ReelCard } from "./ReelCard";
import { BottomIngestBar } from "./BottomIngestBar";

type FilterKey = string;

interface HomeFeedClientProps {
  initialReels: Reel[];
  initialCategories: string[];
}

export function HomeFeedClient({
  initialReels,
  initialCategories,
}: HomeFeedClientProps) {
  const [reels, setReels] = useState<Reel[]>(initialReels);
  const [categories, setCategories] = useState<string[]>(initialCategories);
  const [filter, setFilter] = useState<FilterKey>("전체");
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<Reel[] | null>(null);

  const [editingCats, setEditingCats] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [catSaving, setCatSaving] = useState(false);
  const [catError, setCatError] = useState<string | null>(null);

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
    }, 2500);
    return () => clearInterval(interval);
  }, [hasActiveJobs, refreshReels]);

  // 인스타 단축어 실행 후 앱으로 돌아왔을 때 목록 자동 갱신
  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState === "visible") {
        void refreshReels();
      }
    }
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [refreshReels]);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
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
        setSearchResults((data.results as Reel[]) ?? []);
      }
    } finally {
      setSearching(false);
    }
  }

  function clearSearch() {
    setSearchQuery("");
    setSearchResults(null);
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

  async function handleTogglePin(
    id: string,
    nextValue: boolean,
    version: number
  ) {
    setReels((prev) =>
      prev.map((r) => (r.id === id ? { ...r, is_pinned: nextValue } : r))
    );
    const res = await fetch(`/api/reels/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedVersion: version,
        is_pinned: nextValue,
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

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newCatName.trim();
    if (!trimmed || catSaving) return;
    setCatSaving(true);
    setCatError(null);
    try {
      const res = await fetch("/api/profile/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCatError(data.error || "추가에 실패했습니다.");
        return;
      }
      setCategories(data.categories);
      setNewCatName("");
    } finally {
      setCatSaving(false);
    }
  }

  async function handleMoveCategory(index: number, direction: -1 | 1) {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= categories.length || catSaving) return;

    const next = [...categories];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);

    setCategories(next);
    setCatError(null);
    setCatSaving(true);
    try {
      const res = await fetch("/api/profile/categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categories: next }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCatError(data.error || "순서 변경에 실패했습니다.");
        setCategories(categories);
        return;
      }
      setCategories(data.categories);
    } finally {
      setCatSaving(false);
    }
  }

  async function handleDeleteCategory(name: string) {
    if (name === "기타" || catSaving) return;
    if (
      !window.confirm(
        `'${name}' 카테고리를 삭제할까요? 기존 메모들은 '기타'로 이동됩니다.`
      )
    ) {
      return;
    }
    setCatSaving(true);
    setCatError(null);
    try {
      const res = await fetch("/api/profile/categories", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCatError(data.error || "삭제에 실패했습니다.");
        return;
      }
      setCategories(data.categories);
      setReels((prev) =>
        prev.map((r) => (r.category === name ? { ...r, category: "기타" } : r))
      );
      if (filter === name) {
        setFilter("전체");
      }
    } finally {
      setCatSaving(false);
    }
  }

  const displayedReels = useMemo(() => {
    if (searchResults !== null) {
      return searchResults;
    }

    const filtered =
      filter === "전체"
        ? reels
        : filter === "즐겨찾기"
          ? reels.filter((r) => r.is_favorite)
          : reels.filter((r) => r.category === filter);

    return [...filtered].sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned));
  }, [reels, filter, searchResults]);

  const filterChips: FilterKey[] = ["전체", "즐겨찾기", ...categories];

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
              if (!e.target.value.trim()) setSearchResults(null);
            }}
            placeholder="키워드 또는 의미로 메모 검색 (예: 릴스 자동화, 파스타 소스)..."
            className="w-full pl-10 pr-20 py-2.5 text-base sm:text-sm bg-white border border-[#E6E2D8] rounded-xl focus:outline-none focus:border-[#1F4E46] transition-colors"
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

        {/* 무채색 동적 카테고리 칩 + 추가/관리 */}
        {searchResults === null && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {filterChips.map((chip) => {
                const active = filter === chip;
                const canDelete =
                  editingCats &&
                  chip !== "전체" &&
                  chip !== "즐겨찾기" &&
                  chip !== "기타";
                return (
                  <div key={chip} className="inline-flex items-center shrink-0">
                    <button
                      type="button"
                      onClick={() => setFilter(chip)}
                      className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        canDelete ? "rounded-l-full" : "rounded-full"
                      } ${
                        active
                          ? "bg-[#1C1B18] text-[#F8F7F4]"
                          : "bg-white border border-[#E6E2D8] text-[#57534A] hover:bg-[#EDEAE2]"
                      }`}
                    >
                      {chip}
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteCategory(chip)}
                        aria-label={`${chip} 삭제`}
                        className="px-1.5 py-1.5 rounded-r-full bg-white border border-l-0 border-[#E6E2D8] text-[#6E6A61] hover:text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setEditingCats((prev) => !prev);
                  setCatError(null);
                }}
                title="카테고리 추가·삭제"
                className={`px-2.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer ${
                  editingCats
                    ? "bg-[#1F4E46] text-white"
                    : "bg-white border border-dashed border-[#C9C3B5] text-[#57534A] hover:bg-[#EDEAE2]"
                }`}
              >
                {editingCats ? (
                  <>
                    <SlidersHorizontal className="w-3 h-3" />
                    완료
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    카테고리
                  </>
                )}
              </button>
            </div>

            {editingCats && (
              <div className="bg-white border border-[#E6E2D8] rounded-xl p-3 space-y-2.5">
                <form
                  onSubmit={handleAddCategory}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    maxLength={20}
                    placeholder={`새 카테고리 추가 (${categories.length}/${MAX_CATEGORIES})`}
                    className="flex-1 px-3 py-1.5 text-base sm:text-xs bg-[#F8F7F4] border border-[#E6E2D8] rounded-lg focus:outline-none focus:border-[#1F4E46]"
                  />
                  <button
                    type="submit"
                    disabled={
                      catSaving ||
                      !newCatName.trim() ||
                      categories.length >= MAX_CATEGORIES
                    }
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#1F4E46] text-white hover:bg-[#183E37] disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    추가
                  </button>
                </form>

                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#F1EFEA]">
                  {categories.map((cat, idx) => (
                    <div
                      key={cat}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F8F7F4] border border-[#E6E2D8] text-xs text-[#1C1B18]"
                    >
                      <button
                        type="button"
                        onClick={() => void handleMoveCategory(idx, -1)}
                        disabled={idx === 0 || catSaving}
                        aria-label={`${cat} 왼쪽으로 이동`}
                        className="p-0.5 text-[#6E6A61] hover:text-[#1C1B18] disabled:opacity-25 cursor-pointer"
                      >
                        <ArrowLeft className="w-3 h-3" />
                      </button>
                      <span className="font-medium px-0.5">{cat}</span>
                      <button
                        type="button"
                        onClick={() => void handleMoveCategory(idx, 1)}
                        disabled={idx === categories.length - 1 || catSaving}
                        aria-label={`${cat} 오른쪽으로 이동`}
                        className="p-0.5 text-[#6E6A61] hover:text-[#1C1B18] disabled:opacity-25 cursor-pointer"
                      >
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>

                {catError && (
                  <p className="text-[11px] text-red-700">{catError}</p>
                )}
              </div>
            )}
          </div>
        )}

        {searchResults !== null && (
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
              {searchResults !== null
                ? "일치하는 메모가 없습니다."
                : "아직 저장된 메모가 없습니다."}
            </p>
            <p className="text-xs text-[#6E6A61]">
              아래 입력창에 인스타 릴스 URL을 붙여넣거나 빈 메모를 만들어 보세요.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {displayedReels.map((reel) => (
              <ReelCard
                key={reel.id}
                reel={reel}
                onRetried={() => void refreshReels()}
                onToggleFavorite={handleToggleFavorite}
                onTogglePin={handleTogglePin}
              />
            ))}
          </div>
        )}
      </main>

      <BottomIngestBar onIngested={() => void refreshReels()} />
    </div>
  );
}
