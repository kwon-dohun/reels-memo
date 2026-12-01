import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { HeaderBar } from "@/components/HeaderBar";
import { SettingsClient } from "@/components/SettingsClient";
import { SettingsSkeleton } from "@/components/PageSkeleton";

export const preferredRegion = "icn1";

async function SettingsLoader() {
  const supabase = await createClient();
  const [{ data: claimsData }, { data: profile }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("profiles").select("ingest_key").maybeSingle(),
  ]);

  const email = (claimsData?.claims?.email as string | undefined) ?? "";

  return (
    <SettingsClient
      email={email}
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
        <Suspense fallback={<SettingsSkeleton />}>
          <SettingsLoader />
        </Suspense>
      </main>
    </div>
  );
}
