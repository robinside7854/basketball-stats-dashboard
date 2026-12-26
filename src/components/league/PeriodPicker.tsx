'use client'
// 기간 고르기 한 벌(2026-12-26 — 2027 시즌 준비). 리더보드 · 팀 · 경기 일정이 같이 쓴다.
//   시즌이 하나면 분기 판 하나(종전 그대로) · 둘 이상이면 선수 카드처럼 [2027 시즌 | 2026 시즌 | 통산] → 그 해의 [전체 | 1Q~4Q].
//   값 = 분기 id · 'season:2026'(그 해 전체) · 'all'(통산).
import { QuarterChips } from '@/components/league/QuarterChips'
import { SegBoard } from '@/components/league/ui/SegBoard'
import { seasonKey, seasonOf } from '@/lib/league/currentQuarter'

type Q = { id: string; year: number; quarter: number; is_current?: boolean | null; kind?: string | null }

export default function PeriodPicker({ quarters, value, onChange }: { quarters: Q[]; value: string; onChange: (v: string) => void }) {
  const list = quarters.filter(q => q.kind !== 'tournament').sort((a, b) => a.year - b.year || a.quarter - b.quarter)
  const years = [...new Set(list.map(q => q.year))].sort((a, b) => b - a)
  if (years.length <= 1) {
    return (
      <QuarterChips value={seasonOf(value) ? 'all' : value} onChange={onChange}
        quarters={list.map(q => ({ id: q.id, label: `${String(q.year).slice(2)}.${q.quarter}Q`, isCurrent: !!q.is_current }))} />
    )
  }
  const year = seasonOf(value) ?? list.find(q => q.id === value)?.year ?? null
  return (
    <div className="space-y-8px">
      <SegBoard ariaLabel="시즌" value={year == null ? 'all' : String(year)} className="w-full sm:w-auto"
        items={[...years.map(y => ({ key: String(y), label: `${y} 시즌` })), { key: 'all', label: '통산' }]}
        onChange={k => onChange(k === 'all' ? 'all' : seasonKey(Number(k)))} />
      {year != null && (
        <div>
          <QuarterChips value={seasonOf(value) ? 'all' : value} onChange={v => onChange(v === 'all' ? seasonKey(year) : v)}
            quarters={list.filter(q => q.year === year).map(q => ({ id: q.id, label: `${q.quarter}Q`, isCurrent: !!q.is_current }))} />
        </div>
      )}
    </div>
  )
}
