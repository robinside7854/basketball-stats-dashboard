'use client'
// 선수 카드 「기록 → 일별」 표 — 하루(라운드) 한 줄, 최근 → 과거. 같은 날 여러 경기는 합산.
//   2026-10-24 운영진: 최근 5일만 보이던 것을 5일씩 쪽을 넘겨 과거까지 본다.
import { openReport } from '@/components/league/ReportOpen'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { teamChipName } from '@/lib/league/teamShortName'

export type DailyLogRow = {
  date?: string; pts: number; reb: number; ast: number; stl?: number; blk?: number
  fgm: number; fga: number; fg3m?: number; fg3a?: number
  record?: { wins: number; losses: number; draws: number }
  /** 그날 뛴 팀(2026-12-13) */
  team?: { id: string; name: string; color: string } | null
}

export type VsTeamRow = { id: string; name: string; color: string; games: number; wins: number; losses: number; draws: number; days: number; pts: number; reb: number; ast: number; stl: number; blk: number; tov: number; fgm: number; fga: number }

/** 상대팀별 전적(2026-12-13 운영진 「내가 어느 팀에 강하고 약한지」) — 고른 기간(분기 칩) 안 마감된 정규전.
 *  (2차) 강함·약함 표시 없음(승률만으로 못 가린다) · 카드 모양 통일(이름 / 전적 / 기록 칸 한 줄) ·
 *  기록 = 하루 평균(그 상대와 붙은 날 수로 나눔) 득점·리바·어시·스틸·블록·턴오버 + 야투율. 많이 만난 상대부터.
 *  (3차) 자리 = 요약 탭 · 카드 줄은 가로로 밀어 넘긴다(운영진 요청 — 가로 밀기 금지 규칙의 예외). */
export function VsTeamsStrip({ vs = [] }: { vs?: VsTeamRow[] }) {
  const list = [...vs].filter(t => t.games > 0).sort((a, b) => b.games - a.games || a.name.localeCompare(b.name))
  const avg = (v: number, n: number) => (n > 0 ? (v / n).toFixed(1) : '0.0')
  if (list.length === 0) return null
  return (
    <section className="mt-16px" aria-label="상대팀별 전적">
      <div className="flex items-baseline justify-between gap-8px mb-8px">
        <p className="t-label font-black" style={{ color: 'var(--mm-yellow-strong)' }}>상대팀별 전적</p>
        <p className="text-[12px] font-semibold break-keep" style={{ color: 'var(--mm-muted)' }}>기록은 하루 평균{list.length > 1 ? ' · 옆으로 넘겨 보기' : ''}</p>
      </div>
      <div className="-mx-16px sm:-mx-24px px-16px sm:px-24px flex gap-8px overflow-x-auto snap-x snap-mandatory scroll-px-4 sm:scroll-px-5 pb-8px" tabIndex={0} role="region" aria-label="상대팀 카드 — 옆으로 넘겨 보기">
        {list.map(t => {
          const rate = t.wins + t.losses > 0 ? `${Math.round(t.wins / (t.wins + t.losses) * 100)}%` : '—'
          const cells: [string, string][] = [
            ['득점', avg(t.pts, t.days)], ['리바', avg(t.reb, t.days)], ['어시', avg(t.ast, t.days)],
            ['스틸', avg(t.stl, t.days)], ['블록', avg(t.blk, t.days)], ['턴오버', avg(t.tov, t.days)],
            ['야투율', t.fga > 0 ? `${Math.round(t.fgm / t.fga * 100)}%` : '—'],
          ]
          return (
            <div key={`${t.id}::${t.name}`} className="snap-start shrink-0 w-[19rem] max-w-[calc(100vw-4rem)] flex flex-col gap-8px px-16px py-8px rounded-[var(--mm-radius-ctl)]"
              style={{ background: 'var(--mm-panel-alt)', boxShadow: 'inset 0 0 0 1px var(--mm-rule)' }}>
              <span className="flex items-center gap-8px">
                <span className="font-bold text-sm whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>vs {t.name}</span>
                <span className="ml-auto text-xs font-semibold tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{t.days}일 · {t.games}경기</span>
              </span>
              <span className="text-xs font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>
                {t.wins}승 {t.losses}패 {t.draws}무 · 승률 {rate}
              </span>
              <span className="grid grid-cols-7 gap-4px pt-8px" style={{ borderTop: '1px solid var(--mm-rule)' }}>
                {cells.map(([label, v]) => (
                  <span key={label} className="flex flex-col items-center">
                    <span className="text-[12px] font-semibold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{label}</span>
                    <b className="text-sm tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{v}</b>
                  </span>
                ))}
              </span>
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** 일별 표 — 내가 뛴 팀이 둘 이상이면 날짜 아래 짧은 팀 이름. */
export function DailyByTeam({ rows, hrefOf, onNavigate }: { rows: DailyLogRow[]; hrefOf?: (date: string) => string; onNavigate?: () => void }) {
  const myTeams = new Set(rows.map(r => (r.team ? `${r.team.id}::${r.team.name}` : '')).filter(Boolean))
  return <DailyLogTable rows={rows} hrefOf={hrefOf} onNavigate={onNavigate} showTeam={myTeams.size > 1} />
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
    <div className="px-16px py-16px">
      <div className="flex items-center justify-between mb-8px">
        <p className="t-label font-black" style={{ color: 'var(--mm-yellow-strong)' }}>일별 기록</p>
        {pages > 1 && (
          <div className="flex items-center gap-4px" role="group" aria-label="일별 기록 쪽 넘기기">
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
                  onClick={hrefOf && g.date ? e => { openReport(e.currentTarget, g.date!); onNavigate?.(); router.push(hrefOf(g.date!)) } : undefined}>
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
