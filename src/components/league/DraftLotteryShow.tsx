'use client'
// 드래프트 추첨 연출 — 「총무 쇼」(2026-12-03 운영진, 마블 레이스 대신)
//   ① 커튼이 열리며 총무(정장)가 등장 · 앞줄 의자에 정장 차림 팀장들이 긴장한 채 앉아 있다
//   ② 총무가 단상의 버튼을 누른다 → 불이 꺼지고 조명이 팀장들을 번갈아 비춘다(두구두구)
//   ③ 조명이 멈춘 팀장 = 이번 순위, 환호 · 다시 버튼 → 다음 순위 · 마지막 남은 팀장은 좌절로 끝
// 순서는 서버가 이미 정했다(order). 화면은 「출발」 시각(raceStartedAt)부터 흐른 시간만 보고
// 그리므로 모든 기기에서 같은 장면이 같은 때 나온다.
import { useState, useEffect, useRef, useCallback, useMemo, type MouseEvent } from 'react'
import { Loader2, Play } from 'lucide-react'
import { playDrumroll, playLotteryHorn, playBeep, primeAudio } from '@/lib/draftSounds'
import { teamInk, teamAccentOnDark } from '@/lib/util/contrastColor'

interface Team { id: string; name: string; color: string }
export interface ShowPerson { id?: string | null; name: string | null; photo_url: string | null }

interface Props {
  order: string[]
  odds: Record<string, number> | null
  teams: Team[]
  onClose: () => void
  onResult?: () => void
  raceStartedAt: string | null
  canStart?: boolean
  onStart?: () => void
  /** 단상에 서는 총무 */
  host?: ShowPerson | null
  /** 팀 id → 팀장 */
  leaders?: Record<string, ShowPerson>
}

// ── 시간표(ms, 출발 시각 기준) ─────────────────────────────
const INTRO_MS = 3500          // 커튼 열림 + 총무 입장 + 단상으로
const ROUND_MS = 7500          // 버튼 → 어둠 → 조명 돌기 → 멈춤 → 환호
const PRESS_MS = 500           // 버튼 누르는 동안
const DRUM_MS = 4000           // 조명이 도는 시간
const END_MS = 3500            // 마지막 팀장 좌절
const AUTO_CLOSE_MS = 10_000

/** 조명이 바뀌는 시각들 — 처음엔 빠르고 점점 느려진다(두구두구…뚝) */
const SWITCHES: number[] = (() => {
  const out: number[] = []
  let t = 0, gap = 110
  while (t + gap < DRUM_MS) { t += gap; out.push(t); gap = Math.min(520, gap * 1.13) }
  return out
})()

type Phase = 'wait' | 'show' | 'list'

export default function DraftLotteryShow({
  order, teams, onClose, onResult, raceStartedAt, canStart = false, onStart, host, leaders = {},
}: Props) {
  const teamMap = useMemo(() => Object.fromEntries(teams.map(t => [t.id, t])), [teams])
  // 자리 순서 = 팀 목록 순서(추첨 순서로 앉히면 결과가 미리 보인다)
  const seats = useMemo(() => teams.filter(t => order.includes(t.id)), [teams, order])
  const rounds = Math.max(0, order.length - 1)
  const total = INTRO_MS + rounds * ROUND_MS + END_MS
  const [reduced] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  const [now, setNow] = useState(() => Date.now())
  const [phase, setPhase] = useState<Phase>('wait')
  const [starting, setStarting] = useState(false)
  const doneRef = useRef(false)
  const soundRef = useRef<string>('')
  const startMs = raceStartedAt ? Date.parse(raceStartedAt) : null
  const t = startMs == null ? -1 : now - startMs

  const finish = useCallback(() => {
    if (doneRef.current) return
    doneRef.current = true
    setPhase('list')
    try { playLotteryHorn() } catch { /* ignore */ }
    try { onResult?.() } catch { /* ignore */ }
    setTimeout(() => onClose(), AUTO_CLOSE_MS)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 시계 — 출발 뒤에만 돈다
  useEffect(() => {
    if (startMs == null || phase === 'list') return
    setPhase('show')
    const id = window.setInterval(() => setNow(Date.now()), 50)
    return () => window.clearInterval(id)
  }, [startMs, phase])

  useEffect(() => {
    if (startMs == null) return
    if (reduced) { const id = setTimeout(finish, 800); return () => clearTimeout(id) }
    if (t >= total) finish()
  }, [t, total, startMs, reduced, finish])

  // ── 지금 장면 계산 ──
  const intro = t < INTRO_MS
  const k = intro ? -1 : Math.min(rounds, Math.floor((t - INTRO_MS) / ROUND_MS))   // 지금 라운드(rounds = 끝 장면)
  const inRound = k >= 0 && k < rounds
  const rt = inRound ? t - INTRO_MS - k * ROUND_MS : 0
  const decided = k < 0 ? 0 : inRound ? k + (rt >= PRESS_MS + DRUM_MS ? 1 : 0) : order.length
  const dark = inRound && rt >= PRESS_MS && rt < PRESS_MS + DRUM_MS
  const landed = inRound && rt >= PRESS_MS + DRUM_MS

  // 조명이 비추는 팀장 — 아직 안 뽑힌 팀장 사이를 돈다. 마지막 칸이 이번 당첨자에 떨어지게 맞춘다.
  let litId: string | null = null
  if (dark) {
    const cand = seats.map(s => s.id).filter(id => !order.slice(0, k).includes(id))
    const win = cand.indexOf(order[k])
    const step = SWITCHES.filter(s => s <= rt - PRESS_MS).length
    const offset = ((win - SWITCHES.length) % cand.length + cand.length) % cand.length
    litId = cand[(step + offset) % cand.length]
  } else if (landed) litId = order[k]

  // 소리 — 장면마다 한 번
  useEffect(() => {
    if (phase !== 'show') return
    const key = dark ? `drum${k}` : landed ? `land${k}` : !inRound && k === rounds ? 'end' : ''
    if (!key || soundRef.current === key) return
    soundRef.current = key
    try {
      if (key.startsWith('drum')) playDrumroll()
      else if (key.startsWith('land')) playLotteryHorn()
      else playBeep()
    } catch { /* ignore */ }
  }, [phase, dark, landed, inRound, k, rounds])

  useEffect(() => {
    if (phase !== 'list') return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, onClose])

  function handleStart(e: MouseEvent) {
    e.stopPropagation()
    if (!onStart || starting) return
    setStarting(true)
    try { primeAudio() } catch { /* ignore */ }
    onStart()
  }

  const curtainOpen = phase === 'wait' ? 0 : Math.min(1, Math.max(0, t / 1500))
  const hostIn = phase === 'show' ? Math.min(1, Math.max(0, (t - 700) / 1800)) : 0
  const rankOf = (id: string) => { const i = order.indexOf(id); return i >= 0 && i < decided ? i + 1 : null }
  const lastId = order[order.length - 1]
  const endAt = INTRO_MS + rounds * ROUND_MS
  const cheerAt = (rank: number) => INTRO_MS + (rank - 1) * ROUND_MS + PRESS_MS + DRUM_MS

  let headline = '추첨 대기'
  if (phase === 'show') {
    if (intro) headline = '총무 입장'
    else if (inRound && !landed) headline = `${k + 1}픽 추첨 중`
    else if (landed) headline = `${k + 1}픽 · ${teamMap[order[k]]?.name ?? ''}`
    else headline = `${order.length}픽 · ${teamMap[lastId]?.name ?? ''}`
  }

  return (
    <div
      className={`fixed inset-0 z-[58] flex flex-col bg-[#05060a] overflow-hidden ${phase === 'list' ? 'cursor-pointer' : ''}`}
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
      onClick={() => { if (phase === 'list') onClose() }}
      role="dialog"
      aria-label="드래프트 추첨"
    >
      <style>{`
        @keyframes dlsShake { 0%,100%{transform:translateX(0)} 25%{transform:translateX(-1.5px)} 75%{transform:translateX(1.5px)} }
        @keyframes dlsJump { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-14%)} }
        @keyframes dlsPop { from{transform:scale(.6);opacity:0} to{transform:scale(1);opacity:1} }
        @keyframes dlsGlow { 0%,100%{box-shadow:0 0 0 0 #ef444499} 50%{box-shadow:0 0 18px 6px #ef4444cc} }
        .dls-nervous{animation:dlsShake .35s linear infinite}
        .dls-cheer{animation:dlsJump .55s ease-in-out infinite}
        .dls-pop{animation:dlsPop .35s cubic-bezier(.2,.8,.2,1) both}
        @media (prefers-reduced-motion: reduce){.dls-nervous,.dls-cheer,.dls-pop{animation:none!important}}
      `}</style>

      <div className="shrink-0 px-4 pt-3 pb-2 text-center">
        <p className="text-sm font-black tracking-[0.3em] text-amber-400">DRAFT LOTTERY</p>
        <h2 key={headline} className="dls-pop text-xl sm:text-3xl font-black text-[#ffffff] leading-tight break-keep">
          {phase === 'list' ? '추첨 결과' : headline}
        </h2>
      </div>

      {phase !== 'list' ? (
        <div className="relative flex-1 min-h-0 flex flex-col justify-center mx-auto w-full max-w-4xl overflow-hidden">
          {/* 폰은 장면을 1.3배로 키워 가운데(팀장·총무)를 크게 — 양 끝 관중만 조금 잘린다 */}
          <div className="w-[130%] -ml-[15%] sm:w-full sm:ml-0">
          {/* ── 한 장면 — 드래프트 스튜디오 배경 위에 총무 · 팀장 · 관중 ──
              배경 384×288(4:3) 기준 좌표: 무대 바닥 y≈0.66 · 단상 x≈0.50 · 앞쪽 빈 바닥 y≈0.95 */}
          <div className="relative w-full aspect-[4/3] max-h-[78vh] mx-auto overflow-hidden rounded-2xl"
            style={{ backgroundImage: `url(${ART}/studio.png)`, backgroundSize: '100% 100%', imageRendering: 'pixelated' }}>
            {/* 관중(들러리) — 양쪽 테이블 */}
            {[{ src: 'fan1', x: 9, flip: false, d: 0 }, { src: 'fan2', x: 91, flip: true, d: 400 }].map(f => (
              <div key={f.src} className="absolute bottom-[1%] h-[30%] aspect-square"
                style={{ left: `${f.x}%`, transform: `translateX(-50%)${f.flip ? ' scaleX(-1)' : ''}` }}>
                <Sprite n={17} src={f.src} frame={Math.floor(Math.max(0, t + f.d) / 80) % 17} />
              </div>
            ))}
            {/* 총무 — 무대 오른쪽에서 걸어 들어와 단상 옆에 선다 */}
            <div className="absolute h-[25%] aspect-square"
              style={{ bottom: '33%', left: `${84 - hostIn * 24}%`, transform: 'translateX(-50%)', opacity: hostIn > 0 ? 1 : 0, transition: 'opacity .3s' }}>
              <Sprite src={t < INTRO_MS ? 'host-walk' : 'host-press'}
                frame={t < INTRO_MS ? loopFrame(t, 9) : inRound && rt < 1100 ? Math.min(8, Math.floor(rt / 1100 * 9)) : 0} />
            </div>
            {/* 불 꺼짐 */}
            <div aria-hidden className="pointer-events-none absolute inset-0 z-20 transition-opacity duration-500"
              style={{ background: '#000', opacity: dark ? 0.72 : 0 }} />
            {/* 팀장 — 앞줄 의자 */}
            {seats.map((s, seatIdx) => {
              const x = seats.length === 1 ? 50 : 27 + (46 / (seats.length - 1)) * seatIdx
              const lit = litId === s.id
              const rank = rankOf(s.id)
              const winner = rank != null && !(rank === order.length && order.length > 1)
              const loser = rank === order.length && order.length > 1
              const cheering = winner && (landed && order[k] === s.id || (!inRound && k >= 0 && rank != null && rank < order.length))
              const mood: Mood = loser ? 'slump' : cheering ? 'cheer' : rank != null ? 'happy' : 'nervous'
              const ink = teamInk(s.color)
              const own = PLAYER_ART.has(leaders[s.id]?.id ?? '')
              const n = own ? 17 : 9
              const step = own ? 70 : 120   // 17칸 그림은 더 촘촘히 넘겨 같은 길이로
              const f = mood === 'nervous' ? Math.floor(Math.max(0, t) / step) % n
                : mood === 'slump' ? Math.min(n - 1, Math.floor((t - endAt) / step))
                : (() => { const i = Math.floor((t - cheerAt(rank ?? 1)) / step); const tail = Math.floor(n / 2); return i < n ? Math.max(0, i) : n - tail + ((i - n) % tail) })()
              return (
                <div key={s.id} className="absolute bottom-0 h-[36%] aspect-square" style={{ left: `${x}%`, transform: 'translateX(-50%)', zIndex: lit ? 30 : 10 }}>
                  {lit && (
                    <div aria-hidden className="pointer-events-none absolute bottom-0 left-[-25%] w-[150%] h-[290%]"
                      style={{ clipPath: 'polygon(44% 0,56% 0,100% 100%,0 100%)', background: 'rgba(255,236,170,0.30)' }} />
                  )}
                  {rank != null && (
                    <span className="dls-pop absolute left-1/2 -translate-x-1/2 -top-2 z-10 rounded-full px-2 py-0.5 text-xs sm:text-base font-black whitespace-nowrap"
                      style={{ background: loser ? '#374151' : ink.bg, color: loser ? '#d1d5db' : ink.fg, border: `2px solid ${loser ? '#4b5563' : ink.border}` }}>
                      {rank}픽
                    </span>
                  )}
                  <Sprite n={n} frame={f} src={`${own ? `p-${leaders[s.id]?.id}` : `ld${(seatIdx % 3) + 1}`}-${mood === 'happy' ? 'cheer' : mood}`} />
                </div>
              )
            })}
            {/* 커튼 */}
            <div className="absolute inset-y-0 left-0 w-1/2 z-40" style={{ background: 'repeating-linear-gradient(90deg,#8b0f1a 0 14px,#a3141f 14px 28px)', transform: `translateX(${-curtainOpen * 100}%)` }} />
            <div className="absolute inset-y-0 right-0 w-1/2 z-40" style={{ background: 'repeating-linear-gradient(90deg,#a3141f 0 14px,#8b0f1a 14px 28px)', transform: `translateX(${curtainOpen * 100}%)` }} />
          </div>
          {/* 이름표 — 의자와 같은 가로 위치 */}
          <div className="relative w-full h-14 mx-auto">
            {seats.map((s, seatIdx) => {
              const x = seats.length === 1 ? 50 : 27 + (46 / (seats.length - 1)) * seatIdx
              return (
                <div key={s.id} className="absolute top-1 -translate-x-1/2 text-center" style={{ left: `${x}%` }}>
                  <p className="text-sm sm:text-base font-black whitespace-nowrap" style={{ color: teamAccentOnDark(s.color) }}>{s.name}</p>
                  <p className="text-xs sm:text-sm text-[#d1d5db] whitespace-nowrap">{leaders[s.id]?.name ?? '팀장'}</p>
                </div>
              )
            })}
          </div>
          </div>

          {phase === 'wait' && (
            <div className="absolute inset-x-0 bottom-0 z-40 flex flex-col items-center gap-3 px-4 pb-6 pt-10 bg-[#000000cc]">
              <p className="text-base sm:text-lg text-[#f3f4f6] font-bold text-center break-keep">총무가 시작을 누르면 추첨이 열려요</p>
              {canStart ? (
                <button type="button" onClick={handleStart} disabled={starting}
                  className="h-14 min-w-[180px] px-8 rounded-2xl bg-[var(--mm-yellow)] text-[var(--mm-black)] text-lg font-black inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60">
                  {starting ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <Play size={20} aria-hidden />}
                  {starting ? '시작하는 중' : '추첨 시작'}
                </button>
              ) : <p className="text-sm text-[#d1d5db]">잠시만 기다려 주세요</p>}
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col items-center px-4 pb-3 overflow-y-auto">
          <div className="w-full max-w-lg space-y-2">
            {order.map((tid, idx) => {
              const tm = teamMap[tid]
              const ink = teamInk(tm?.color)
              const p = leaders[tid]
              return (
                <div key={tid} className="dls-pop flex items-center gap-3 rounded-xl px-3 py-2.5 border bg-[#111827]"
                  style={{ borderColor: idx === 0 ? ink.bg : '#374151', animationDelay: `${idx * 80}ms` }}>
                  <span className={`text-2xl w-8 shrink-0 font-black ${idx === 0 ? 'text-amber-300' : 'text-[#e5e7eb]'}`}>{idx + 1}</span>
                  <Face person={p ?? null} className="w-10 h-10" />
                  <span className="flex-1 min-w-0 text-left">
                    <span className="block text-[#ffffff] font-black text-lg break-keep">{tm?.name}</span>
                    {p?.name && <span className="block text-sm text-[#d1d5db]">{p.name}</span>}
                  </span>
                  <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: ink.bg, border: `1px solid ${ink.border}` }} />
                </div>
              )
            })}
          </div>
          <p className="shrink-0 text-sm text-[#d1d5db] mt-3">탭하여 닫기 · 10초 후 자동 닫힘</p>
        </div>
      )}
    </div>
  )
}

const ART = '/draft-show'
/** 본인 캐릭터가 그려진 선수(PixelLab, public/draft-show/p-<id>-<동작>.png) — 없으면 자리별 기본 캐릭터 */
const PLAYER_ART = new Set([
  'de588497-78ed-472c-b3b0-f2b43c63e506',
  'c20c022d-4e05-455b-a6ab-5e8e643ad5a0',
  '3679abf1-4fcb-4213-ae91-11d18ba21643',
])
const loopFrame = (t: number, n: number) => Math.floor(Math.max(0, t) / 125) % n

/** PixelLab 동작 그림(가로 9칸 띠)에서 한 칸을 보인다 */
function Sprite({ src, frame, n = 9 }: { src: string; frame: number; n?: number }) {
  return (
    <div aria-hidden className="w-full h-full"
      style={{ backgroundImage: `url(${ART}/${src}.png)`, backgroundSize: `${n * 100}% 100%`, backgroundPosition: `${(Math.max(0, Math.min(n - 1, frame)) / (n - 1)) * 100}% 0`, imageRendering: 'pixelated' }} />
  )
}

type Mood = 'nervous' | 'cheer' | 'happy' | 'slump'

function Face({ person, className = '', tilt = 0, gray = false }: { person: ShowPerson | null; className?: string; tilt?: number; gray?: boolean }) {
  const initial = person?.name?.slice(0, 1) ?? '?'
  return (
    <span className={`relative block shrink-0 rounded-full overflow-hidden border-2 border-[#f5d0a9] bg-[#e8c39e] ${className}`}
      style={{ transform: `rotate(${tilt}deg)`, filter: gray ? 'grayscale(.8) brightness(.8)' : undefined, transition: 'transform .4s, filter .4s' }}>
      {person?.photo_url
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={person.photo_url} alt={person.name ?? ''} className="w-full h-full object-cover object-top" draggable={false} />
        : <span className="w-full h-full flex items-center justify-center text-[#3b2a1a] font-black">{initial}</span>}
    </span>
  )
}

