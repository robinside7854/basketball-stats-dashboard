'use client'
// 선수 카드 우승 반지(2026-12-03 운영진) — 그 선수가 정규로 뛴 팀이 분기 우승한 횟수.
//   재료 = GET /champions(팀 탭 트로피와 같은 정본 computeQuarterStandings) × detail team_history(분기·팀 이름 — 같은 정체성 resolver).
//   비정규로 뛴 분기는 반지에 넣지 않는다. 반지마다 분기와 그 팀 승률.
import { useEffect, useState } from 'react'
import type { TeamHistoryEntry } from '@/components/league/player/PlayerTeamLine'

type Champ = { quarter_id: string; label: string; pending?: boolean; teams: { name: string; W: number; L: number; D: number }[] }
const cache = new Map<string, Promise<Champ[]>>()
function loadChampions(leagueId: string) {
  let p = cache.get(leagueId)
  if (!p) {
    p = fetch(`/api/leagues/${leagueId}/champions`).then(r => r.ok ? r.json() : { champions: [] }).then(j => (j.champions ?? []) as Champ[]).catch(() => [])
    cache.set(leagueId, p)
  }
  return p
}

function Ring() {
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden>
      <ellipse cx="17" cy="21" rx="11" ry="9" fill="none" stroke="#b8860b" strokeWidth="4" />
      <ellipse cx="17" cy="21" rx="11" ry="9" fill="none" stroke="#f5c95c" strokeWidth="2" />
      <path d="M11 9 L17 4 L23 9 L17 15 Z" fill="#f5c95c" stroke="#b8860b" strokeWidth="1.2" />
      <path d="M14 9 L17 6.5 L20 9 L17 12 Z" fill="#fff8dc" />
    </svg>
  )
}

export default function ChampionRings({ leagueId, history, className = '' }: { leagueId: string; history: TeamHistoryEntry[]; className?: string }) {
  const [champs, setChamps] = useState<Champ[] | null>(null)
  useEffect(() => { let alive = true; loadChampions(leagueId).then(c => { if (alive) setChamps(c) }); return () => { alive = false } }, [leagueId])
  if (!champs) return null
  const rings = history.flatMap(h => {
    if (!h.is_regular || !h.team_name) return []
    const c = champs.find(x => x.quarter_id === h.quarter_id && !x.pending)
    const t = c?.teams.find(t => t.name === h.team_name)
    if (!c || !t) return []
    const games = t.W + t.L + t.D
    return [{ label: c.label, team: t.name, rate: games > 0 ? Math.round((t.W / games) * 1000) / 10 : 0, rec: `${t.W}승 ${t.L}패${t.D ? ` ${t.D}무` : ''}` }]
  })
  if (rings.length === 0) return null
  return (
    <div className={`rounded-sm px-2.5 py-2 ${className}`} style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }}>
      <p className="text-xs font-black mb-1.5 break-keep" style={{ color: 'var(--mm-yellow-strong)' }}>
        우승 반지 <span className="tabular-nums whitespace-nowrap">{rings.length}개</span>
      </p>
      <ul className="flex flex-wrap gap-x-3 gap-y-2">
        {rings.map(r => (
          <li key={r.label} className="flex items-center gap-1.5" title={`${r.label} ${r.team} 우승 · ${r.rec}`}>
            <Ring />
            <span className="flex flex-col leading-tight">
              <span className="text-xs font-black tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{r.label}</span>
              <span className="text-xs tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>승률 {r.rate}%</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
