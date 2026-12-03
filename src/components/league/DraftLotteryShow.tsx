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
import { teamInk, teamAccentOnDark, textOnBg } from '@/lib/util/contrastColor'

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
    if (startMs == null) return
    if (phase === 'wait') setPhase('show')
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
  const hostIn = phase === 'list' ? 1 : phase === 'show' ? Math.min(1, Math.max(0, (t - 700) / 1800)) : 0
  // 총무 동작(17칸) — 걷기: 0~3칸은 돌아서기, 4~16칸 반복 · 버튼: 라운드 첫 1.2초 · 끝: 발표(박수)
  const walking = phase === 'show' && hostIn > 0 && hostIn < 1
  const endT = t - (INTRO_MS + rounds * ROUND_MS)
  const hostSrc = inRound || intro ? 'host-press' : 'host-present'
  const hostFrame = walking ? 0
    : inRound ? (rt < 1200 ? Math.floor(rt / 1200 * 17) : 0)
    : intro ? 0
    : (() => { const i = Math.floor(Math.max(0, endT) / 80); return i < 17 ? i : 9 + (i - 17) % 8 })()
  const rankOf = (id: string) => { const i = order.indexOf(id); return i >= 0 && i < decided ? i + 1 : null }
  usePreload(['studio', 'host-press', 'host-present',
    ...seats.flatMap((s, i) => ['nervous', 'cheer', 'slump'].map(m => `${PLAYER_ART.has(leaders[s.id]?.id ?? '') ? `p-${leaders[s.id]?.id}` : `ld${(i % 3) + 1}`}-${m}`))])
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

      {(
        <div className="relative flex-1 min-h-0 flex flex-col justify-center mx-auto w-full max-w-4xl overflow-hidden">
          {/* 폰은 장면을 1.3배로 키워 가운데(팀장·총무)를 크게 — 양 끝 관중만 조금 잘린다 */}
          <div className="w-[130%] -ml-[15%] sm:w-full sm:ml-0">
          {/* ── 한 장면 — 드래프트 스튜디오 배경 위에 총무 · 팀장 · 관중 ──
              배경 384×288(4:3) 기준 좌표: 무대 바닥 y≈0.66 · 단상 x≈0.50 · 앞쪽 빈 바닥 y≈0.95 */}
          <div className="relative w-full aspect-[4/3] mx-auto overflow-hidden rounded-2xl"
            style={{ maxWidth: `calc((100dvh - ${phase === 'list' ? 330 : 190}px) * 4 / 3)` }}>
            {/* 배경 — 살짝 흐리고 어둡게(인물 4명이 앞으로 나오게) */}
            <div aria-hidden className="absolute -inset-2"
              style={{ backgroundImage: `url(${ART}/studio.png)`, backgroundSize: '100% 100%', filter: 'blur(2.5px) brightness(.78) saturate(.9)' }} />
            {/* 총무 — 무대 오른쪽에서 걸어 들어와(제자리 걷기 + 이동) 단상 옆에 선다 · 끝나면 결과 발표 */}
            <div className="absolute h-[27%] aspect-square"
              style={{ bottom: '24%', left: `${86 - hostIn * 24}%`, transform: `translateX(-50%) translateY(${walking ? -Math.abs(Math.sin(t / 140)) * 3 : 0}%)`, opacity: hostIn > 0 ? 1 : 0, transition: 'opacity .3s' }}>
              <Sprite n={17} src={hostSrc} frame={hostFrame} />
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
              // 사람마다 빠르기·시작점을 조금씩 달리 — 셋이 똑같이 움직이지 않게
              const pace = [1, 1.18, 0.86][seatIdx % 3]
              const step = (own ? 70 : 120) * pace
              const pingpong = (i: number, lo: number, hi: number) => { const span = hi - lo; const m = ((i % (2 * span)) + 2 * span) % (2 * span); return lo + (m <= span ? m : 2 * span - m) }
              const f = mood === 'nervous'
                // 긴장 = 천천히 앞뒤로 오가며(끊김 없이) · 앞 절반만 써서 과하지 않게
                ? pingpong(Math.floor((Math.max(0, t) + seatIdx * 900) / (step * 2.2)), 0, Math.floor((n - 1) / 2))
                : mood === 'slump' ? Math.min(n - 1, Math.floor((t - endAt) / step))
                : (() => { const i = Math.floor((t - cheerAt(rank ?? 1)) / step); return i < n ? Math.max(0, i) : pingpong(i - n, Math.floor(n / 2), n - 1) })()
              return (
                <div key={s.id} className="absolute bottom-[2%] h-[29%] aspect-square" style={{ left: `${x}%`, transform: 'translateX(-50%)', zIndex: lit ? 30 : 10 }}>
                  {lit && (
                    <div aria-hidden className="pointer-events-none absolute bottom-0 left-[-25%] w-[150%] h-[290%]"
                      style={{ clipPath: 'polygon(44% 0,56% 0,100% 100%,0 100%)', background: 'rgba(255,236,170,0.30)' }} />
                  )}
                  {rank != null && (
                    <span className="dls-pop absolute left-1/2 -translate-x-1/2 bottom-full mb-0.5 z-10 rounded-full px-2 py-0.5 text-xs sm:text-base font-black whitespace-nowrap"
                      style={{ background: loser ? '#374151' : ink.bg, color: loser ? '#d1d5db' : textOnBg(ink.bg), border: `2px solid ${loser ? '#4b5563' : ink.border}` }}>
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
          <div className="relative w-full h-14 mx-auto" style={{ maxWidth: `calc((100dvh - ${phase === 'list' ? 330 : 190}px) * 4 / 3)` }}>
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

          {phase === 'list' && (
            <div className="dls-pop mx-auto mt-1 w-full max-w-xl px-3 grid grid-cols-3 gap-1.5">
              {order.map((tid, idx) => {
                const tm = teamMap[tid]
                const ink = teamInk(tm?.color)
                return (
                  <div key={tid} className="rounded-xl border bg-[#111827e6] px-1.5 py-1.5 flex items-baseline justify-center gap-1 whitespace-nowrap"
                    style={{ borderColor: idx === 0 ? ink.bg : '#374151', animationDelay: `${idx * 120}ms` }}>
                    <p className={`text-base sm:text-2xl font-black leading-none ${idx === 0 ? 'text-amber-300' : 'text-[#e5e7eb]'}`}>{idx + 1}<span className="text-sm">픽</span></p>
                    <p className="text-[13px] sm:text-base font-black whitespace-nowrap" style={{ color: teamAccentOnDark(tm?.color ?? '#fff') }}>{tm?.name}</p>
                  </div>
                )
              })}
              <p className="col-span-3 text-center text-sm text-[#d1d5db] mt-1 break-keep">탭하여 닫기 · 10초 후 자동 닫힘</p>
            </div>
          )}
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

const imgCache = new Map<string, HTMLImageElement>()
function loadImg(url: string) {
  let im = imgCache.get(url)
  if (!im) { im = new Image(); im.src = url; imgCache.set(url, im) }
  return im
}

/** PixelLab 동작 그림(가로 n칸 띠, 칸당 128px)에서 한 칸만 캔버스에 그린다 — 옆 칸이 비치거나 밀리지 않게 */
function Sprite({ src, frame, n = 9 }: { src: string; frame: number; n?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const f = Math.max(0, Math.min(n - 1, Math.floor(frame)))
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const im = loadImg(`${ART}/${src}.png`)
    const draw = () => {
      const ctx = c.getContext('2d')
      if (!ctx || !im.naturalWidth) return
      const w = im.naturalWidth / n
      ctx.imageSmoothingEnabled = false
      ctx.clearRect(0, 0, 128, 128)
      ctx.drawImage(im, f * w, 0, w, im.naturalHeight, 0, 0, 128, 128)
    }
    if (im.complete) draw(); else im.addEventListener('load', draw, { once: true })
  }, [src, f, n])
  return <canvas ref={ref} width={128} height={128} aria-hidden className="block w-full h-full" style={{ imageRendering: 'pixelated' }} />
}

/** 쓰는 그림을 미리 받아 둔다 — 동작이 바뀌는 순간 빈 칸이 깜빡이지 않게 */
function usePreload(srcs: string[]) {
  useEffect(() => {
    srcs.forEach(s => loadImg(`${ART}/${s}.png`))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcs.join(',')])
}

type Mood = 'nervous' | 'cheer' | 'happy' | 'slump'
