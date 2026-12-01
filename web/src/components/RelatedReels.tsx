import Link from "next/link";
import type { RelatedReelHit } from "@/lib/types";

export function RelatedReels({ items }: { items: RelatedReelHit[] }) {
  if (!items || items.length === 0) return null;

  return (
    <section className="mt-6">
      <h3 className="text-xs font-mono uppercase tracking-wider text-[#6E6A61] mb-2.5 px-1">
        관련 메모
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {items.map((item) => (
          <Link
            key={item.id}
            href={`/reels/${item.id}`}
            className="bg-white border border-[#E6E2D8] hover:border-[#C9C3B5] rounded-xl p-3.5 transition-colors"
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-[#F1EFEA] text-[#3B3832]">
                {item.category}
              </span>
              <span className="text-[10px] font-mono text-[#6E6A61]">
                {Math.round(item.similarity * 100)}%
              </span>
            </div>
            <p className="text-xs font-semibold text-[#1C1B18] line-clamp-2 leading-snug">
              {item.title || "제목 없는 메모"}
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}
