'use client'
// 선수 카드 「수상」 탭 (2026-12-26 운영진 「개인 수상 실적도 따로 탭에서」) — 고른 기간과 상관없이 지금까지 받은 상 전부.
//   시즌 시상(MVP·퍼스트팀·DPOY·신인왕…) → 분기 우승 반지 → 분기 기록상(1위) → 개근상 → 구역별 득점(3위까지).
//   재료 = AwardShelf.tsx 의 usePlayerAwards(GET /awards) + 우승 반지는 useChampionQuarters.
import type { ReactNode } from 'react'
import { AwardIcon } from '@/lib/stats/awardIcons'
import { MEDAL, usePlayerAwards } from '@/components/league/player/AwardShelf'
import { Ring, useChampionQuarters } from '@/components/league/player/ChampionRings'
import type { TeamHistoryEntry } from '@/components/league/player/PlayerTeamLine'
import type { PlayerAward } from '@/lib/stats/awardWinners'
import EmptyState from '@/components/league/ui/EmptyState'
import BouncingBall from '@/components/league/ui/BouncingBall'

const cardStyle = { background: 'var(--mm-panel-alt)', borderRadius: 'var(--mm-radius-ctl)' } as const

function Block({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="mb-8px text-sm font-black whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>
        {title}<span className="ml-4px text-xs font-bold tabular-nums" style={{ color: 'var(--mm-muted)' }}>{count}</span>
      </h3>
      {children}
    </section>
  )
}

/** 같은 상 묶음 한 줄 — 그림 · 상 이름 · 받은 분기 칩 */
function Row({ kind, rank, title, labels }: { kind: string; rank: number; title: string; labels: string[] }) {
  const m = MEDAL[rank] ?? MEDAL[3]
  return (
    <li className="flex items-center gap-8px p-8px" style={cardStyle}>
      <span className="inline-flex shrink-0 items-center justify-center rounded-full" style={{ width: 32, height: 32, background: m.bg, boxShadow: `0 0 0 1px ${m.edge}`, color: 'var(--mm-ink)' }}>
        <AwardIcon award={kind} size={17} strokeWidth={2.4} aria-hidden />
      </span>
      <span className="text-sm font-bold whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{title}</span>
      <span className="ml-auto flex flex-wrap justify-end gap-4px">
        {labels.map(l => (
          <span key={l} className="px-8px py-4px text-xs font-bold leading-none tabular-nums whitespace-nowrap" style={{ background: 'var(--mm-panel)', color: 'var(--mm-ink-soft)', borderRadius: 999 }}>{l}</span>
        ))}
      </span>
    </li>
  )
}

function rows(list: PlayerAward[], name: (a: PlayerAward) => string) {
  const m = new Map<string, { kind: string; rank: number; title: string; labels: string[] }>()
  for (const a of list) {
    const k = `${a.kind}:${a.rank}`
    const r = m.get(k) ?? { kind: a.kind, rank: a.rank, title: name(a), labels: [] }
    r.labels.push(a.label)
    m.set(k, r)
  }
  return [...m.values()].sort((x, y) => x.rank - y.rank || y.labels.length - x.labels.length)
}

export default function PlayerAwardsTab({ leagueId, playerId, history }: { leagueId: string; playerId: string; history: TeamHistoryEntry[] }) {
  const awards = usePlayerAwards(leagueId, playerId)
  const won = useChampionQuarters(leagueId, history)
  if (!awards) return <div className="flex justify-center py-24px"><BouncingBall /></div>

  const rings = history.filter(h => won.has(h.quarter_id))
  const season = awards.filter(a => a.group === 'mvp' || a.group === 'honor' || a.group === 'season')
  const record = rows(awards.filter(a => a.group === 'record'), a => a.title)
  const perfect = rows(awards.filter(a => a.group === 'perfect'), a => a.title)
  const shot = rows(awards.filter(a => a.group === 'shot'), a => `${a.title.replace(' 득점왕', '')} ${a.rank}위`)
  const total = awards.length + rings.length
  if (total === 0) return <div className="px-16px py-24px"><EmptyState title="아직 받은 상이 없어요" /></div>

  return (
    <div className="space-y-24px px-16px py-16px sm:px-24px">
      <p className="flex items-baseline gap-8px whitespace-nowrap">
        <span className="text-sm font-bold" style={{ color: 'var(--mm-ink-soft)' }}>지금까지 받은 상</span>
        <span className="text-2xl font-black leading-none tabular-nums" style={{ color: 'var(--mm-ink)' }}>{total}</span>
      </p>

      {season.length > 0 && (
        // 작은 칸 한 줄(폰 4칸 · 태블릿↑ 6칸, 2026-12-26 운영진 「박스가 너무 크다」)
        <Block title="시즌 시상" count={season.length}>
          <ul className="grid grid-cols-4 gap-4px sm:grid-cols-6 sm:gap-8px">
            {season.map(a => {
              const mvp = a.group === 'mvp'
              return (
                <li key={`${a.group}:${a.kind}:${a.label}`} className="flex min-w-0 flex-col items-center gap-4px px-4px py-8px text-center"
                  style={{ borderRadius: 'var(--mm-radius-ctl)', background: mvp ? 'var(--mm-yellow)' : 'var(--mm-ink)', color: mvp ? 'var(--mm-ink)' : '#fff' }}>
                  <span className="inline-flex items-center justify-center rounded-full"
                    style={{ width: 32, height: 32, background: mvp ? 'var(--mm-ink)' : 'var(--mm-yellow)', color: mvp ? 'var(--mm-yellow)' : 'var(--mm-ink)' }}>
                    <AwardIcon award={a.kind} size={18} strokeWidth={2.3} aria-hidden />
                  </span>
                  <span className="flex flex-1 items-center break-keep text-xs font-black leading-tight tracking-tight">{a.group === 'season' ? `시즌 ${a.title}` : a.title}</span>
                  <span className="text-xs font-semibold leading-none tabular-nums" style={{ opacity: 0.8 }}>{a.label.slice(0, 4)}</span>
                </li>
              )
            })}
          </ul>
        </Block>
      )}

      {rings.length > 0 && (
        <Block title="분기 우승" count={rings.length}>
          <ul className="grid grid-cols-2 gap-8px sm:grid-cols-3">
            {rings.map(h => (
              <li key={h.quarter_id} className="flex min-w-0 items-center gap-8px p-8px" style={cardStyle}>
                <span className="shrink-0"><Ring size={32} /></span>
                <span className="min-w-0 leading-tight">
                  <span className="block text-xs font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{h.label}</span>
                  <span className="block text-sm font-black whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{h.team_name}</span>
                </span>
              </li>
            ))}
          </ul>
        </Block>
      )}

      {record.length > 0 && (
        <Block title="분기 기록상" count={record.reduce((n, r) => n + r.labels.length, 0)}>
          <ul className="grid gap-8px sm:grid-cols-2">{record.map(r => <Row key={`${r.kind}:${r.rank}`} {...r} />)}</ul>
        </Block>
      )}
      {perfect.length > 0 && (
        <Block title="개근상" count={perfect[0].labels.length}>
          <ul className="grid gap-8px">{perfect.map(r => <Row key={r.kind} {...r} />)}</ul>
        </Block>
      )}
      {shot.length > 0 && (
        <Block title="분기 구역별 득점 · 3위까지" count={shot.reduce((n, r) => n + r.labels.length, 0)}>
          <ul className="grid gap-8px sm:grid-cols-2">{shot.map(r => <Row key={`${r.kind}:${r.rank}`} {...r} />)}</ul>
        </Block>
      )}
    </div>
  )
}
