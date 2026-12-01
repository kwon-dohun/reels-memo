"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CheckSquare, Film, Settings } from "lucide-react";

export function HeaderBar({ rightSlot }: { rightSlot?: React.ReactNode }) {
  const pathname = usePathname();
  const isTodoPage = pathname === "/todo";

  return (
    <header className="sticky top-0 z-30 bg-[#F8F7F4]/80 backdrop-blur-md border-b border-[#E6E2D8]">
      <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2 group">
          <span className="w-7 h-7 rounded-lg bg-[#1C1B18] text-[#F8F7F4] flex items-center justify-center">
            <Film className="w-4 h-4" />
          </span>
          <span className="font-bold text-base tracking-tight text-[#1C1B18]">
            릴스메모
          </span>
        </Link>

        <div className="flex items-center gap-1.5">
          {rightSlot}
          {!isTodoPage && (
            <Link
              href="/todo"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-white border border-[#E6E2D8] text-[#1F4E46] hover:bg-[#EDEAE2] transition-colors"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>할 일</span>
            </Link>
          )}
          <Link
            href="/settings"
            aria-label="설정"
            className="p-2 rounded-lg text-[#57534A] hover:text-[#1C1B18] hover:bg-[#EDEAE2] transition-colors"
          >
            <Settings className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </header>
  );
}
