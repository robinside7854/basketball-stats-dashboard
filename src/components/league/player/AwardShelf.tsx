'use client'
// 선수 카드 「수상」 줄 (2026-12-11 운영진) — 분기별 소속 바로 아래.
//   시즌 MVP(금색 칸 · 맨 앞) + 끝난 분기 시상식 1위(「26.3Q 득점왕」). 재료 GET /awards?playerId=(정본 lib/stats/awardWinners).
//   상이 하나도 없으면 줄을 그리지 않는다.
import { useEffect, useState } from 'react'
import { Crown, Medal } from 'lucide-react'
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

export default function AwardShelf({ leagueId, playerId, className = '' }: { leagueId: string; playerId: string; className?: string }) {
  const [awards, setAwards] = useState<PlayerAward[] | null>(null)
  useEffect(() => {
    let alive = true
    setAwards(null)
    load(leagueId, playerId).then(a => { if (alive) setAwards(a) })
    return () => { alive = false }
  }, [leagueId, playerId])
  if (!awards || awards.length === 0) return null
  return (
    <ul className={`flex flex-wrap gap-1.5 ${className}`} aria-label="수상">
      {awards.map(a => {
        const mvp = a.kind === 'mvp'
        return (
          <li key={`${a.label}-${a.kind}`}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-black whitespace-nowrap rounded-[var(--mm-radius-chip)]"
            style={mvp
              ? { background: 'var(--mm-yellow)', color: 'var(--mm-ink)', border: '1px solid color-mix(in srgb, var(--mm-yellow) 70%, var(--mm-ink))' }
              : { background: 'var(--mm-yellow-soft)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)' }}>
            {mvp ? <Crown size={14} strokeWidth={2.6} aria-hidden /> : <Medal size={14} strokeWidth={2.4} aria-hidden />}
            <span className="tabular-nums font-bold" style={{ color: mvp ? 'var(--mm-ink)' : 'var(--mm-muted)' }}>{a.label}</span>
            {a.title}
          </li>
        )
      })}
    </ul>
  )
}
