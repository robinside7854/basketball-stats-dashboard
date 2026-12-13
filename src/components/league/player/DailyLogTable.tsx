'use client'
// 선수 카드 「기록 → 일별」 표 — 하루(라운드) 한 줄, 최근 → 과거. 같은 날 여러 경기는 합산.
//   2026-10-24 운영진: 최근 5일만 보이던 것을 5일씩 쪽을 넘겨 과거까지 본다.
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Jersey } from '@/components/league/ui/Jersey'
import { teamChipName } from '@/lib/league/teamShortName'

export type DailyLogRow = {
  date?: string; pts: number; reb: number; ast: number; stl?: number; blk?: number
  fgm: number; fga: number; fg3m?: number; fg3a?: number
  record?: { wins: number; losses: number; draws: number }
  /** 그날 뛴 팀(2026-12-13) */
  team?: { id: string; name: string; color: string } | null
}

const teamKey = (t: DailyLogRow['team']) => (t ? `${t.id}::${t.name}` : '')

/** 팀별 일별 성적(2026-12-13 운영진) — 고른 기간(분기 칩) 안에서 그날 뛴 팀으로 묶는다.
 *  팀 줄을 누르면 아래 일별 표가 그 팀 날만 · 다시 누르면 전체. */
export function DailyByTeam({ rows, hrefOf, onNavigate }: { rows: DailyLogRow[]; hrefOf?: (date: string) => string; onNavigate?: () => void }) {
  const [pick, setPick] = useState<string | null>(null)
  type Agg = { key: string; name: string; color: string; days: number; w: number; l: number; d: number; pts: number; reb: number; ast: number; last: string }
  const map = new Map<string, Agg>()
  for (const r of rows) {
    if (!r.team) continue
    const k = teamKey(r.team)
    const a = map.get(k) ?? { key: k, name: r.team.name, color: r.team.color, days: 0, w: 0, l: 0, d: 0, pts: 0, reb: 0, ast: 0, last: '' }
    a.days++; a.pts += r.pts; a.reb += r.reb; a.ast += r.ast
    a.w += r.record?.wins ?? 0; a.l += r.record?.losses ?? 0; a.d += r.record?.draws ?? 0
    if ((r.date ?? '') > a.last) { a.last = r.date ?? ''; a.color = r.team.color }
    map.set(k, a)
  }
  const teams = [...map.values()].sort((a, b) => b.last.localeCompare(a.last))
  const cur = pick && map.has(pick) ? pick : null
  const shown = cur ? rows.filter(r => teamKey(r.team) === cur) : rows
  const avg = (v: number, n: number) => (n > 0 ? (v / n).toFixed(1) : '0.0')
  return (
    <>
      {teams.length > 0 && (
        <div className="px-5 pt-4">
          <div className="flex items-baseline justify-between gap-2 mb-2">
            <p className="t-label font-black" style={{ color: 'var(--mm-yellow-strong)' }}>팀별 성적</p>
            {teams.length > 1 && <p className="text-[12px] font-semibold break-keep" style={{ color: 'var(--mm-muted)' }}>누르면 그 팀 날만</p>}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {teams.map(t => {
              const on = cur === t.key
              const games = t.w + t.l + t.d
              const rate = t.w + t.l > 0 ? Math.round(t.w / (t.w + t.l) * 100) : null
              return (
                <button key={t.key} type="button" aria-pressed={on} disabled={teams.length < 2}
                  onClick={() => setPick(on ? null : t.key)}
                  className="text-left min-h-11 px-3 py-2.5 rounded-[var(--mm-radius-ctl)] cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
                  style={{ background: on ? 'var(--mm-yellow-soft)' : 'var(--mm-panel-alt)', boxShadow: on ? 'inset 0 0 0 2px var(--mm-yellow)' : 'inset 0 0 0 1px var(--mm-rule)', opacity: cur && !on ? 0.55 : 1 }}>
                  <span className="flex items-center gap-2">
                    <Jersey color={t.color} />
                    <span className="font-bold text-sm whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{t.name}</span>
                    <span className="ml-auto text-xs font-semibold tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{t.days}일</span>
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs tabular-nums">
                    {games > 0 && (
                      <span className="whitespace-nowrap font-bold" style={{ color: 'var(--mm-ink-soft)' }}>
                        {t.w}승 {t.l}패{t.d > 0 ? ` ${t.d}무` : ''}{rate != null ? ` · ${rate}%` : ''}
                      </span>
                    )}
                    <span className="whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>
                      하루 득점 <b style={{ color: 'var(--mm-ink)' }}>{avg(t.pts, t.days)}</b> · 리바 <b style={{ color: 'var(--mm-ink)' }}>{avg(t.reb, t.days)}</b> · 어시 <b style={{ color: 'var(--mm-ink)' }}>{avg(t.ast, t.days)}</b>
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
      <DailyLogTable key={cur ?? 'all'} rows={shown} hrefOf={hrefOf} onNavigate={onNavigate} showTeam={teams.length > 1 && !cur} />
    </>
  )
}

const PAGE = 5

/** hrefOf 를 주면 줄을 눌러 그날 박스스코어로 간다(2026-11-11 운영진). onNavigate = 카드 닫기 */
export default function DailyLogTable({ rows, hrefOf, onNavigate, showTeam = false }: { rows: DailyLogRow[]; hrefOf?: (date: string) => string; onNavigate?: () => void; showTeam?: boolean }) {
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
                <th key={h} scope="col" className={`t-th ${h === '날짜' ? 'text-left w-12 sm:w-14' : h === '야투' || h === '3점' ? 'text-center w-12 sm:w-16' : 'text-center'}`} style={{ color: 'var(--mm-muted)' }}>{h}</th>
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
                    {showTeam && g.team && <span className="block text-[12px] font-semibold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{teamChipName(g.team.name)}</span>}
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
