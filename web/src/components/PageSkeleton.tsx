export function DetailSkeleton() {
  return (
    <div className="max-w-3xl mx-auto px-4 pt-5 space-y-4 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="h-7 w-24 rounded-lg bg-[#E6E2D8]" />
        <div className="h-7 w-32 rounded-lg bg-[#E6E2D8]" />
      </div>
      <div className="bg-white border border-[#E6E2D8] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="h-7 w-2/3 rounded-md bg-[#EDEAE2]" />
        <div className="h-4 w-5/6 rounded-md bg-[#F1EFEA]" />
        <div className="h-24 w-full rounded-xl bg-[#F8F7F4] border border-[#E6E2D8]" />
        <div className="space-y-2.5 pt-2">
          <div className="h-4 w-full rounded bg-[#F1EFEA]" />
          <div className="h-4 w-11/12 rounded bg-[#F1EFEA]" />
          <div className="h-4 w-4/5 rounded bg-[#F1EFEA]" />
          <div className="h-4 w-3/4 rounded bg-[#F1EFEA]" />
        </div>
      </div>
    </div>
  );
}

export function FeedSkeleton() {
  return (
    <div className="max-w-3xl mx-auto px-4 pt-4 space-y-3 animate-pulse">
      <div className="h-10 w-full rounded-xl bg-white border border-[#E6E2D8]" />
      <div className="flex gap-1.5">
        <div className="h-7 w-14 rounded-full bg-[#E6E2D8]" />
        <div className="h-7 w-16 rounded-full bg-white border border-[#E6E2D8]" />
        <div className="h-7 w-14 rounded-full bg-white border border-[#E6E2D8]" />
      </div>
      {[1, 2, 3].map((i) => (
        <div
          key={i}
          className="bg-white border border-[#E6E2D8] rounded-xl p-4 space-y-2.5"
        >
          <div className="h-4 w-16 rounded bg-[#F1EFEA]" />
          <div className="h-5 w-3/4 rounded bg-[#EDEAE2]" />
          <div className="h-3.5 w-full rounded bg-[#F1EFEA]" />
        </div>
      ))}
    </div>
  );
}

export function SettingsSkeleton() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="bg-white border border-[#E6E2D8] rounded-2xl p-5 flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-4 w-16 rounded bg-[#EDEAE2]" />
          <div className="h-3.5 w-44 rounded bg-[#F1EFEA]" />
        </div>
        <div className="h-8 w-20 rounded-lg bg-[#F1EFEA]" />
      </div>
      <div className="bg-white border border-[#E6E2D8] rounded-2xl p-5 space-y-3">
        <div className="h-4 w-48 rounded bg-[#EDEAE2]" />
        <div className="h-9 w-full rounded-lg bg-[#F8F7F4] border border-[#E6E2D8]" />
        <div className="h-28 w-full rounded-xl bg-[#F8F7F4] border border-[#E6E2D8]" />
      </div>
    </div>
  );
}
