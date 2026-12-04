'use client'
// 드래프트 진행 중 캐릭터 벤치(2026-12-03 운영진) — 추첨 쇼의 팀장·총무가 드래프트 내내 화면 위에 앉아 있다.
//   지금 차례 팀장 = 조명 + 고민(턱 괴기) · 나머지 = 팔짱·긴장 · 픽이 들어오면 그 팀장이 가리키고 환호,
//   총무는 발표 · 드래프트가 끝나면 모두 박수. 그림은 추첨 쇼와 같은 것(draftShowArt).
import { useEffect, useRef, useState } from 'react'
import { teamAccentOnDark } from '@/lib/util/contrastColor'
import { Sprite, usePreload, pingpong, leaderArt, ART } from './draftShowArt'

interface Team { id: string; name: string; color: string }
interface Props {
  teams: Team[]
  /** 팀 id → 팀장 선수 id */
  leaderIds: Record<string, string | null | undefined>
  currentTeamId: string | null
  /** 가장 최근 픽 — 바뀌는 순간 그 팀장이 환호한다 */
  lastPick: { team_id: string; pick_number: number } | null
  completed: boolean
}

const POINT_MS = 1000
const CELEBRATE_MS = 4000

export default function DraftCharacterBench({ teams, leaderIds, currentTeamId, lastPick, completed }: Props) {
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

  return (
    <div className="relative mb-2 h-36 sm:h-44 overflow-hidden rounded-[var(--mm-radius-ctl)] bg-[#05060a]" aria-label="드래프트 무대">
      <div aria-hidden className="absolute -inset-2"
        style={{ backgroundImage: `url(${ART}/studio.png)`, backgroundSize: 'cover', backgroundPosition: 'center 70%', filter: 'brightness(.75)' }} />
      {teams.map((tm, i) => {
        const x = teams.length === 1 ? 35 : 11 + (46 / (teams.length - 1)) * i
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
          <div key={tm.id} className="absolute bottom-0 h-full flex flex-col items-center" style={{ left: `${x}%`, width: '22%', transform: 'translateX(-50%)' }}>
            {(onClock || mine) && (
              // 추첨 무대와 같은 픽셀 조명 그림(PixelLab) — 캐릭터 뒤에 깔린다
              // eslint-disable-next-line @next/next/no-img-element
              <img aria-hidden src={`${ART}/spotlight.png`} alt=""
                className="pointer-events-none absolute inset-x-[-5%] top-0 bottom-5 w-[110%] h-[calc(100%-1.25rem)] max-w-none"
                style={{ imageRendering: 'pixelated', opacity: 0.6 }} />
            )}
            <div className="relative flex-1 min-h-0 flex items-end justify-center"><div className="h-[76%] aspect-square">
              <Sprite src={leaderArt(leaderIds[tm.id], i, mood)} pick={pick} />
            </div></div>
            <p className="relative h-6 text-xs sm:text-sm font-black whitespace-nowrap" style={{ color: teamAccentOnDark(tm.color) }}>
              {tm.name}
            </p>
          </div>
        )
      })}
      <div className="absolute bottom-6 right-[1%] aspect-square" style={{ height: 'calc((100% - 1.5rem) * 0.88)' }}>
        <Sprite src={hostSrc} pick={hostPick} />
      </div>
    </div>
  )
}
