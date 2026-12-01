"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, LogOut, RefreshCw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface SettingsClientProps {
  email: string;
  initialIngestKey: string;
}

export function SettingsClient({
  email,
  initialIngestKey,
}: SettingsClientProps) {
  const router = useRouter();
  const [ingestKey, setIngestKey] = useState(initialIngestKey);
  const [copied, setCopied] = useState(false);
  const [rotating, setRotating] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(ingestKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleRotate() {
    if (
      !window.confirm(
        "수집 키를 재발급하면 기존 iOS 단축어에 등록된 키는 즉시 만료됩니다. 계속할까요?"
      )
    ) {
      return;
    }
    setRotating(true);
    try {
      const res = await fetch("/api/profile/rotate-key", { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        if (data.ingest_key) {
          setIngestKey(data.ingest_key);
        }
      }
    } finally {
      setRotating(false);
    }
  }

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://your-app.vercel.app";

  return (
    <div className="space-y-4">
      <section className="bg-white border border-[#E6E2D8] rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#1C1B18]">계정</h2>
            <p className="text-xs font-mono text-[#6E6A61] mt-0.5">{email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E6E2D8] hover:bg-[#F1EFEA] text-[#1C1B18] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            로그아웃
          </button>
        </div>
      </section>

      <section className="bg-white border border-[#E6E2D8] rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[#1C1B18]">
            iOS 단축어 개인 수집 키 (X-Ingest-Key)
          </h2>
          <p className="text-xs text-[#6E6A61] mt-1">
            인스타그램 공유 시트에서 1탭으로 릴스를 저장할 때 사용하는 개인 키입니다.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <code className="flex-1 px-3 py-2 text-xs font-mono bg-[#F8F7F4] border border-[#E6E2D8] rounded-lg break-all">
            {ingestKey}
          </code>
          <button
            type="button"
            onClick={handleCopy}
            className="px-3 py-2 text-xs font-medium rounded-lg bg-[#1F4E46] text-white hover:bg-[#183E37] inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                복사됨
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                복사
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleRotate}
            disabled={rotating}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-[#E6E2D8] bg-white hover:bg-[#F1EFEA] inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${rotating ? "animate-spin" : ""}`} />
            재발급
          </button>
        </div>

        <div className="bg-[#F8F7F4] border border-[#E6E2D8] rounded-xl p-4 space-y-2 text-xs text-[#3B3832]">
          <p className="font-semibold text-[#1C1B18]">iOS 단축어 설정 방법</p>
          <ol className="list-decimal pl-4 space-y-1 leading-relaxed">
            <li>단축어 앱 → 새 단축어 생성 → &ldquo;공유 시트에 표시&rdquo; 켜기 (입력: URL)</li>
            <li>
              <strong>URL 콘텐츠 가져오기</strong> 동작 추가:
              <ul className="list-disc pl-4 mt-1 font-mono text-[11px] text-[#57534A]">
                <li>URL: {origin}/api/ingest</li>
                <li>메소드: POST</li>
                <li>헤더 키: X-Ingest-Key / 값: 위 키 값</li>
                <li>본문 요청(JSON): 키 url / 값: [단축어 입력]</li>
              </ul>
            </li>
            <li>마지막에 &ldquo;알림 보기&rdquo;(&ldquo;릴스메모 저장 시작됨&rdquo;) 추가</li>
          </ol>
        </div>
      </section>
    </div>
  );
}
