'use client'
// 선수 카드 수상 재료(usePlayerAwards — GET /awards?playerId=, 정본 lib/stats/awardWinners · 한 번 받은 것을 나눠 씀)
//   + 플레이스타일 코트 그림 아래 「구역별 득점 수상」 알약(ZoneAwards, 3위까지 메달 색 · 누르면 받은 분기 툴팁).
//   머리의 수상 줄은 2026-12-26 운영진 결정으로 뺐다 — 수상은 「수상」 탭(PlayerAwardsTab)에서 본다. 되살리지 말 것.
import { useEffect, useState } from 'react'
import { AwardIcon } from '@/lib/stats/awardIcons'
import InfoTip from '@/components/league/ui/InfoTip'
import type { PlayerAward } from '@/lib/stats/awardWinners'

const cache = new Map<string, Promise<PlayerAward[]>>()
function load(leagueId: string, playerId: string) {
  const k = `${leagueId}:${playerId}`
  let p = cache.get(k)
  if (!p) {
    p = fetch(`/api/leagues/${leagueId}/awards?playerId=${encodeURIComponent(playerId)}`)
      .then(r => r.ok ? r.json() : { awards: [] }).then(j => (j.awards ?? []) as PlayerAward[]).catch(() => [])
    cache.set(k, p)
  }
  return p
}
export function usePlayerAwards(leagueId: string, playerId: string) {
  const [awards, setAwards] = useState<PlayerAward[] | null>(null)
  useEffect(() => {
    let alive = true
    setAwards(null)
    load(leagueId, playerId).then(a => { if (alive) setAwards(a) })
    return () => { alive = false }
  }, [leagueId, playerId])
  return awards
}

export const MEDAL: Record<number, { bg: string; edge: string }> = {
  1: { bg: 'var(--mm-yellow)', edge: 'color-mix(in srgb, var(--mm-yellow) 60%, var(--mm-ink))' },
  2: { bg: '#D5DAE1', edge: '#9AA3AF' },
  3: { bg: '#E4B48C', edge: '#B98157' },
}

type Bundle = { key: string; kind: string; rank: number; title: string; labels: string[] }
function bundle(list: PlayerAward[]): Bundle[] {
  const m = new Map<string, Bundle>()
  for (const a of list) {
    const key = `${a.kind}:${a.rank}`
    const b = m.get(key) ?? { key, kind: a.kind, rank: a.rank, title: a.title, labels: [] }
    b.labels.push(a.label)
    m.set(key, b)
  }
  return [...m.values()].sort((x, y) => x.rank - y.rank || ORDER.indexOf(x.kind) - ORDER.indexOf(y.kind))
}

const ORDER = ['lu', 'ds', 'md', 'fg3']
const SHORT: Record<string, string> = { lu: '레이업', ds: '골밑슛', md: '미드레인지', fg3: '3점슛' }
const LIMIT = 4

function Badge({ b }: { b: Bundle }) {
  const md = MEDAL[b.rank] ?? MEDAL[3]
  const full = `${b.title.replace(' 득점왕', ' 득점')} ${b.rank}위`
  return (
    <li>
      <InfoTip label={`${full} ${b.labels.length}번`} lines={[full, b.labels.join(' · ')]}
        buttonClassName="inline-flex items-center min-h-11 cursor-pointer">
        <span className="inline-flex items-center gap-1.5 h-8 pl-1 pr-2.5 rounded-full whitespace-nowrap"
          style={{ background: 'var(--mm-panel)', boxShadow: 'inset 0 0 0 1px var(--mm-rule)', color: 'var(--mm-ink)' }}>
          <span className="inline-flex items-center justify-center rounded-full shrink-0"
            style={{ width: 24, height: 24, background: md.bg, color: 'var(--mm-ink)', boxShadow: `0 0 0 1px ${md.edge}` }}>
            <AwardIcon award={b.kind} size={14} strokeWidth={2.4} aria-hidden />
          </span>
          <span className="text-xs font-bold">{SHORT[b.kind] ?? b.title} {b.rank}위</span>
          {b.labels.length > 1 && <span className="text-xs font-black tabular-nums">×{b.labels.length}</span>}
        </span>
      </InfoTip>
    </li>
  )
}

export function ZoneAwards({ leagueId, playerId }: { leagueId: string; playerId: string }) {
  const awards = usePlayerAwards(leagueId, playerId)
  const [all, setAll] = useState(false)
  const list = bundle((awards ?? []).filter(a => a.group === 'shot'))
  if (list.length === 0) return null
  const rest = list.length - LIMIT
  return (
    <div>
      <p className="text-xs font-black" style={{ color: 'var(--mm-muted)' }}>구역별 득점 수상</p>
      <ul className="flex flex-wrap items-center gap-x-8px" aria-label="구역별 득점 수상">
        {(all ? list : list.slice(0, LIMIT)).map(b => <Badge key={b.key} b={b} />)}
        {rest > 0 && (
          <li>
            <button type="button" onClick={() => setAll(v => !v)} aria-expanded={all}
              className="inline-flex items-center min-h-11 px-1 text-xs font-bold underline underline-offset-2 whitespace-nowrap"
              style={{ color: 'var(--mm-muted)' }}>
              {all ? '접기' : `+${rest}`}
            </button>
          </li>
        )}
      </ul>
    </div>
  )
}
