'use client'
import { DRAFT_TEAM_FONT } from '@/lib/league/teamShortName'
// 드래프트 캐릭터 그림(PixelLab 동작 띠) 공용 — 추첨 쇼(DraftLotteryShow)와 드래프트 화면 벤치(DraftCharacterBench)가 같이 쓴다.
//   띠 = 가로로 128px 칸을 이어 붙인 그림. 칸 수는 그림 폭에서 읽는다(동작마다 17·33칸 등 다르다).
import { useEffect, useRef } from 'react'
import { textOnBg } from '@/lib/util/contrastColor'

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

/** 팀장 그림 이름 — 본인 캐릭터면 p-<id>-<동작>, 아니면 자리별 기본 캐릭터 */
export function leaderArt(playerId: string | null | undefined, seatIdx: number, mood: string): string {
  if (playerId && PLAYER_ART.has(playerId)) return `p-${playerId}-${mood}`
  return `ld${(seatIdx % 3) + 1}-${GENERIC_FALLBACK[mood] ?? mood}`
}

const imgCache = new Map<string, HTMLImageElement>()
// 그림을 고쳐 다시 올리면 숫자를 올린다 — 같은 이름이라 기기에 남은 옛 그림을 계속 쓰던 일(2026-12-06 팀장 머리 잘림)
const ART_VER = '20261212c'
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
      // 144칸 그림(2026-12-06 운영진) = 128칸 그림 둘레에 여백(위 16 · 좌우 8)을 둔 것 —
      // 걷기·입장 그림의 머리 윗부분이 칸 밖으로 잘려 있어 머리를 이어 그렸다. 같은 크기·자리로 보이게 캔버스를 키워 위로 내민다.
      const big = Math.round(im.naturalHeight) === 144
      const size = big ? 144 : 128
      if (c.width !== size) { c.width = size; c.height = size }
      c.style.width = big ? '112.5%' : ''
      c.style.height = big ? '112.5%' : ''
      c.style.marginLeft = big ? '-6.25%' : ''
      c.style.marginTop = big ? '-12.5%' : ''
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

/** 무대 현수막(2026-12-12 운영진) — 배경 그림에 박혀 있던 팀 이름 현수막을 화면에서 그린다.
 *  팀 이름을 바꾸면 그대로 따라 바뀌고, 팀장 자리로 옮겨 다닐 수 있다. 색 = 그 팀 유니폼 색(API 의 team.color). */
export function TeamBanner({ name, color }: { name: string; color?: string | null }) {
  const bg = color || '#1d2738'
  const fg = textOnBg(bg)
  const light = fg !== '#ffffff'
  const edge = light ? '#1d2738' : '#f6ecd8'
  const shape = 'polygon(0 0, 100% 0, 100% 72%, 50% 100%, 0 72%)'
  const len = Math.max(2, [...name].length)
  return (
    <div className="relative w-full h-full" style={{ containerType: 'inline-size' }} aria-hidden>
      <div className="absolute inset-0" style={{ background: edge, clipPath: shape }} />
      <div className="absolute" style={{ inset: '4% 4% 6% 4%', background: bg, clipPath: shape }} />
      <div className="absolute inset-x-0 top-0 h-[9%]" style={{ background: '#0b1220', opacity: 0.55 }} />
      <p className="absolute inset-x-0 top-[20%] text-center font-black whitespace-nowrap leading-none"
        style={{ color: fg, fontSize: `max(12px, min(24cqw, ${Math.floor(88 / len)}cqw))`, fontFamily: DRAFT_TEAM_FONT, fontWeight: 400 }}>{name}</p>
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
