"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Send } from "lucide-react";

interface BottomIngestBarProps {
  onIngested?: () => void;
}

export function BottomIngestBar({ onIngested }: BottomIngestBarProps) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [creatingManual, setCreatingManual] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function handleSubmitUrl(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed }),
      });
      const data = await res.json();

      if (!res.ok) {
        setFeedback(data.error || "URL 저장에 실패했습니다.");
        return;
      }

      setUrl("");
      if (data.status === "duplicate") {
        setFeedback("이미 저장된 릴스입니다. 해당 메모로 이동합니다.");
        router.push(`/reels/${data.reel.id}`);
        return;
      }

      setFeedback("분석을 시작했습니다 (약 10~20초).");
      onIngested?.();
      setTimeout(() => setFeedback(null), 3000);
    } catch {
      setFeedback("네트워크 오류가 발생했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateManual() {
    if (creatingManual) return;
    setCreatingManual(true);
    try {
      const res = await fetch("/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ manual: true, title: "새 메모" }),
      });
      const data = await res.json();
      if (res.ok && data.reel?.id) {
        router.push(`/reels/${data.reel.id}`);
      } else {
        setFeedback(data.error || "빈 메모 생성에 실패했습니다.");
      }
    } finally {
      setCreatingManual(false);
    }
  }

  return (
    <div className="fixed bottom-0 inset-x-0 z-30 bg-[#F8F7F4]/85 backdrop-blur-md border-t border-[#E6E2D8]">
      <div className="max-w-3xl mx-auto px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        {feedback && (
          <p className="text-xs text-[#1F4E46] mb-1.5 px-1">{feedback}</p>
        )}
        <form onSubmit={handleSubmitUrl} className="flex items-center gap-2">
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="릴스 URL 붙여넣기..."
            className="flex-1 min-w-0 px-3.5 py-2 text-base sm:text-sm bg-white border border-[#E6E2D8] rounded-2xl focus:outline-none focus:border-[#1F4E46] transition-colors"
          />
          <button
            type="submit"
            disabled={submitting || !url.trim()}
            aria-label="릴스 분석 시작"
            className="px-3.5 py-2 rounded-2xl bg-[#1F4E46] text-white text-sm font-medium hover:bg-[#183E37] active:scale-[0.97] disabled:opacity-40 transition-all duration-150 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">
              {submitting ? "전송 중" : "저장"}
            </span>
          </button>
          <button
            type="button"
            onClick={handleCreateManual}
            disabled={creatingManual}
            title="릴스 없이 빈 메모 작성"
            className="px-3 py-2 rounded-2xl bg-white border border-[#E6E2D8] hover:bg-[#EDEAE2] active:scale-[0.97] text-[#1C1B18] text-sm font-medium transition-all duration-150 inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">빈 메모</span>
          </button>
        </form>
      </div>
    </div>
  );
}
