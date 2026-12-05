"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, LogOut, RefreshCw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface SettingsClientProps {
  email: string;
  hasIngestKey: boolean;
}

export function SettingsClient({
  email,
  hasIngestKey,
}: SettingsClientProps) {
  const router = useRouter();
  const [issuedKey, setIssuedKey] = useState<string | null>(null);
  const [keyExists, setKeyExists] = useState(hasIngestKey);
  const [copied, setCopied] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [rotating, setRotating] = useState(false);

  async function handleCopy() {
    if (!issuedKey) return;
    await navigator.clipboard.writeText(issuedKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleRotate() {
    if (
      keyExists &&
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
          setIssuedKey(data.ingest_key);
          setKeyExists(true);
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
    typeof window !== "undefined" ? window.location.origin : "https://vimo-memo.vercel.app";

  const shortcutPrompt = `공유 시트에서 URL만 입력으로 받아서, 다음 순서대로 실행되는 단축어를 만들어줘.
1. "URL 콘텐츠 가져오기" 동작으로 ${origin}/api/ingest 에 요청을 보내는데, 메소드는 POST로 설정해줘.
2. 헤더에는 키 이름을 X-Ingest-Key 로 하고 값은 내 개인 키를 넣을 수 있게 만들어줘.
3. 본문 요청은 JSON 형식으로 설정하고, 텍스트 필드 하나를 추가해서 키 이름은 url, 값은 공유 시트에서 받은 "단축어 입력" 변수를 넣어줘.
4. 마지막으로 "알림 보기" 동작을 추가해서 "비모 저장 시작됨"이라고 띄워줘.`;

  async function handleCopyPrompt() {
    await navigator.clipboard.writeText(shortcutPrompt);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2000);
  }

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

        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          {issuedKey ? (
            <code className="flex-1 px-3 py-2 text-xs font-mono bg-[#EEF4F2] border border-[#C9DDD8] text-[#1F4E46] rounded-lg break-all">
              {issuedKey}
            </code>
          ) : (
            <div className="flex-1 px-3 py-2 text-xs text-[#6E6A61] bg-[#F8F7F4] border border-[#E6E2D8] rounded-lg">
              {keyExists
                ? "수집 키가 안전하게 해시로 저장되어 있습니다. 새 키가 필요하면 재발급해 주세요."
                : "아직 발급된 수집 키가 없습니다. 새 키를 발급해 주세요."}
            </div>
          )}
          <div className="flex items-center gap-2 shrink-0">
            {issuedKey && (
              <button
                type="button"
                onClick={handleCopy}
                className="flex-1 sm:flex-none justify-center px-3 py-2 text-xs font-medium rounded-lg bg-[#1F4E46] text-white hover:bg-[#183E37] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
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
            )}
            <button
              type="button"
              onClick={handleRotate}
              disabled={rotating}
              className="flex-1 sm:flex-none justify-center px-3 py-2 text-xs font-medium rounded-lg border border-[#E6E2D8] bg-white hover:bg-[#F1EFEA] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${rotating ? "animate-spin" : ""}`} />
              {keyExists ? "재발급" : "키 발급"}
            </button>
          </div>
        </div>
        {issuedKey && (
          <p className="text-[11px] text-[#1F4E46]">
            보안상 새 키는 지금 화면에서만 1회 표시됩니다. iOS 단축어에 바로 복사해 주세요.
          </p>
        )}

        <div className="bg-[#F8F7F4] border border-[#E6E2D8] rounded-xl p-4 space-y-3 text-xs text-[#3B3832]">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold text-[#1C1B18]">
              iOS 단축어 설정 (Apple Intelligence)
            </p>
            <button
              type="button"
              onClick={handleCopyPrompt}
              className="shrink-0 whitespace-nowrap px-2.5 py-1 text-[11px] font-medium rounded-md bg-white border border-[#E6E2D8] hover:bg-[#EDEAE2] inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedPrompt ? (
                <>
                  <Check className="w-3 h-3" />
                  프롬프트 복사됨
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  프롬프트 복사
                </>
              )}
            </button>
          </div>
          <ol className="list-decimal pl-4 space-y-1.5 leading-relaxed">
            <li>
              단축어 앱 → <strong>+</strong> → 하단 <strong>단축어 설명</strong>에 위 복사한 프롬프트 붙여넣고 실행
            </li>
            <li>
              생성된 단축어에서 <strong>3가지만</strong> 마무리:
              <ul className="list-disc pl-4 mt-1 text-[11px] text-[#57534A] space-y-0.5">
                <li>
                  <code className="font-mono">X-Ingest-Key</code> 오른쪽 <strong>매번 묻기</strong>를 지우고 위 개인 키 붙여넣기
                </li>
                <li>
                  맨 위 <strong>앱 및 18개</strong> → <strong>지우기</strong> → <strong>URL</strong>만 체크
                </li>
                <li>
                  맨 아래 <strong>(i)</strong> → <strong>공유 시트에 표시</strong> 켜기
                </li>
              </ul>
            </li>
          </ol>
        </div>
      </section>
    </div>
  );
}
