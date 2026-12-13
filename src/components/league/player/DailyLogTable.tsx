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

export type VsTeamRow = { id: string; name: string; color: string; games: number; wins: number; losses: number; draws: number; pts: number; reb: number; ast: number }

/** 상대팀별 전적(2026-12-13 운영진 「내가 어느 팀에 강하고 약한지」) — 고른 기간(분기 칩) 안 마감된 정규전.
 *  승률 높은 상대부터(3경기 미만 상대는 맨 뒤) · 3경기 이상 상대가 둘 이상이면 가장 높은 쪽 「강함」, 가장 낮은 쪽 「약함」. 아래 일별 표는 그대로. */
export function DailyByTeam({ rows, vs = [], hrefOf, onNavigate }: { rows: DailyLogRow[]; vs?: VsTeamRow[]; hrefOf?: (date: string) => string; onNavigate?: () => void }) {
  const rateOf = (t: VsTeamRow) => (t.wins + t.losses > 0 ? t.wins / (t.wins + t.losses) : null)
  const list = [...vs].filter(t => t.games > 0).sort((a, b) => Number(b.games >= 3) - Number(a.games >= 3) || (rateOf(b) ?? -1) - (rateOf(a) ?? -1) || b.games - a.games)
  const tagged = list.filter(t => t.games >= 3 && rateOf(t) != null)
  const best = tagged.length >= 2 ? tagged[0] : null
  const worst = tagged.length >= 2 ? tagged[tagged.length - 1] : null
  const showTags = !!best && !!worst && rateOf(best) !== rateOf(worst)
  const myTeams = new Set(rows.map(r => (r.team ? `${r.team.id}::${r.team.name}` : '')).filter(Boolean))
  const avg = (v: number, n: number) => (n > 0 ? (v / n).toFixed(1) : '0.0')
  return (
    <>
      {list.length > 0 && (
        <div className="px-5 pt-4">
          <div className="flex items-baseline justify-between gap-2 mb-2">
            <p className="t-label font-black" style={{ color: 'var(--mm-yellow-strong)' }}>상대팀별 전적</p>
            <p className="text-[12px] font-semibold break-keep" style={{ color: 'var(--mm-muted)' }}>마감된 경기 · 경기당 기록</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {list.map(t => {
              const r = rateOf(t)
              const tag = showTags ? (t === best ? 'good' : t === worst ? 'bad' : null) : null
              return (
                <div key={`${t.id}::${t.name}`} className="px-3 py-2.5 rounded-[var(--mm-radius-ctl)]"
                  style={{ background: 'var(--mm-panel-alt)', boxShadow: tag === 'good' ? 'inset 0 0 0 2px var(--mm-positive)' : tag === 'bad' ? 'inset 0 0 0 2px var(--mm-negative)' : 'inset 0 0 0 1px var(--mm-rule)' }}>
                  <span className="flex items-center gap-2">
                    <Jersey color={t.color} />
                    <span className="font-bold text-sm whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>vs {t.name}</span>
                    {tag && (
                      <span className="text-[12px] font-bold px-1.5 rounded-[var(--mm-radius-chip)] whitespace-nowrap"
                        style={{ background: tag === 'good' ? 'var(--mm-positive-bg)' : 'var(--mm-negative-bg)', color: tag === 'good' ? 'var(--mm-positive-fg)' : 'var(--mm-negative-fg)' }}>
                        {tag === 'good' ? '강함' : '약함'}
                      </span>
                    )}
                    <span className="ml-auto text-xs font-semibold tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{t.games}경기</span>
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs tabular-nums">
                    <span className="whitespace-nowrap font-bold" style={{ color: 'var(--mm-ink-soft)' }}>
                      {t.wins}승 {t.losses}패{t.draws > 0 ? ` ${t.draws}무` : ''}
                      {r != null && <> · <span style={{ color: tag === 'good' ? 'var(--mm-positive)' : tag === 'bad' ? 'var(--mm-negative)' : 'var(--mm-ink)' }}>승률 {Math.round(r * 100)}%</span></>}
                    </span>
                    <span className="whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>
                      득점 <b style={{ color: 'var(--mm-ink)' }}>{avg(t.pts, t.games)}</b> · 리바 <b style={{ color: 'var(--mm-ink)' }}>{avg(t.reb, t.games)}</b> · 어시 <b style={{ color: 'var(--mm-ink)' }}>{avg(t.ast, t.games)}</b>
                    </span>
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      )}
      <DailyLogTable rows={rows} hrefOf={hrefOf} onNavigate={onNavigate} showTeam={myTeams.size > 1} />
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
