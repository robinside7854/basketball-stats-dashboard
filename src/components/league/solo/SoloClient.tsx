'use client'
// 선수 개인 프로필 홈의 누르는 조각 (2026-12-26) — 대회 카드(펼치기)와 대회별 추이(지표 판).
import { useState } from 'react'
import Link from 'next/link'
import { ChevronDown, PlayCircle, BarChart2 } from 'lucide-react'
import { SegBoard } from '@/components/league/ui/SegBoard'
import { tournamentShortName } from '@/lib/tournament/shortName'
import type { SoloGame, SoloTournament } from '@/lib/solo/profile'
import { per } from '@/lib/solo/format'

const card = { background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)' } as const
const md = (iso: string) => `${Number(iso.slice(5, 7))}.${Number(iso.slice(8, 10))}`

function period(t: SoloTournament): string {
  if (!t.start) return ''
  const y = t.start.slice(2, 4)
  return !t.end || t.end === t.start ? `${y}.${md(t.start)}` : `${y}.${md(t.start)} ~ ${md(t.end)}`
}

function GameRow({ g, base, playerId }: { g: SoloGame; base: string; playerId: string }) {
  const won = g.ourScore > g.oppScore, lost = g.ourScore < g.oppScore
  const l = g.line
  return (
    <li className="py-16px space-y-8px" style={{ borderTop: '1px solid var(--mm-rule)' }}>
      <div className="flex items-center justify-between gap-8px flex-wrap">
        <p className="min-w-0 text-sm font-bold break-keep" style={{ color: 'var(--mm-ink)' }}>
          <span className="whitespace-nowrap tabular-nums" style={{ color: 'var(--mm-ink-soft)' }}>{md(g.date)}</span>
          {g.round_label && <span className="whitespace-nowrap"> · {g.round_label}</span>}
          <span className="whitespace-nowrap"> · vs {g.oppName}</span>
        </p>
        {g.complete ? (
          <p className="shrink-0 text-sm font-black tabular-nums whitespace-nowrap" style={{ color: won ? 'var(--mm-positive-fg)' : lost ? 'var(--mm-negative-fg)' : 'var(--mm-ink-soft)' }}>
            {g.ourScore} : {g.oppScore} {won ? '승' : lost ? '패' : '무'}
          </p>
        ) : (
          <p className="shrink-0 text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{g.recorded ? '기록 중' : '기록 대기'}</p>
        )}
      </div>
      {g.recorded && (
        <div className="flex items-center justify-between gap-8px flex-wrap">
          <p className="text-sm tabular-nums break-keep" style={{ color: 'var(--mm-ink)' }}>
            <b className="whitespace-nowrap">{l.pts}점</b>
            <span className="whitespace-nowrap"> · 리바 {l.reb}</span>
            <span className="whitespace-nowrap"> · 어시 {l.ast}</span>
            <span className="whitespace-nowrap"> · 스틸 {l.stl}</span>
            <span className="whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}> · 야투 {l.fgm}/{l.fga}</span>
          </p>
          <div className="mm-seg gap-8px shrink-0">
            {g.hasVideo && (
              <Link href={`${base}/highlights?date=${g.date}&player=${playerId}`}
                className="mm-press inline-flex items-center justify-center gap-4px min-h-11 px-3 text-xs font-bold whitespace-nowrap rounded-[var(--mm-radius-ctl)]"
                style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)' }}>
                <PlayCircle size={14} aria-hidden />장면
              </Link>
            )}
            <Link href={`${base}/boxscore/${g.date}?game=${g.id}`}
              className="mm-press inline-flex items-center justify-center gap-4px min-h-11 px-3 text-xs font-bold whitespace-nowrap rounded-[var(--mm-radius-ctl)]"
              style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-ink-soft)', border: '1px solid var(--mm-rule)' }}>
              <BarChart2 size={14} aria-hidden />기록지
            </Link>
          </div>
        </div>
      )}
    </li>
  )
}

export function SoloTournamentCard({ t, base, playerId, defaultOpen }: { t: SoloTournament; base: string; playerId: string; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  const rec = t.wins + t.losses > 0 ? `${t.wins}승 ${t.losses}패` : ''
  return (
    <section className="px-16px lg:px-24px" style={card}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)}
        className="w-full min-h-11 py-16px flex items-center justify-between gap-8px text-left">
        <span className="min-w-0 space-y-4px">
          <span className="block text-base font-black break-keep" style={{ color: 'var(--mm-ink)' }}>{tournamentShortName(t.name, t.year)}</span>
          <span className="block text-xs font-bold tabular-nums break-keep" style={{ color: 'var(--mm-muted)' }}>
            <span className="whitespace-nowrap">{period(t)}</span>
            {rec && <span className="whitespace-nowrap"> · 팀 {rec}</span>}
            {t.placement && <span className="whitespace-nowrap"> · {t.placement}</span>}
            {t.gp > 0 && <span className="whitespace-nowrap"> · 경기당 {per(t.total.pts, t.gp)}점</span>}
          </span>
        </span>
        <ChevronDown size={18} aria-hidden className="shrink-0 transition-transform" style={{ color: 'var(--mm-muted)', transform: open ? 'rotate(180deg)' : undefined }} />
      </button>
      {open && (
        t.games.length === 0
          ? <p className="pb-16px text-sm" style={{ color: 'var(--mm-muted)' }}>등록된 경기 없음</p>
          : <ul className="list-none m-0 p-0">{t.games.map(g => <GameRow key={g.id} g={g} base={base} playerId={playerId} />)}</ul>
      )}
    </section>
  )
}

const METRICS = [
  { key: 'pts', label: '득점' }, { key: 'reb', label: '리바운드' }, { key: 'ast', label: '어시스트' }, { key: 'stl', label: '스틸' }, { key: 'fg', label: '야투율' },
] as const
type MetricKey = typeof METRICS[number]['key']

/** 대회마다 경기당 값 — 왼쪽이 오래된 대회. 비교 대상은 지난 대회의 나 */
export function SoloTrend({ tournaments }: { tournaments: SoloTournament[] }) {
  const [metric, setMetric] = useState<MetricKey>('pts')
  const rows = tournaments.filter(t => t.gp > 0).slice().reverse().slice(-8)
  if (rows.length < 2) return null
  const val = (t: SoloTournament) => metric === 'fg'
    ? (t.total.fga > 0 ? t.total.fgm / t.total.fga * 100 : 0)
    : t.total[metric] / t.gp
  const vals = rows.map(val)
  const max = Math.max(...vals, 0.0001)
  const best = Math.max(...vals)
  const last = vals[vals.length - 1], prev = vals[vals.length - 2]
  const diff = last - prev
  const unit = metric === 'fg' ? '%p' : ''
  return (
    <section className="p-16px lg:px-24px space-y-16px" style={card}>
      <div className="space-y-8px">
        <h2 className="text-base font-black" style={{ color: 'var(--mm-ink)' }}>대회별 추이</h2>
        <SegBoard items={METRICS.map(m => ({ key: m.key, label: m.label }))} value={metric} onChange={setMetric} ariaLabel="추이 지표" full size="sm" />
      </div>
      <p className="text-sm font-bold break-keep" style={{ color: 'var(--mm-ink-soft)' }}>
        <span className="whitespace-nowrap">지난 대회보다 </span>
        <b className="whitespace-nowrap tabular-nums" style={{ color: diff > 0 ? 'var(--mm-positive-fg)' : diff < 0 ? 'var(--mm-negative-fg)' : 'var(--mm-ink)' }}>
          {diff > 0 ? '▲' : diff < 0 ? '▼' : '–'} {Math.abs(diff).toFixed(1)}{unit}
        </b>
      </p>
      <div className="grid items-end gap-8px" style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))` }} role="img"
        aria-label={`대회별 ${METRICS.find(m => m.key === metric)?.label} — ${rows.map((t, i) => `${tournamentShortName(t.name, t.year)} ${vals[i].toFixed(1)}`).join(', ')}`}>
        {rows.map((t, i) => (
          <div key={t.id} className="min-w-0 flex flex-col items-center gap-4px">
            <span className="text-sm font-black tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{vals[i].toFixed(1)}</span>
            <div className="w-full max-w-12 flex items-end" style={{ height: 96 }}>
              <div className="w-full" style={{
                height: `${Math.max(4, vals[i] / max * 100)}%`, borderRadius: '4px 4px 0 0',
                background: vals[i] === best ? 'var(--mm-yellow)' : 'var(--mm-ink)',
                boxShadow: vals[i] === best ? 'inset 0 0 0 1px var(--mm-ink)' : undefined,
              }} />
            </div>
            <span className="text-xs font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{t.end ? `${t.end.slice(2, 4)}.${t.end.slice(5, 7)}` : ''}</span>
          </div>
        ))}
      </div>
      <p className="text-xs break-keep" style={{ color: 'var(--mm-muted)' }}>경기당 기준 · 노란 막대 = 가장 좋았던 대회</p>
    </section>
  )
}
