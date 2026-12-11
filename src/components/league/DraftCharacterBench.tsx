'use client'
// 드래프트 무대(2026-12-03 운영진 · 2026-12-11 픽 자리 합침) — 추첨 쇼의 팀장·총무가 드래프트 내내 화면 맨 위에 앉아 있다.
//   지금 차례 팀장 = 조명 + 고민(턱 괴기) · 나머지 = 무릎에 손 · 픽이 들어오면 그 팀장이 가리키고 환호,
//   총무는 발표 · 드래프트가 끝나면 모두 박수. 그림은 추첨 쇼와 같은 것(draftShowArt).
//   (2026-12-11 운영진 「실제 드래프트 현장처럼」) 팀장 바로 앞 책상에 그 팀이 뽑은 선수 이름표가 라운드 순서로 쌓인다 —
//   팀장 칸과 이름표 칸이 같은 격자라 세로로 줄이 맞는다. 지금 차례 팀의 다음 빈 자리는 노랗게 깜빡인다.
import { useEffect, useRef, useState } from 'react'
import { teamAccentOnDark } from '@/lib/util/contrastColor'
import { positionShortOf } from '@/lib/league/positionGroup'
import { Sprite, usePreload, pingpong, leaderArt, ART } from './draftShowArt'

interface Team { id: string; name: string; color: string }
export interface BenchPick {
  pick_number: number
  round_number: number
  team_id: string
  player_name: string
  player_position: string | null
  player_photo_url?: string | null
}
interface Props {
  teams: Team[]
  /** 팀 id → 팀장 선수 id */
  leaderIds: Record<string, string | null | undefined>
  currentTeamId: string | null
  /** 가장 최근 픽 — 바뀌는 순간 그 팀장이 환호한다 */
  lastPick: { team_id: string; pick_number: number } | null
  completed: boolean
  /** 뽑은 선수 — 팀장 앞 책상에 이름표로 */
  picks?: BenchPick[]
  /** 풀 인원 — 팀마다 빈 이름표를 몇 장 깔지 */
  poolSize?: number | null
  /** 지금 라운드 · 픽 번호(총무 자리 아래 표시) */
  round?: number
  pickNo?: number
  /** 순서를 감출 때(라운드 글자 숨김) */
  hideOrder?: boolean
}

const POINT_MS = 1000
const CELEBRATE_MS = 4000

export default function DraftCharacterBench({ teams, leaderIds, currentTeamId, lastPick, completed, picks = [], poolSize, round, pickNo, hideOrder }: Props) {
  const [now, setNow] = useState(() => Date.now())
  const startRef = useRef(Date.now())
  // 새 픽이 들어온 시각 — 처음 열었을 때의 마지막 픽은 환호하지 않는다
  const seenRef = useRef<number | null>(null)
  const [celebrate, setCelebrate] = useState<{ teamId: string; at: number } | null>(null)
  useEffect(() => {
    if (!lastPick) return
    if (seenRef.current == null) { seenRef.current = lastPick.pick_number; return }
    if (lastPick.pick_number <= seenRef.current) return
    seenRef.current = lastPick.pick_number
    setCelebrate({ teamId: lastPick.team_id, at: Date.now() })
  }, [lastPick])
  const [reduced] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    if (reduced) return
    const id = window.setInterval(() => { if (!document.hidden) setNow(Date.now()) }, 60)
    return () => window.clearInterval(id)
  }, [reduced])
  const t = now - startRef.current
  const ct = celebrate ? now - celebrate.at : Infinity
  const celebrating = ct < CELEBRATE_MS

  usePreload(['studio', 'host-idle', 'host-talk', 'host-announce', 'host-clap',
    ...teams.flatMap((tm, i) => ['think', 'fold', 'nervous', 'point', 'cheer', 'clap'].map(m => leaderArt(leaderIds[tm.id], i, m)))])

  const hostSrc = completed ? 'host-clap' : celebrating ? 'host-announce' : currentTeamId ? 'host-talk' : 'host-idle'
  const hostPick = (n: number) => {
    if (celebrating && !completed) { const i = Math.floor(ct / 60); return i < n ? i : pingpong(i - n, Math.floor(n * 0.6), n - 1) }
    return pingpong(Math.floor(t / (hostSrc === 'host-talk' ? 110 : 70)), 0, n - 1)
  }

  // 팀마다 뽑은 선수(픽 순서) · 팀당 이름표 수 = 예상 라운드 수
  const byTeam: Record<string, BenchPick[]> = {}
  for (const p of picks) (byTeam[p.team_id] ||= []).push(p)
  for (const k of Object.keys(byTeam)) byTeam[k].sort((a, b) => a.pick_number - b.pick_number)
  const rounds = Math.max(1, Math.ceil((poolSize ?? picks.length) / Math.max(1, teams.length)), ...Object.values(byTeam).map(l => l.length))

  // 팀 칸 N개 + 총무 칸(조금 좁게) — 무대와 책상이 같은 격자라 팀장 아래로 이름표 줄이 맞는다
  const cols = `repeat(${Math.max(1, teams.length)}, minmax(0, 1fr)) minmax(0, 0.7fr)`

  return (
    <div className="relative mb-3 sm:mb-4 overflow-hidden rounded-[var(--mm-radius-ctl)] bg-[#05060a]" aria-label="드래프트 무대">
      {/* 무대 — 팀장 · 총무 */}
      <div className="relative h-36 sm:h-44 lg:h-52">
        <div aria-hidden className="absolute -inset-2"
          style={{ backgroundImage: `url(${ART}/studio.png)`, backgroundSize: 'cover', backgroundPosition: 'center 70%', filter: 'brightness(.75)' }} />
        <div className="relative grid h-full" style={{ gridTemplateColumns: cols }}>
          {teams.map((tm, i) => {
            const onClock = !completed && tm.id === currentTeamId && !celebrating
            const mine = celebrating && celebrate?.teamId === tm.id
            const pace = [1, 1.18, 0.86][i % 3]
            const mood = completed ? 'clap'
              : mine ? (ct < POINT_MS ? 'point' : 'cheer')
              : onClock ? 'think'
              : 'nervous'  // 대기 = 무릎에 손 얹고 가만히(2026-12-04 운영진)
            const pick = (n: number) => {
              if (mood === 'point') return ct / POINT_MS * n
              if (mood === 'cheer') { const k = Math.floor((ct - POINT_MS) / 60); return k < n ? k : pingpong(k - n, Math.floor(n / 2), n - 1) }
              if (!onClock) return 0
              return pingpong(Math.floor((t + i * 900) / (75 * pace)), 0, n - 1)
            }
            return (
              <div key={tm.id} className="relative h-full min-w-0 flex flex-col items-center">
                {(onClock || mine) && (
                  // 추첨 무대와 같은 픽셀 조명 그림(PixelLab) — 캐릭터 뒤에 깔린다
                  // eslint-disable-next-line @next/next/no-img-element
                  <img aria-hidden src={`${ART}/spotlight.png`} alt=""
                    className="pointer-events-none absolute inset-x-0 top-0 bottom-6 w-full h-[calc(100%-1.5rem)] max-w-none"
                    style={{ imageRendering: 'pixelated', opacity: 0.6 }} />
                )}
                <div className="relative flex-1 min-h-0 w-full flex items-end justify-center" style={{ containerType: 'size' }}>
                  <div style={{ width: 'min(100cqw, 82cqh)', aspectRatio: '1 / 1' }}>
                    <Sprite src={leaderArt(leaderIds[tm.id], i, mood)} pick={pick} />
                  </div>
                </div>
                <p className="relative h-6 px-1 text-xs sm:text-sm font-black whitespace-nowrap" style={{ color: teamAccentOnDark(tm.color) }}>
                  {tm.name}
                </p>
              </div>
            )
          })}
          <div className="relative h-full min-w-0 flex items-end justify-center pb-6" style={{ containerType: 'size' }}>
            <div style={{ width: 'min(100cqw, 100cqh)', aspectRatio: '1 / 1' }}>
              <Sprite src={hostSrc} pick={hostPick} />
            </div>
          </div>
        </div>
      </div>

      {/* 책상 — 팀장 바로 앞에 그 팀이 뽑은 선수 이름표 */}
      <div className="relative border-t-4 border-[#7a4a22] bg-[#2a1a0e] px-1 sm:px-2 pt-2 pb-2 sm:pb-3">
        <div className="grid gap-1 sm:gap-2" style={{ gridTemplateColumns: cols }}>
          {teams.map(tm => {
            const list = byTeam[tm.id] ?? []
            const onClock = !completed && tm.id === currentTeamId
            return (
              <ol key={tm.id} className="min-w-0 space-y-1 sm:space-y-1.5" aria-label={`${tm.name} 지명`}>
                {Array.from({ length: rounds }).map((_, r) => {
                  const p = list[r]
                  if (p) {
                    const isNew = celebrating && celebrate?.teamId === tm.id && r === list.length - 1
                    return (
                      <li key={p.pick_number}
                        className={`db-card flex items-center gap-1.5 min-w-0 rounded-md px-1.5 py-1 sm:px-2 sm:py-1.5 bg-[#f6ecd8] text-[#1d2738] ${isNew ? 'ring-2 ring-[#ffd23f]' : ''}`}>
                        {p.player_photo_url
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <img src={p.player_photo_url} alt="" loading="lazy" className="hidden min-[400px]:block w-6 h-6 sm:w-8 sm:h-8 rounded-full object-cover shrink-0 bg-[#d9cbb0]" />
                          : <span aria-hidden className="hidden min-[400px]:flex w-6 h-6 sm:w-8 sm:h-8 rounded-full shrink-0 bg-[#d9cbb0] items-center justify-center text-xs font-black">{p.player_name.slice(0, 1)}</span>}
                        <span className="min-w-0 flex-1 leading-tight">
                          <span className="block text-xs sm:text-sm font-black break-keep">{p.player_name}</span>
                          <span className="block text-[12px] font-bold text-[#5b6472] whitespace-nowrap">
                            {!hideOrder && <>{p.round_number}R · </>}{positionShortOf(p.player_position) || '—'}
                          </span>
                        </span>
                      </li>
                    )
                  }
                  const next = onClock && r === list.length
                  return (
                    <li key={`e-${r}`}
                      className={`flex items-center justify-center min-h-9 sm:min-h-11 rounded-md border border-dashed text-[12px] font-bold whitespace-nowrap ${next ? 'border-[#ffd23f] text-[#ffd23f] motion-safe:animate-pulse' : 'border-[#7a5a3a] text-[#a3866a]'}`}>
                      {next ? '지명 중' : hideOrder ? '' : `${r + 1}R`}
                    </li>
                  )
                })}
              </ol>
            )
          })}
          {/* 총무 자리 앞 — 지금 라운드 · 픽 */}
          <div className="min-w-0 flex flex-col items-center pt-1 text-center text-[#f6ecd8]">
            {completed ? (
              <span className="text-xs sm:text-sm font-black">끝</span>
            ) : round ? (
              <>
                <span className="text-[12px] font-bold text-[#d9b98f] whitespace-nowrap">{round}라운드</span>
                <span className="text-lg sm:text-2xl font-black tabular-nums whitespace-nowrap">{pickNo}픽</span>
              </>
            ) : null}
          </div>
        </div>
      </div>
      <style jsx>{`
        .db-card { animation: db-in 320ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        @keyframes db-in { from { opacity: 0; transform: translateY(-10px) scale(.96); } to { opacity: 1; transform: none; } }
        @media (prefers-reduced-motion: reduce) { .db-card { animation: none; } }
      `}</style>
    </div>
  )
}
