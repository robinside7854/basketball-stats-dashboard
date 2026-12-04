// 선수 카드 머리의 소속팀 (2026-10-16 사용자 피드백 — 「카드 어디에도 소속팀이 없다」).
//   · PlayerTeamLine — 현 소속팀(지금 분기 기준)을 가장 먼저 크게: 팀 색 점 + 팀명, 비정규면 「비정규」.
//   · PlayerTeamHistory — 분기별 소속을 분기마다 한 칸(팀 색 띠 + 분기 + 팀명). 지금 분기는 노란 테두리.
//   데이터는 detail 라우트의 current_team / team_history — 팀명은 (team_id, quarter_id) 정체성으로 이미 풀려 온다.
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import Chip from '@/components/league/ui/Chip'
import { Jersey } from '@/components/league/ui/Jersey'
import { Ring, useChampionQuarters } from '@/components/league/player/ChampionRings'

export interface TeamHistoryEntry {
  quarter_id: string
  /** `26.3Q` */
  label: string
  /** 분기 소속은 있는데 팀이 비어 있으면(비정규) null */
  team_name: string | null
  color: string | null
  is_regular: boolean
}
export type CurrentTeam = TeamHistoryEntry

function Dot({ color, size = 10 }: { color: string | null; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-block shrink-0 rounded-full"
      style={{ width: size, height: size, background: color ?? 'var(--mm-muted)', border: '1px solid var(--mm-rule)' }}
    />
  )
}

export default function PlayerTeamLine({ team, className = '' }: { team: CurrentTeam; className?: string }) {
  return (
    <div className={`flex items-center gap-1.5 flex-wrap min-w-0 ${className}`}>
      <Dot color={team.color} size={12} />
      <span className="font-jersey text-lg sm:text-xl font-black leading-tight break-keep" style={{ color: 'var(--mm-ink)' }}>
        {team.team_name ?? '소속 팀 없음'}
      </span>
      {!team.is_regular && <Chip tone="accent">비정규</Chip>}
      <span className="sr-only">{team.label} 소속</span>
    </div>
  )
}

// 2026-10-26 운영진: 한 줄 글자 + 작은 색 점은 읽기 어렵다 → 분기마다 한 칸씩 나란히(팀 색 띠 + 분기 + 팀명), 지금 분기는 테두리.
//   같은 팀이 이어지면 같은 색 칸이 붙어 보여 「언제 팀이 바뀌었나」가 한눈에 보인다.
export function PlayerTeamHistory({
  history, currentQuarterId, leagueId, className = '',
}: { history: TeamHistoryEntry[]; currentQuarterId: string | null; leagueId?: string; className?: string }) {
  const won = useChampionQuarters(leagueId, history)
  // 지금 분기 한 칸만 먼저, 나머지는 펼쳐 본다(2026-12-04 운영진 — 머리가 길었다). 우승 횟수는 접힌 줄에도 보인다
  const [open, setOpen] = useState(false)
  const nowEntry = history.find(h => h.quarter_id === currentQuarterId) ?? history[history.length - 1]
  if (!open && history.length > 1) {
    const color = nowEntry.color ?? 'var(--mm-muted)'
    return (
      <div className={`flex items-center gap-2 min-w-0 ${className}`}>
        <span className="relative inline-block shrink-0">
          <Jersey color={color} />
          {won.has(nowEntry.quarter_id) && <span className="absolute -right-3.5 -bottom-1.5"><Ring size={22} /></span>}
        </span>
        <span className="min-w-0 break-keep text-sm font-black" style={{ color: 'var(--mm-ink)' }}>
          <span className="text-xs font-bold tabular-nums whitespace-nowrap mr-1" style={{ color: 'var(--mm-muted)' }}>{nowEntry.label}</span>
          {nowEntry.team_name ?? '—'}{!nowEntry.is_regular && <span className="text-xs font-bold ml-1" style={{ color: 'var(--mm-muted)' }}>비정규</span>}
        </span>
        <button type="button" onClick={() => setOpen(true)} aria-expanded={false}
          className="ml-auto shrink-0 inline-flex items-center gap-1 min-h-11 px-2.5 rounded-[var(--mm-radius-ctl)] text-xs font-bold cursor-pointer whitespace-nowrap"
          style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', color: 'var(--mm-ink-soft)' }}>
          {won.size > 0 && <span className="inline-flex items-center gap-0.5" style={{ color: 'var(--mm-yellow-strong)' }}><Ring size={16} />{won.size}</span>}
          분기별 소속 <ChevronDown size={14} aria-hidden />
        </button>
      </div>
    )
  }
  return (
    <ol className={`grid gap-1.5 min-w-0 ${className}`} aria-label="분기별 소속"
      style={{ gridTemplateColumns: `repeat(${Math.min(history.length, 4)}, minmax(0, 1fr))` }}>
      {history.map(h => {
        const now = h.quarter_id === currentQuarterId
        const color = h.color ?? 'var(--mm-muted)'
        return (
          <li key={h.quarter_id} className="min-w-0 flex flex-col items-center text-center px-1 py-1.5 rounded-sm"
            aria-current={now ? 'true' : undefined}
            style={{ outline: now ? '1.5px solid var(--mm-yellow-strong)' : undefined, outlineOffset: -1 }}>
            {/* 유니폼 그림(2026-12-03 운영진) — 흰 팀도 보이게 회색 테두리(Jersey). 위에 분기 */}
            <span className="text-xs font-bold tabular-nums whitespace-nowrap mb-0.5" style={{ color: 'var(--mm-muted)' }}>{h.label}</span>
            <span className="relative inline-block">
              <Jersey color={color} />
              {/* 분기 우승 = 유니폼 오른쪽 아래 반지(2026-12-03 운영진 — 따로 된 「우승반지」 칸을 합침) */}
              {won.has(h.quarter_id) && (
                <span className="absolute -right-3.5 -bottom-1.5" title={`${h.label} 우승`}>
                  <Ring size={22} /><span className="sr-only">{h.label} 우승</span>
                </span>
              )}
            </span>
            <span className="block font-black mt-1 leading-tight break-keep" style={{ color: 'var(--mm-ink)', fontSize: 13 }}>
              {h.team_name ?? '—'}
            </span>
            {!h.is_regular && <span className="block text-xs" style={{ color: 'var(--mm-muted)' }}>비정규</span>}
          </li>
        )
      })}
    </ol>
  )
}
