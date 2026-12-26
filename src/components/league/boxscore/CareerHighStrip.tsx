'use client'
// 일별 박스스코어 맨 위 「커리어 하이」(2026-12-26 운영진) — 그날 하루 합계가 그 선수의 지난 최고를 넘은 부문.
//   정본 계산 = lib/stats/dayBests.ts 의 pickCareerHighs(지난 경기일 3일 이상인 선수만). 없으면 아무것도 안 그린다.
import { useEffect, useState } from 'react'
import { Trophy } from 'lucide-react'
import Avatar from '@/components/league/ui/Avatar'
import type { CareerHigh } from '@/lib/stats/dayBests'

type P = { player_id: string; name: string; photo_url?: string | null }

export default function CareerHighStrip({ leagueId, date, players, onPick }: {
  leagueId: string; date: string; players: P[]; onPick?: (id: string, name: string) => void
}) {
  const [highs, setHighs] = useState<CareerHigh[]>([])
  useEffect(() => {
    let alive = true
    fetch(`/api/leagues/${leagueId}/career-highs?date=${date}`)
      .then(r => (r.ok ? r.json() : { highs: [] }))
      .then(j => { if (alive) setHighs(j.highs ?? []) })
      .catch(() => {})
    return () => { alive = false }
  }, [leagueId, date])

  const byId = new Map(players.map(p => [p.player_id, p]))
  const rows = new Map<string, CareerHigh[]>()
  for (const h of highs) { if (!byId.has(h.player_id)) continue; rows.set(h.player_id, [...(rows.get(h.player_id) ?? []), h]) }
  if (rows.size === 0) return null

  return (
    <div className="px-16px lg:px-24px py-16px space-y-8px" style={{ borderBottom: '1px solid var(--mm-rule)' }}>
      <p className="flex items-center gap-8px text-sm font-bold text-[color:var(--mm-ink)]">
        <Trophy size={16} style={{ color: 'var(--mm-yellow, #f5c400)' }} aria-hidden /> 커리어 하이 갱신
      </p>
      <ul className="grid gap-8px sm:grid-cols-2">
        {[...rows.entries()].map(([pid, list]) => {
          const p = byId.get(pid)!
          return (
            <li key={pid}>
              <button type="button" onClick={() => onPick?.(pid, p.name)}
                className="w-full min-h-11 flex items-center gap-8px text-left rounded-[var(--mm-radius-ctl)] px-2 py-2"
                style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }}>
                <Avatar src={p.photo_url ?? null} name={p.name} size={32} decorative />
                <span className="font-bold text-sm whitespace-nowrap text-[color:var(--mm-ink)]">{p.name}</span>
                <span className="flex flex-wrap gap-x-8px gap-y-1 text-xs break-keep text-[color:var(--mm-ink-soft)]">
                  {list.map(h => (
                    <span key={h.key} className="whitespace-nowrap">
                      {h.title} <b className="text-[color:var(--mm-ink)]">{h.value}</b> (종전 {h.prev})
                    </span>
                  ))}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
