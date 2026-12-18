'use client'
import { DRAFT_TEAM_FONT } from '@/lib/league/teamShortName'
// 드래프트 캐릭터 그림(PixelLab 동작 띠) 공용 — 추첨 쇼(DraftLotteryShow)와 드래프트 화면 벤치(DraftCharacterBench)가 같이 쓴다.
//   띠 = 가로로 128px 칸을 이어 붙인 그림. 칸 수는 그림 폭에서 읽는다(동작마다 17·33칸 등 다르다).
import { useEffect, useRef } from 'react'
import { textOnBg, relativeLuminance } from '@/lib/util/contrastColor'

export const ART = '/draft-show'
/** 본인 캐릭터가 그려진 선수(public/draft-show/p-<id>-<동작>.png) — 없으면 자리별 기본 캐릭터(ld1~3) */
export const PLAYER_ART = new Set([
  'de588497-78ed-472c-b3b0-f2b43c63e506',
  'c20c022d-4e05-455b-a6ab-5e8e643ad5a0',
  '3679abf1-4fcb-4213-ae91-11d18ba21643',
  // 리허설 팀장(2026-12-04 운영진) — 몸·동작은 김로빈·박현욱 그림 그대로, 얼굴 색만 바꿈
  '7c229a37-5098-4c14-bc27-87d868a8bb4b',   // 김용운(김로빈 몸 + 밝은 피부)
  'a4fac217-ef5a-4fec-b7e0-ea1382642238',   // 홍상진(박현욱 몸 + 희끗한 머리)
  // 27.1Q 팀장(2026-12-12 운영진 — 유승원·김성현·정경윤) · 두 사람은 PixelLab 으로 새로 그림
  '060df61a-4c82-40e4-b483-a796dea75620',   // 김성현(2026-12-12 PixelLab 새로 — 두건·큰 코·수염 · 회색 정장 · 동작 17칸)
  '7b8bafdd-c527-4567-9925-e641d5c28324',   // 정경윤(2026-12-12 PixelLab 새로 — 가르마 머리 · 남색 정장 · 동작 17칸, 입장·걷기는 144칸)
])
/** 본인 캐릭터에만 있는 동작 — 기본 캐릭터는 가까운 동작으로 바꿔 그린다 */
const GENERIC_FALLBACK: Record<string, string> = { think: 'nervous', fold: 'nervous', point: 'cheer', clap: 'cheer', clutch: 'slump' }

/** 드래프트 끝 단체 환호 — 의자에서 일어나 트로피를 머리 위로(2026-12-17 운영진 · PixelLab 17칸, 176칸 그림).
 *  여기 없는 팀장은 종전 「만세」(cheer)로 대신한다. */
export const FINALE_ART = new Set([
  'c20c022d-4e05-455b-a6ab-5e8e643ad5a0',   // 유승원
  '7b8bafdd-c527-4567-9925-e641d5c28324',   // 정경윤
  '060df61a-4c82-40e4-b483-a796dea75620',   // 김성현
])
export const hasFinaleArt = (playerId: string | null | undefined) => !!playerId && FINALE_ART.has(playerId)

/** 팀장 그림 이름 — 본인 캐릭터면 p-<id>-<동작>, 아니면 자리별 기본 캐릭터 */
export function leaderArt(playerId: string | null | undefined, seatIdx: number, mood: string): string {
  if (mood === 'finale' && !hasFinaleArt(playerId)) mood = 'cheer'
  if (playerId && PLAYER_ART.has(playerId)) return `p-${playerId}-${mood}`
  return `ld${(seatIdx % 3) + 1}-${GENERIC_FALLBACK[mood] ?? mood}`
}

const imgCache = new Map<string, HTMLImageElement>()
// 그림을 고쳐 다시 올리면 숫자를 올린다 — 같은 이름이라 기기에 남은 옛 그림을 계속 쓰던 일(2026-12-06 팀장 머리 잘림)
export const ART_VER = '20261217a'
export function loadImg(url: string) {
  let im = imgCache.get(url)
  if (!im) { im = new Image(); im.src = url.includes('?') ? url : `${url}?v=${ART_VER}`; imgCache.set(url, im) }
  return im
}

/** 띠의 칸 수(아직 안 받았으면 null) */
export function frameCount(src: string): number | null {
  const im = loadImg(`${ART}/${src}.png`)
  return im.naturalWidth ? Math.max(1, Math.round(im.naturalWidth / im.naturalHeight)) : null
}

/** 앞뒤로 오가는 반복(왕복) — lo~hi 사이 */
export function pingpong(i: number, lo: number, hi: number) {
  const span = hi - lo
  if (span <= 0) return lo
  const m = ((i % (2 * span)) + 2 * span) % (2 * span)
  return lo + (m <= span ? m : 2 * span - m)
}

/** 띠에서 한 칸만 캔버스에 그린다 — 옆 칸이 비치거나 밀리지 않게. pick(n) = 칸 수 n 일 때 그릴 칸 */
export function Sprite({ src, pick }: { src: string; pick: (n: number) => number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const im = loadImg(`${ART}/${src}.png`)
    const draw = () => {
      const ctx = c.getContext('2d')
      if (!ctx || !im.naturalWidth) return
      const n = Math.max(1, Math.round(im.naturalWidth / im.naturalHeight))
      const f = Math.max(0, Math.min(n - 1, Math.floor(pick(n))))
      const w = im.naturalWidth / n
      // 128칸보다 큰 그림 = 128칸 그림 둘레에 여백(위 = 늘어난 만큼 · 좌우 = 그 절반)을 둔 것 —
      // 144칸(2026-12-06 · 위 16 · 좌우 8 — 걷기·입장 머리) · 176칸(2026-12-17 · 위 48 · 좌우 24 — 트로피를 머리 위로).
      // 같은 크기·자리로 보이게 캔버스를 키워 위·옆으로 내민다.
      const size = Math.max(128, Math.round(im.naturalHeight))
      const big = size > 128
      const pad = size - 128
      if (c.width !== size) { c.width = size; c.height = size }
      c.style.width = big ? `${size / 128 * 100}%` : ''
      c.style.height = big ? `${size / 128 * 100}%` : ''
      c.style.marginLeft = big ? `${-pad / 2 / 128 * 100}%` : ''
      c.style.marginTop = big ? `${-pad / 128 * 100}%` : ''
      c.style.maxWidth = big ? 'none' : ''
      ctx.imageSmoothingEnabled = false
      ctx.clearRect(0, 0, size, size)
      ctx.drawImage(im, f * w, 0, w, im.naturalHeight, 0, 0, size, size)
    }
    if (im.complete) draw(); else im.addEventListener('load', draw, { once: true })
  })
  return <canvas ref={ref} width={128} height={128} aria-hidden className="block w-full h-full" style={{ imageRendering: 'pixelated' }} />
}

/** 쓰는 그림을 미리 받아 둔다 — 동작이 바뀌는 순간 빈 칸이 깜빡이지 않게 */
export function usePreload(srcs: string[]) {
  useEffect(() => {
    srcs.forEach(s => loadImg(`${ART}/${s}.png`))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcs.join(',')])
}

/** 총무 이름표(2026-12-04 운영진) — 두 발 가운데 바로 아래. 그림 칸(128px)에서 발 = 가로 52~87px · 아래 끝 123px(실측) */
export function HostTag({ side = false }: { side?: boolean } = {}) {
  // side = 캐릭터 왼쪽 옆(추첨 무대 — 발밑에 두면 앞줄 팀장 머리에 가렸다, 2026-12-04)
  return (
    <span style={side ? { right: '78%', top: '70%' } : { left: '54%', top: '97%' }} className={`absolute ${side ? '' : '-translate-x-1/2'} z-[35] px-2 py-0.5 rounded-md bg-[var(--mm-yellow)] text-[var(--mm-black)] text-xs font-black whitespace-nowrap shadow`}>
      총무 김민수
    </span>
  )
}

/** 무대 현수막(2026-12-12 운영진 · 2026-12-17 「걸개 현수막」으로 다시 그림) — 배경 그림에 박혀 있던 팀 이름 현수막을 화면에서 그린다.
 *  나무 막대에 걸린 천 · 금색 테두리 · 세로 주름 · 아래 제비꼬리. 팀 이름을 바꾸면 그대로 따라 바뀌고, 팀장 자리로 옮겨 다닐 수 있다.
 *  색 = 그 팀 유니폼 색을 무대용으로 다듬은 것(노랑 = 금빛 노랑 · 흰색 = 아이보리 · 검정 = 진회색 + 노란 글자, `bannerPalette`). */
const GOLD = '#d9a521'
export function bannerPalette(color?: string | null): { bg: string; fg: string } {
  const c = (color || '').toLowerCase()
  if (!c) return { bg: '#1d2738', fg: '#ffd23f' }
  const lum = relativeLuminance(c)
  if (c === '#f5c400' || c === '#ffd23f') return { bg: '#f2b705', fg: '#14213d' }   // 노랑
  if (lum > 0.85) return { bg: '#efe8d8', fg: '#14213d' }                              // 흰색 → 아이보리
  if (lum < 0.03) return { bg: '#1d212a', fg: '#ffd23f' }                              // 검정 → 진회색 + 노란 글자
  return { bg: c, fg: textOnBg(c) === '#ffffff' ? '#ffffff' : '#14213d' }
}
export function TeamBanner({ name, color }: { name: string; color?: string | null }) {
  const { bg, fg } = bannerPalette(color)
  const tail = 'polygon(0 0, 100% 0, 100% 100%, 50% 78%, 0 100%)'
  const len = Math.max(2, [...name].length)
  return (
    <div className="relative w-full h-full" style={{ containerType: 'inline-size' }} aria-hidden>
      {/* 금색 테두리 = 천 모양 그대로 한 겹 크게 */}
      <div className="absolute inset-x-0 top-[6%] bottom-0" style={{ background: GOLD, clipPath: tail }} />
      <div className="absolute overflow-hidden" style={{ left: '3.5%', right: '3.5%', top: '9%', bottom: '6%', background: bg, clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 76%, 0 100%)' }}>
        {/* 세로 주름 — 밝은 줄·어두운 줄 */}
        <div className="absolute inset-0" style={{ background: 'repeating-linear-gradient(90deg, rgba(255,255,255,.10) 0 6%, transparent 6% 22%, rgba(0,0,0,.10) 22% 30%, transparent 30% 50%)' }} />
        <div className="absolute left-[6%] right-[6%] top-[10%] h-[3%]" style={{ background: GOLD }} />
      </div>
      {/* 나무 막대 + 금색 끝 장식 */}
      <div className="absolute -left-[3%] -right-[3%] top-0 h-[9%] rounded-sm" style={{ background: 'linear-gradient(#6b4a1c, #3a2710)' }}>
        <span className="absolute -left-[3%] -top-1/4 w-[7%] aspect-square rounded-full" style={{ background: '#e0b13a', boxShadow: 'inset -2px -2px 0 #9c7419' }} />
        <span className="absolute -right-[3%] -top-1/4 w-[7%] aspect-square rounded-full" style={{ background: '#e0b13a', boxShadow: 'inset -2px -2px 0 #9c7419' }} />
      </div>
      <p className="absolute inset-x-0 top-[30%] text-center whitespace-nowrap leading-none"
        style={{ color: fg, fontSize: `max(12px, min(24cqw, ${Math.floor(88 / len)}cqw))`, fontFamily: DRAFT_TEAM_FONT, fontWeight: 400, textShadow: '0 2px 0 rgba(0,0,0,.25)' }}>{name}</p>
    </div>
  )
}

/** 추첨 공 = 픽셀 농구공(2026-12-12 점검 — 매끈한 크림 공이 픽셀 무대와 어긋났다).
 *  17×17 칸 · 가운데 십자 솔기 + 양쪽 곡선 솔기 · 왼쪽 위 밝게, 오른쪽 아래 어둡게. */
const BALL_N = 17
const BALL_CELLS: { x: number; y: number; c: string }[] = (() => {
  const out: { x: number; y: number; c: string }[] = []
  const c = (BALL_N - 1) / 2, r = BALL_N / 2
  for (let y = 0; y < BALL_N; y++) for (let x = 0; x < BALL_N; x++) {
    const dx = x - c, dy = y - c, d = Math.hypot(dx, dy)
    if (d > r - 0.35) continue
    let col: string
    if (d > r - 1.35) col = '#3a1606'                                   // 테두리
    else if (x === c || y === c) col = '#2a1004'                         // 십자 솔기
    else if (Math.abs(Math.hypot(x + 3.2, dy) - 8.6) < 0.55 || Math.abs(Math.hypot(x - BALL_N + 1 - 3.2, dy) - 8.6) < 0.55) col = '#2a1004' // 곡선 솔기
    else {
      const light = -(dx + dy) / (2 * r)                                  // 왼쪽 위가 밝다
      col = light > 0.32 ? '#ffb46a' : light > 0.05 ? '#f08a3c' : light > -0.3 ? '#d9691f' : '#a94b12'
    }
    out.push({ x, y, c: col })
  }
  return out
})()
export function PixelBall({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <svg aria-hidden viewBox={`0 0 ${BALL_N} ${BALL_N}`} shapeRendering="crispEdges" className={className} style={style}>
      {BALL_CELLS.map(p => <rect key={`${p.x}-${p.y}`} x={p.x} y={p.y} width={1.02} height={1.02} fill={p.c} />)}
    </svg>
  )
}

/** 무대 배경 움직임(2026-12-17 운영진) — 세 무대 그림(studio-core·clean·ultra)이 같이 쓰는 가운데 768×576 그림 칸 위에 얹는다.
 *  ① 천장 전광판 고리 = 밝은 띠가 쓸고 지나가며 LED 가 반짝(fx-ring, 그림에서 LED 만 골라 밝힌 16칸)
 *  ② 천장 조명 = 가끔 별처럼 반짝(fx-glint) ③ 관중석 = 여기저기 카메라 플래시(fx-flash) — 반짝 그림은 PixelLab.
 *  부모 칸 = 가운데 그림 칸(inset 0). 동작 줄이기 기기에서는 그리지 않는다. 캐릭터보다 뒤 · 어둡게 깔기보다 앞에 둔다. */
const FX_W = 768, FX_H = 576
const fxBox = (x: number, y: number, w: number, h: number) => ({ left: `${x / FX_W * 100}%`, top: `${y / FX_H * 100}%`, width: `${w / FX_W * 100}%`, height: `${h / FX_H * 100}%` })
// 조명 자리(그림 실측 — 흰 조명 머리 가운데)
const FX_GLINTS: [number, number, number][] = [[61, 60, 0], [755, 61, 1.3], [681, 80, 2.4], [618, 99, 0.7], [208, 180, 1.9], [258, 184, 3.1]]
// 관중석(오른쪽 객석 · 왼쪽 끝) — x · y · 지연(초) · 주기(초)
const FX_FLASHES: [number, number, number, number][] = [
  [505, 262, 0.4, 5.3], [560, 300, 2.1, 6.1], [612, 248, 3.6, 4.7], [655, 330, 1.2, 7.3], [700, 282, 4.4, 5.9],
  [742, 318, 0.9, 6.7], [585, 345, 5.2, 8.1], [728, 245, 2.9, 6.9], [24, 300, 3.3, 7.7], [470, 318, 6.0, 8.9],
]
export function StageFx() {
  return (
    <div aria-hidden className="absolute inset-0 pointer-events-none motion-reduce:hidden">
      <div className="absolute" style={{ ...fxBox(205, 12, 355, 163), backgroundImage: `url(${ART}/fx-ring.png?v=${ART_VER})`, backgroundSize: '1600% 100%', imageRendering: 'pixelated', animation: 'dsFxRing 2.6s steps(15) infinite' }} />
      {FX_GLINTS.map(([x, y, d], i) => (
        <img key={`g${i}`} src={`${ART}/fx-glint.png?v=${ART_VER}`} alt="" className="absolute opacity-0"
          style={{ ...fxBox(x - 11, y - 11, 22, 22), height: 'auto', aspectRatio: '1', imageRendering: 'pixelated', animation: `dsFxGlint 4.2s ${d}s ease-out infinite` }} />
      ))}
      {FX_FLASHES.map(([x, y, d, p], i) => (
        <img key={`f${i}`} src={`${ART}/fx-flash.png?v=${ART_VER}`} alt="" className="absolute opacity-0"
          style={{ ...fxBox(x - 8, y - 8, 16, 16), height: 'auto', aspectRatio: '1', imageRendering: 'pixelated', animation: `dsFxFlash ${p}s ${d}s steps(4) infinite` }} />
      ))}
      <style>{`
        @keyframes dsFxRing { from { background-position: 0% 0 } to { background-position: 100% 0 } }
        @keyframes dsFxGlint { 0%, 70%, 100% { opacity: 0; transform: scale(.3) rotate(0deg) } 78% { opacity: .95; transform: scale(1) rotate(20deg) } 88% { opacity: 0; transform: scale(.4) rotate(40deg) } }
        @keyframes dsFxFlash { 0%, 92%, 100% { opacity: 0; transform: scale(.5) } 94% { opacity: 1; transform: scale(1.15) } 97% { opacity: .5; transform: scale(.8) } }
      `}</style>
    </div>
  )
}

/** 드래프트 현장 배경(2026-12-17 운영진 「추첨 끝 ~ 드래프트 끝까지 현장 분위기 유지」) —
 *  화면 전체 뒤에 무대 그림(넓은 판)을 흐리고 어둡게 깐다. 앞의 무대·카드가 그 위에 떠 보인다.
 *  z -1 이라 html.mm-draft-arena 가 body·.mm-shell 바탕을 투명하게 풀어 줘야 보인다(globals). */
export function ArenaBackdrop() {
  return (
    <div aria-hidden className="fixed inset-0 pointer-events-none overflow-hidden bg-[#05060a]" style={{ zIndex: -1 }}>
      <div className="absolute left-1/2 top-1/2"
        style={{ width: 'max(100vw, calc(100vh * 1382 / 576))', aspectRatio: '1382 / 576', transform: 'translate(-50%, -50%) scale(1.08)',
          backgroundImage: `url(${ART}/studio-ultra-clean.png?v=${ART_VER})`, backgroundSize: '100% 100%', imageRendering: 'pixelated',
          filter: 'blur(6px) brightness(.5) saturate(1.15)' }} />
      <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse 80% 70% at 50% 40%, #05060a33, #05060ad9)' }} />
    </div>
  )
}
