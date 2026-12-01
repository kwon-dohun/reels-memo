import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { HeaderBar } from "@/components/HeaderBar";
import { SettingsClient } from "@/components/SettingsClient";

async function SettingsLoader() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("ingest_key")
    .eq("id", user.id)
    .maybeSingle();

  return (
    <SettingsClient
      email={user.email ?? ""}
      initialIngestKey={profile?.ingest_key ?? ""}
    />
  );
}

export default function SettingsPage() {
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

      <main className="max-w-3xl mx-auto px-4 pt-5">
        <h1 className="text-lg font-bold text-[#1C1B18] mb-4">설정</h1>
        <Suspense
          fallback={
            <div className="text-xs font-mono text-[#6E6A61]">
              설정 불러오는 중...
            </div>
          }
        >
          <SettingsLoader />
        </Suspense>
      </main>
    </div>
  );
}
