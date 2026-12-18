'use client'
// 지명 순서판 — PC(lg↑) 진행 화면 오른쪽 칸(2026-12-14 운영진 「무대 아래 책상이 PC 에서 너무 작다 · 오른쪽 여백 활용」).
//   무대 아래 책상과 같은 내용(한 줄 = 한 라운드 · 팀마다 뽑은 선수 · 칸 사이 화살표 = 지명 순서)을 크게.
//   폰·태블릿은 그대로 무대 아래 책상(DraftCharacterBench)이 맡는다.
//   뽑힌 선수 칸 글자는 가운데 정렬(2026-12-14 운영진).
import { Fragment } from 'react'
import { ChevronLeft, ChevronRight, Crown } from 'lucide-react'
import { draftRounds } from '@/lib/draft/rounds'
import { DRAFT_TEAM_FONT } from '@/lib/league/teamShortName'
import { positionShortOf } from '@/lib/league/positionGroup'
import { textOnBg } from '@/lib/util/contrastColor'
import type { BenchPick } from './DraftCharacterBench'

interface Team { id: string; name: string; color: string; banner_color?: string }
/** 우리 팀 칸 = 초록 박스(최근 지명 노란 테와 다르게) */
export const MINE = 'outline outline-[3px] outline-[#4ade80] outline-offset-2 mm-mine-glow'

export default function DraftDeskBoard({ teams, picks, poolSize, currentTeamId, completed, snake = true, hideOrder, leaderNames, myTeamId = null }: {
  /** 지명 순서대로 */
  teams: Team[]
  picks: BenchPick[]
  poolSize: number | null
  currentTeamId: string | null
  completed: boolean
  snake?: boolean
  hideOrder?: boolean
  leaderNames: Record<string, string | null | undefined>
  /** 팀장 화면 — 우리 팀 칸을 박스로 표시(2026-12-17 운영진) */
  myTeamId?: string | null
}) {
  const byTeam: Record<string, BenchPick[]> = {}
  for (const p of picks) (byTeam[p.team_id] ||= []).push(p)
  for (const k of Object.keys(byTeam)) byTeam[k].sort((a, b) => a.pick_number - b.pick_number)
  const baseRounds = draftRounds(poolSize ?? picks.length, teams.length)
  const curRow = currentTeamId ? (byTeam[currentTeamId]?.length ?? 0) : -1
  // 팀 수보다 적게 남은 마지막 라운드(16명 · 3팀의 6R)도 팀장이 직접 뽑는다(2026-12-17 — 자동 붙임 폐지) — 그 줄은 지명 중·뽑힌 칸만 그린다
  const rounds = Math.max(baseRounds, ...Object.values(byTeam).map(l => l.length), !completed && curRow >= 0 ? curRow + 1 : 0)
  const latest = picks.reduce((m, p) => Math.max(m, p.pick_number), 0)
  const cols = ['2.25rem', ...teams.flatMap((_, i) => i === 0 ? ['minmax(0, 1fr)'] : ['12px', 'minmax(0, 1fr)'])].join(' ')

  return (
    <section aria-label="지명 순서" className="mt-3 flex-1 flex flex-col rounded-[var(--mm-radius-ctl)] bg-[#2a1a0e] border-t-4 border-[#7a4a22] p-2.5">
      <div className="flex-1 grid gap-y-1.5 items-stretch" style={{ gridTemplateColumns: cols, gridTemplateRows: `auto repeat(${rounds}, minmax(3rem, 1fr))` }}>
        {/* 머리 = 팀 이름(유니폼 색) · 팀장 */}
        <div aria-hidden />
        {teams.map((tm, i) => {
          const bg = tm.banner_color ?? tm.color
          const on = !completed && tm.id === currentTeamId
          return (
            <Fragment key={tm.id}>
              {i > 0 && <div aria-hidden />}
              <div className={`min-w-0 rounded-md px-1.5 py-1.5 text-center ${on ? 'ring-2 ring-[#ffd23f]' : ''} ${tm.id === myTeamId ? MINE : ''}`}
                style={{ background: bg || '#1d2738', color: textOnBg(bg || '#1d2738'), boxShadow: textOnBg(bg || '#1d2738') !== '#ffffff' ? 'inset 0 0 0 1px #1d2738' : undefined }}>
                <p className="whitespace-nowrap leading-tight" style={{ fontFamily: DRAFT_TEAM_FONT, fontSize: 'clamp(16px, 1.35vw, 24px)' }}>{tm.name}</p>
                {leaderNames[tm.id] && (
                  <p className="mt-0.5 flex items-center justify-center gap-1 text-xs font-bold whitespace-nowrap opacity-85">
                    <Crown size={12} aria-hidden />{leaderNames[tm.id]}
                  </p>
                )}
              </div>
            </Fragment>
          )
        })}
        {Array.from({ length: rounds }).map((_, r) => {
          const reverse = snake && r % 2 === 1
          const extra = r >= baseRounds
          const rowLive = !completed && r === curRow
          const showRow = !extra || rowLive || teams.some(t => (byTeam[t.id] ?? [])[r])
          return (
            <Fragment key={r}>
              <div className={`flex items-center justify-center text-sm font-black whitespace-nowrap ${rowLive ? 'text-[#ffd23f]' : 'text-[#a3866a]'}`}>
                {!hideOrder && showRow && `${r + 1}R`}
              </div>
              {teams.map((tm, i) => {
                const p = (byTeam[tm.id] ?? [])[r]
                const next = !completed && tm.id === currentTeamId && r === curRow
                const bg = tm.banner_color ?? tm.color
                return (
                  <Fragment key={tm.id}>
                    {i > 0 && (
                      <div aria-hidden className={`flex items-center justify-center ${rowLive ? 'text-[#ffd23f]' : 'text-[#8a6a4a]'}`}>
                        {!hideOrder && showRow && (reverse ? <ChevronLeft size={14} strokeWidth={3} /> : <ChevronRight size={14} strokeWidth={3} />)}
                      </div>
                    )}
                    {p ? (
                      <div className={`db-board-card flex items-center justify-center text-center gap-2 min-w-0 rounded-md px-2 py-1 ${p.pick_number === latest && !completed ? 'ring-2 ring-[#ffd23f]' : ''} ${tm.id === myTeamId ? MINE : ''}`}
                        style={{ background: bg || '#f6ecd8', color: textOnBg(bg || '#f6ecd8'), boxShadow: textOnBg(bg || '#f6ecd8') !== '#ffffff' ? 'inset 0 0 0 1px #1d2738' : 'inset 0 0 0 1px #f6ecd833' }}>
                        <span className="min-w-0 flex-1 leading-tight text-center">
                          <span className="block font-black whitespace-nowrap" style={{ fontSize: "clamp(15px, 1.25vw, 22px)" }}>{p.player_name}</span>
                          <span className="block text-xs xl:text-sm font-bold whitespace-nowrap opacity-75">{positionShortOf(p.player_position) || '—'}</span>
                        </span>
                      </div>
                    ) : extra && !next ? <div aria-hidden /> : (
                      <div className={`flex items-center justify-center rounded-md border border-dashed text-sm font-bold whitespace-nowrap ${next ? 'border-[#ffd23f] text-[#ffd23f] motion-safe:animate-pulse' : 'border-[#7a5a3a] text-[#a3866a]'}`}>
                        {next ? '지명 중' : ''}
                      </div>
                    )}
                  </Fragment>
                )
              })}
            </Fragment>
          )
        })}
      </div>
      <style jsx>{`
        .db-board-card { animation: dbb-in 320ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        @keyframes dbb-in { from { opacity: 0; transform: translateY(-8px) scale(.96); } to { opacity: 1; transform: none; } }
        .db-board-card.mm-mine-glow { animation: dbb-in 320ms cubic-bezier(0.22, 1, 0.36, 1) both, dbb-mine 2.4s ease-in-out 320ms infinite; }
        @keyframes dbb-mine { 0%, 100% { outline-color: #4ade80; } 50% { outline-color: rgba(74, 222, 128, 0.3); } }
        @media (prefers-reduced-motion: reduce) { .db-board-card, .db-board-card.mm-mine-glow { animation: none; } }
      `}</style>
    </section>
  )
}
