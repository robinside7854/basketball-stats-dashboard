'use client'
// 명단 화면 아래 운영진 칸의 접힌 줄 (2026-12-19 운영진 「명단 아래가 너무 길다」).
//   평소 = 제목 + 한 줄 요약만 · 누르면 펼침(Fold — 접힌 동안 안을 그리지 않는다).
import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'
import Fold from '@/components/league/ui/Fold'

export default function RosterFoldRow({ title, sub, open, onToggle, children }: {
  title: string
  sub?: ReactNode
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <section className="rounded-[var(--mm-radius-card)] border border-[var(--mm-rule)] bg-[var(--mm-panel)] break-keep">
      <button type="button" aria-expanded={open} onClick={onToggle}
        className="w-full flex items-center gap-3 px-3 sm:px-4 py-2 min-h-14 text-left cursor-pointer">
        <span className="min-w-0 flex-1">
          <span className="block font-black text-[var(--mm-ink)]">{title}</span>
          {sub && <span className="block text-xs font-bold text-[var(--mm-muted)] t-num">{sub}</span>}
        </span>
        <span className="shrink-0 text-xs font-bold text-[var(--mm-ink-soft)] whitespace-nowrap">{open ? '접기' : '펼치기'}</span>
        <ChevronDown size={18} aria-hidden className={`shrink-0 text-[var(--mm-ink-soft)] transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      <Fold open={open}><div className="px-16px pb-16px sm:px-16px sm:pb-16px">{children}</div></Fold>
    </section>
  )
}
