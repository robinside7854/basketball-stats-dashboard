'use client'
// 정렬 고르기 — 칸이 맞붙은 판(2026-12-08 운영진 「드롭다운 지양」 · 종전엔 「정렬 ▾」 고르기 상자).
//   칸이 많으면 폰 3칸·태블릿↑ 한 줄 격자로 넘긴다(가로 밀기 없음).
import { SegBoard } from './SegBoard'

export default function SortSelect<K extends string>({
  value, options, onChange, label = '정렬', className = '',
}: {
  value: K
  options: readonly { key: K; label: string }[]
  onChange: (k: K) => void
  label?: string
  className?: string
}) {
  const n = options.length
  const cols = n <= 2 ? 'grid-cols-2' : n === 3 ? 'grid-cols-3' : n === 4 ? 'grid-cols-4' : n <= 6 ? 'grid-cols-3 sm:grid-cols-6' : 'grid-cols-4 sm:grid-cols-8'
  return (
    <div className={`flex items-center gap-8px w-full ${className}`}>
      <span className="shrink-0 whitespace-nowrap text-xs font-bold text-[color:var(--mm-muted)]">{label}</span>
      <SegBoard ariaLabel={label} value={value} onChange={onChange} wrap cols={cols} size="sm" className="min-w-0 flex-1"
        items={options.map(o => ({ key: o.key, label: o.label }))} />
    </div>
  )
}
