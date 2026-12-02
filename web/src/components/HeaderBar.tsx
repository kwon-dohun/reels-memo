"use client";

import Image from "next/image";
import Link from "next/link";
import { CheckSquare, Settings } from "lucide-react";

export function HeaderBar({
  rightSlot,
  hideTodoButton = false,
}: {
  rightSlot?: React.ReactNode;
  hideTodoButton?: boolean;
}) {
  return (
    <header className="sticky top-0 z-30 bg-[#F8F7F4]/80 backdrop-blur-md border-b border-[#E6E2D8]">
      <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2 group">
          <span className="w-7 h-7 rounded-xl overflow-hidden shrink-0">
            <Image
              src="/icon-512.png"
              alt="비모"
              width={28}
              height={28}
              className="w-full h-full object-cover scale-[1.12]"
            />
          </span>
          <span className="font-bold text-base tracking-tight text-[#1C1B18]">
            비모
          </span>
        </Link>

        <div className="flex items-center gap-1.5">
          {rightSlot}
          {!hideTodoButton && (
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
