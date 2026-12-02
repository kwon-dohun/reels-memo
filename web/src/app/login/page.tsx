"use client";

import Image from "next/image";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleGoogleLogin() {
    setError(null);
    const supabase = createClient();
    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (oauthErr) {
      setError(oauthErr.message);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);

    const supabase = createClient();

    if (mode === "login") {
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInErr) {
        setError(signInErr.message);
        setLoading(false);
        return;
      }
      router.replace("/");
      router.refresh();
      return;
    }

    const { error: signUpErr } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/`,
      },
    });
    if (signUpErr) {
      setError(signUpErr.message);
      setLoading(false);
      return;
    }

    setMessage("가입 확인 메일을 보냈거나 계정이 생성되었습니다. 로그인해 주세요.");
    setMode("login");
    setLoading(false);
  }

  return (
    <main className="min-h-[100dvh] flex items-center justify-center px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] bg-[#F8F7F4]">
      <div className="w-full max-w-sm bg-white border border-[#E6E2D8] rounded-2xl p-6 shadow-xs">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-2xl overflow-hidden shrink-0">
            <Image
              src="/icon-512.png"
              alt="비모"
              width={40}
              height={40}
              className="w-full h-full object-cover scale-[1.12]"
            />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight">비모</h1>
            <p className="text-xs text-[#6E6A61]">
              Video + Memo — 릴스를 내 AI 마크다운 메모장으로
            </p>
          </div>
        </div>

        {/* 소셜 로그인 */}
        <div className="mb-4">
          <button
            type="button"
            onClick={() => void handleGoogleLogin()}
            className="w-full py-2.5 px-3 text-sm font-medium rounded-lg bg-white border border-[#E6E2D8] hover:bg-[#F8F7F4] text-[#1C1B18] transition-colors cursor-pointer"
          >
            Google로 계속하기
          </button>
        </div>

        <div className="relative my-4">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-[#E6E2D8]" />
          </div>
          <div className="relative flex justify-center text-[11px] uppercase">
            <span className="bg-white px-2 text-[#6E6A61]">또는 이메일</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[#57534A] mb-1">
              이메일
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3 py-2 text-base sm:text-sm bg-[#F8F7F4] border border-[#E6E2D8] rounded-lg focus:outline-none focus:border-[#1F4E46]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#57534A] mb-1">
              비밀번호
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="6자 이상"
              className="w-full px-3 py-2 text-base sm:text-sm bg-[#F8F7F4] border border-[#E6E2D8] rounded-lg focus:outline-none focus:border-[#1F4E46]"
            />
          </div>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
          {message && (
            <p className="text-xs text-[#1F4E46] bg-[#EEF4F2] border border-[#C9DDD8] rounded-lg px-3 py-2">
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 text-sm font-medium rounded-lg bg-[#1F4E46] text-white hover:bg-[#183E37] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {loading
              ? "처리 중..."
              : mode === "login"
                ? "로그인"
                : "회원가입"}
          </button>
        </form>

        <div className="mt-4 pt-4 border-t border-[#E6E2D8] text-center">
          <button
            type="button"
            onClick={() => {
              setMode(mode === "login" ? "signup" : "login");
              setError(null);
              setMessage(null);
            }}
            className="text-xs text-[#6E6A61] hover:text-[#1C1B18] underline underline-offset-2 cursor-pointer"
          >
            {mode === "login"
              ? "계정이 없으신가요? 회원가입"
              : "이미 계정이 있나요? 로그인"}
          </button>
        </div>
      </div>
    </main>
  );
}
