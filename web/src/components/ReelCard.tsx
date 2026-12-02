"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertCircle, Loader2, Pin, RotateCw, Star, Trash2 } from "lucide-react";
import type { Reel } from "@/lib/types";

interface ReelCardProps {
  reel: Reel;
  onRetried?: () => void;
  onToggleFavorite?: (id: string, nextValue: boolean, version: number) => void;
  onTogglePin?: (id: string, nextValue: boolean, version: number) => void;
}

export function ReelCard({
  reel,
  onRetried,
  onToggleFavorite,
  onTogglePin,
}: ReelCardProps) {
  const [retrying, setRetrying] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleRetry(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (retrying || deleting) return;
    setRetrying(true);
    try {
      const res = await fetch(`/api/reels/${reel.id}/retry`, {
        method: "POST",
      });
      if (res.ok) {
        onRetried?.();
      }
    } finally {
      setRetrying(false);
    }
  }

  async function handleDelete(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (deleting || retrying) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/reels/${reel.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        onRetried?.();
      }
    } finally {
      setDeleting(false);
    }
  }

  const isPending = reel.status === "pending" || reel.status === "processing";
  const isFailed = reel.status === "failed";

  const dateLabel = new Date(reel.created_at).toLocaleDateString("ko-KR", {
    month: "short",
    day: "numeric",
  });

  if (isPending) {
    return (
      <div className="bg-white border border-[#E6E2D8] rounded-xl p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#EEF4F2] text-[#1F4E46] flex items-center justify-center shrink-0">
            <Loader2 className="w-4 h-4 animate-spin" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-[#1C1B18]">
              {reel.status === "pending" ? "분석 대기 중..." : "릴스 AI 분석 중..."}
            </p>
            <p className="text-xs font-mono text-[#6E6A61] truncate">
              {reel.canonical_url ?? reel.source_url}
            </p>
          </div>
        </div>
        <span className="text-[11px] font-mono text-[#1F4E46] shrink-0">
          10~20초
        </span>
      </div>
    );
  }

  if (isFailed) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-4 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-medium text-red-900">
              분석 실패 ({reel.error_code ?? "UNKNOWN"})
            </p>
            <p className="text-xs text-red-700 mt-0.5 line-clamp-2">
              {reel.error_message ?? "영상을 처리하지 못했습니다."}
            </p>
            {reel.canonical_url && (
              <p className="text-[11px] font-mono text-[#6E6A61] mt-1 truncate">
                {reel.canonical_url}
              </p>
            )}
          </div>
        </div>
        <div className="shrink-0 flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleRetry}
            disabled={retrying || deleting}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#E6E2D8] bg-[#F8F7F4] hover:bg-[#EDEAE2] text-[#1C1B18] cursor-pointer disabled:opacity-50"
          >
            <RotateCw className={`w-3.5 h-3.5 ${retrying ? "animate-spin" : ""}`} />
            재시도
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={retrying || deleting}
            aria-label="실패한 메모 삭제"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-700 cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            삭제
          </button>
        </div>
      </div>
    );
  }

  return (
    <Link
      href={`/reels/${reel.id}`}
      className="block bg-white border border-[#E6E2D8] hover:border-[#C9C3B5] active:scale-[0.99] rounded-xl px-3.5 py-2.5 transition-all duration-150"
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-1.5">
          <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-[#F1EFEA] text-[#3B3832] border border-[#E6E2D8]">
            {reel.category}
          </span>
          {reel.is_pinned && (
            <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-[#EEF4F2] text-[#1F4E46] border border-[#C9DDD8]">
              고정
            </span>
          )}
          {reel.platform === "manual" && (
            <span className="text-[10px] font-mono text-[#6E6A61]">메모</span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <span className="text-[11px] font-mono text-[#6E6A61] mr-0.5">
            {dateLabel}
          </span>
          {onTogglePin && (
            <button
              type="button"
              aria-label="상단 고정"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onTogglePin(reel.id, !reel.is_pinned, reel.version);
              }}
              className="p-1 rounded hover:bg-[#F1EFEA] cursor-pointer"
            >
              <Pin
                className={`w-3.5 h-3.5 ${
                  reel.is_pinned
                    ? "fill-[#1F4E46] text-[#1F4E46]"
                    : "text-[#9C968B]"
                }`}
              />
            </button>
          )}
          {onToggleFavorite && (
            <button
              type="button"
              aria-label="즐겨찾기"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onToggleFavorite(reel.id, !reel.is_favorite, reel.version);
              }}
              className="p-1 rounded hover:bg-[#F1EFEA] cursor-pointer"
            >
              <Star
                className={`w-3.5 h-3.5 ${
                  reel.is_favorite
                    ? "fill-[#1C1B18] text-[#1C1B18]"
                    : "text-[#9C968B]"
                }`}
              />
            </button>
          )}
        </div>
      </div>

      <h2 className="text-[14.5px] font-semibold text-[#1C1B18] leading-snug line-clamp-1">
        {reel.title || "제목 없는 메모"}
      </h2>

      {reel.one_liner && (
        <p className="text-xs text-[#57534A] mt-0.5 line-clamp-1">
          {reel.one_liner}
        </p>
      )}

      {reel.tags && reel.tags.length > 0 && (
        <div className="flex items-center gap-2 mt-1.5 overflow-hidden">
          {reel.tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="text-[11px] font-mono text-[#7C776D] truncate"
            >
              #{tag}
            </span>
          ))}
        </div>
      )}
    </Link>
  );
}
