'use client'
// 라이브 접속자 수(2026-12-17 운영진) — 드래프트 머리 줄·추첨 무대 오른쪽 위(소리 단추 옆).
//   빨간 점 + LIVE + 사람 수 · 다른 머리 단추와 같은 높이(44).
export default function DraftLiveCount({ count, dark = false }: { count: number; dark?: boolean }) {
  return (
    <span role="status" aria-label={`지금 접속 ${count}명`}
      className={`shrink-0 min-h-11 px-2.5 inline-flex items-center gap-1.5 rounded-[var(--mm-radius-ctl)] border text-sm font-black whitespace-nowrap tabular-nums ${
        dark ? 'bg-[#000000b3] border-[#ffffff55] text-[#fff]' : 'bg-[var(--mm-panel-alt)] border-[var(--mm-rule)] text-[var(--mm-ink)]'}`}>
      <span aria-hidden className="relative inline-flex w-2 h-2">
        <span className="absolute inset-0 rounded-full bg-[#ef4444] motion-safe:animate-ping opacity-70" />
        <span className="relative w-2 h-2 rounded-full bg-[#ef4444]" />
      </span>
      <span aria-hidden className="text-[#ef4444] text-xs">LIVE</span>
      <span aria-hidden>{count}</span>
    </span>
  )
}
