'use client'
// 팀별 픽 사이드바(2026-12-13 운영진) — 채팅을 끈 세션에서 PC(lg↑) 오른쪽에 붙는다.
//   팀마다(지명 순서) 팀장 · 뽑은 선수(라운드 순) · 남은 자리 수. 폰은 그리지 않는다(아래 「기록표로 보기」가 맡는다).
import { draftRounds, teamSlotCounts } from '@/lib/draft/rounds'
import { Crown } from 'lucide-react'
import { positionShortOf } from '@/lib/league/positionGroup'
import { DRAFT_TEAM_FONT } from '@/lib/league/teamShortName'

interface Team { id: string; name: string }
interface SidePick { pick_number: number; round_number: number; team_id: string; player_name: string; player_position: string | null }

export default function DraftTeamSidebar({ teams, draftOrder, picks, poolSize, leaderNames, currentTeamId }: {
  teams: Team[]
  draftOrder: string[]
  picks: SidePick[]
  poolSize: number | null
  leaderNames: Record<string, string | null | undefined>
  currentTeamId: string | null
}) {
  const ordered = [
    ...draftOrder.map(id => teams.find(t => t.id === id)).filter(Boolean) as Team[],
    ...teams.filter(t => !draftOrder.includes(t.id)),
  ]
  const by: Record<string, SidePick[]> = {}
  for (const p of picks) (by[p.team_id] ||= []).push(p)
  for (const k of Object.keys(by)) by[k].sort((a, b) => a.pick_number - b.pick_number)
  // 팀당 자리 = 풀 인원을 팀 수로 나눈 올림(남는 선수가 있으면 앞 팀이 한 명 더)
  const n = Math.max(1, ordered.length)
  const pool = poolSize ?? picks.length
  // 팀당 자리 = 풀 ÷ 팀 내림 — 남은 한 명은 직전 픽과 함께 붙으므로 빈 자리로 두지 않는다(2026-12-13)
  const base = draftRounds(pool, n)
  // 팀마다 실제로 뽑게 될 인원(마지막 라운드가 일부 팀만이면 그 팀만 한 칸 더, 2026-12-17)
  const exact = teamSlotCounts(pool, draftOrder ?? [], 'snake')
  const slotsOf = (i: number) => exact[ordered[i]?.id] ?? base

  return (
    <aside aria-label="팀별 픽"
      className="hidden lg:flex fixed top-0 right-0 bottom-0 z-30 w-[340px] flex-col bg-[var(--mm-panel)] border-l border-[var(--mm-rule)]">
      <p className="shrink-0 px-4 min-h-12 flex items-center text-base font-black text-[var(--mm-ink)] border-b border-[var(--mm-rule)] whitespace-nowrap">팀별 픽</p>
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
        {ordered.map((t, i) => {
          const list = by[t.id] ?? []
          const slots = Math.max(slotsOf(i), list.length)
          const left = slots - list.length
          const onClock = t.id === currentTeamId
          return (
            <section key={t.id} className={`rounded-xl border p-3 ${onClock ? 'border-[var(--mm-yellow-strong)] bg-[var(--mm-yellow-soft)]' : 'border-[var(--mm-rule)] bg-[var(--mm-panel-alt)]'}`}>
              <div className="flex items-baseline gap-2">
                <p className="text-xl text-[var(--mm-ink)] whitespace-nowrap" style={{ fontFamily: DRAFT_TEAM_FONT }}>{t.name}</p>
                {onClock && <span className="text-xs font-black text-[var(--mm-ink)] whitespace-nowrap">지명 중</span>}
                <p className="ml-auto text-sm font-bold whitespace-nowrap tabular-nums text-[var(--mm-ink-soft)]">
                  {left > 0 ? <>남은 자리 <span className="text-[var(--mm-ink)] font-black">{left}</span></> : '다 뽑음'}
                </p>
              </div>
              {leaderNames[t.id] && (
                <p className="mt-1 flex items-center gap-1 text-sm font-bold text-[var(--mm-ink-soft)] whitespace-nowrap">
                  <Crown size={14} aria-hidden className="shrink-0" /> 팀장 {leaderNames[t.id]}
                </p>
              )}
              <ol className="mt-2 space-y-1">
                {Array.from({ length: slots }).map((_, r) => {
                  const p = list[r]
                  return (
                    <li key={r} className={`flex items-center gap-2 min-h-8 px-2 rounded-md text-sm ${p ? 'bg-[var(--mm-panel)]' : 'border border-dashed border-[var(--mm-rule)]'}`}>
                      <span className="w-7 shrink-0 text-xs font-black text-[var(--mm-muted)] whitespace-nowrap tabular-nums">{Math.min(r + 1, base)}R</span>
                      {p ? (
                        <>
                          <span className="min-w-0 flex-1 font-bold text-[var(--mm-ink)] break-keep">{p.player_name}</span>
                          <span className="shrink-0 text-xs font-bold text-[var(--mm-ink-soft)] whitespace-nowrap">{positionShortOf(p.player_position) || '—'}</span>
                        </>
                      ) : (
                        <span className="text-xs font-bold text-[var(--mm-muted)] whitespace-nowrap">{onClock && r === list.length ? '지명 중' : '빈 자리'}</span>
                      )}
                    </li>
                  )
                })}
              </ol>
            </section>
          )
        })}
      </div>
    </aside>
  )
}
