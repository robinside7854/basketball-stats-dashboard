'use client'
// 선수 카드 「기록 → 일별」 표 — 하루(라운드) 한 줄, 최근 → 과거. 같은 날 여러 경기는 합산.
//   2026-10-24 운영진: 최근 5일만 보이던 것을 5일씩 쪽을 넘겨 과거까지 본다.
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight } from 'lucide-react'

export type DailyLogRow = {
  date?: string; pts: number; reb: number; ast: number; stl?: number; blk?: number
  fgm: number; fga: number; fg3m?: number; fg3a?: number
}

const PAGE = 5

/** hrefOf 를 주면 줄을 눌러 그날 박스스코어로 간다(2026-11-11 운영진). onNavigate = 카드 닫기 */
export default function DailyLogTable({ rows, hrefOf, onNavigate }: { rows: DailyLogRow[]; hrefOf?: (date: string) => string; onNavigate?: () => void }) {
  const router = useRouter()
  const [page, setPage] = useState(0)
  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const cur = Math.min(page, pages - 1)
  const shown = rows.slice(cur * PAGE, cur * PAGE + PAGE)
  const navBtn = 'inline-flex items-center justify-center min-h-11 min-w-11 cursor-pointer disabled:opacity-30 disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]'

  return (
    <div className="px-5 py-4">
      <div className="flex items-center justify-between mb-2">
        <p className="t-label font-black" style={{ color: 'var(--mm-yellow-strong)' }}>일별 기록</p>
        {pages > 1 && (
          <div className="flex items-center gap-1" role="group" aria-label="일별 기록 쪽 넘기기">
            <button type="button" className={navBtn} onClick={() => setPage(cur - 1)} disabled={cur === 0} aria-label="더 최근 기록">
              <ChevronLeft size={18} aria-hidden />
            </button>
            <span className="text-xs tabular-nums" style={{ color: 'var(--mm-muted)' }} aria-live="polite">{cur + 1} / {pages}</span>
            <button type="button" className={navBtn} onClick={() => setPage(cur + 1)} disabled={cur >= pages - 1} aria-label="더 지난 기록">
              <ChevronRight size={18} aria-hidden />
            </button>
          </div>
        )}
      </div>
      <div>
        {/* 가로 스크롤 없이 모달 폭에 맞춘다(mm-fit, 2026-11-03) — 야투는 성공/시도 아래 % 한 칸 */}
        <table className="mm-fit">
          <thead>
            <tr style={{ borderBottom: '1px solid var(--mm-rule)' }}>
              {['날짜', '득점', '리바', '어시', '스틸', '블록', '야투', '3점'].map(h => (
                <th key={h} scope="col" className={`t-th ${h === '날짜' ? 'text-left w-11 sm:w-14' : h === '야투' || h === '3점' ? 'text-center w-12 sm:w-16' : 'text-center'}`} style={{ color: 'var(--mm-muted)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((g, i) => {
              const fgPct = g.fga > 0 ? Math.round(g.fgm / g.fga * 100) : null
              const fg3Pct = (g.fg3a ?? 0) > 0 ? Math.round((g.fg3m ?? 0) / (g.fg3a ?? 1) * 100) : null
              return (
                <tr key={`${g.date ?? ''}-${i}`} style={{ borderBottom: '1px solid var(--mm-rule)' }}
                  className={`last:border-0 ${hrefOf && g.date ? 'cursor-pointer transition-colors hover:bg-[color:var(--mm-yellow-soft)]' : ''}`}
                  onClick={hrefOf && g.date ? () => { onNavigate?.(); router.push(hrefOf(g.date!)) } : undefined}>
                  <td className="t-td text-left" style={{ color: 'var(--mm-ink-soft)' }}>
                    {hrefOf && g.date
                      ? <Link href={hrefOf(g.date)} onClick={e => { e.stopPropagation(); onNavigate?.() }} className="underline underline-offset-2 decoration-[color:var(--mm-rule)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]" aria-label={`${g.date} 박스스코어 보기`}>{g.date.slice(5)}</Link>
                      : (g.date?.slice(5) ?? '—')}
                  </td>
                  <td className="t-td-key text-center">{g.pts}</td>
                  <td className="t-td text-center" style={{ color: 'var(--mm-ink-soft)' }}>{g.reb}</td>
                  <td className="t-td text-center" style={{ color: 'var(--mm-ink-soft)' }}>{g.ast}</td>
                  <td className="t-td text-center" style={{ color: 'var(--mm-yellow-strong)' }}>{g.stl ?? 0}</td>
                  <td className="t-td text-center" style={{ color: 'var(--mm-yellow-strong)' }}>{g.blk ?? 0}</td>
                  <td className="t-td text-center" style={{ color: 'var(--mm-ink-soft)' }}>
                    {g.fgm}/<wbr />{g.fga}
                    <span className="block text-[12px] font-semibold" style={{ color: 'var(--mm-muted)' }}>{fgPct != null ? `${fgPct}%` : '—'}</span>
                  </td>
                  <td className="t-td text-center" style={{ color: 'var(--mm-ink-soft)' }}>
                    {g.fg3m ?? 0}/<wbr />{g.fg3a ?? 0}
                    <span className="block text-[12px] font-semibold" style={{ color: 'var(--mm-muted)' }}>{fg3Pct != null ? `${fg3Pct}%` : '—'}</span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
