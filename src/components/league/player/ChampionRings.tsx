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

export function Ring({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" aria-hidden>
      <ellipse cx="17" cy="21" rx="11" ry="9" fill="none" stroke="#b8860b" strokeWidth="4" />
      <ellipse cx="17" cy="21" rx="11" ry="9" fill="none" stroke="#f5c95c" strokeWidth="2" />
      <path d="M11 9 L17 4 L23 9 L17 15 Z" fill="#f5c95c" stroke="#b8860b" strokeWidth="1.2" />
      <path d="M14 9 L17 6.5 L20 9 L17 12 Z" fill="#fff8dc" />
    </svg>
  )
}

/** 정규로 뛴 팀이 우승한 분기 id 집합(2026-12-03 운영진 — 유니폼 오른쪽 아래 반지) */
export function useChampionQuarters(leagueId: string | undefined, history: TeamHistoryEntry[]) {
  const [champs, setChamps] = useState<Champ[] | null>(null)
  useEffect(() => { if (!leagueId) return; let alive = true; loadChampions(leagueId).then(c => { if (alive) setChamps(c) }); return () => { alive = false } }, [leagueId])
  const won = new Set<string>()
  for (const h of history) {
    if (!champs || !h.is_regular || !h.team_name) continue
    const c = champs.find(x => x.quarter_id === h.quarter_id && !x.pending)
    if (c?.teams.some(t => t.name === h.team_name)) won.add(h.quarter_id)
  }
  return won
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
    return [{ label: c.label, team: t.name, rec: `${t.W}승 ${t.L}패${t.D ? ` ${t.D}무` : ''}` }]
  })
  // 2026-12-03 운영진: 「분기 우승반지」 · 한 줄 · 위 분기 아래 반지(승률 없음) · 없으면 「없음」
  return (
    <div className={`rounded-sm px-8px py-8px ${className}`} style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }}>
      <p className="text-xs font-black break-keep" style={{ color: 'var(--mm-yellow-strong)' }}>
        분기 우승반지 <span className="tabular-nums whitespace-nowrap" style={rings.length ? undefined : { color: 'var(--mm-muted)' }}>{rings.length ? `${rings.length}개` : '없음'}</span>
      </p>
      {rings.length > 0 && (
        <ul className="flex flex-nowrap gap-16px mt-8px" aria-label="분기 우승반지">
          {rings.map(r => (
            <li key={r.label} className="flex flex-col items-center" title={`${r.label} ${r.team} 우승 · ${r.rec}`}>
              <span className="text-xs font-black tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{r.label}</span>
              <Ring />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
