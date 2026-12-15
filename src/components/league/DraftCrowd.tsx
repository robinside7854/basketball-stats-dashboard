'use client'
// 추첨 무대 양옆 관중석(2026-12-15 운영진 「PC 가로 화면 좌우가 텅 비어 보인다」)
//   PixelLab 으로 그린 관중 6명(public/draft-show/crowd-1~6.png · 128칸 × 9칸: 0 = 가만히 앉음 → 두 팔 들고 환호 → 다시 앉음)을
//   왼쪽·오른쪽 관중석에 세 줄로 앉힌다. 오른쪽은 좌우를 뒤집어 무대(가운데)를 본다.
//   · 평소 = 가만히(살짝 숨 쉬듯 들썩) · 공에 팀 이름이 뜨는 순간 = 다 같이 환호(사람마다 조금씩 늦게) · 추첨이 끝나면 = 계속 환호
//   · 자리 = 넓은 무대 그림(studio-ultra-clean 1382×576) 기준 % — 그림 양옆(가운데 4:3 칸 밖)에만 앉는다.
import { Sprite, pingpong, usePreload } from './draftShowArt'

/** 한 사람: 그림 번호 · 가로 가운데(%) · 바닥 높이(%) · 크기(그림 높이의 %) · 밝기 */
interface Fan { art: number; x: number; bottom: number; h: number; dim: number }
const ROWS: { bottom: number; h: number; dim: number; xs: number[] }[] = [
  { bottom: 49, h: 15, dim: 0.45, xs: [3.4, 9.4, 15.4] },   // 뒷줄 — 작고 어둡게
  { bottom: 35, h: 19, dim: 0.65, xs: [5.2, 12.6, 19.6] },  // 가운뎃줄
  { bottom: 16, h: 24, dim: 0.88, xs: [5.4, 15.8] },        // 앞줄(바닥 쪽) — 크고 밝게
]
// 이웃끼리 같은 사람이 겹치지 않게 그림 번호를 흩어 둔다
const LEFT_ART = [1, 4, 6, 5, 2, 3, 4, 1]
const RIGHT_ART = [3, 5, 2, 6, 1, 4, 2, 6]
function layout(arts: number[]): Fan[] {
  const out: Fan[] = []
  let n = 0
  for (const r of ROWS) for (const x of r.xs) out.push({ art: arts[n++ % arts.length], x, bottom: r.bottom, h: r.h, dim: r.dim })
  return out
}
const LEFT = layout(LEFT_ART)
const RIGHT = layout(RIGHT_ART)
/** 그림 가로:세로 = 1382:576 — 정사각 그림의 폭(%) = 높이(%) × 이 값 */
const W_PER_H = 576 / 1382

const RISE_F = 4          // 0~3 = 일어나며 팔 올림
const HOLD_MS = 2600      // 팔 든 채 들썩(3~6 왕복)
const STEP = 85

/** 환호 시작 뒤 d ms 의 칸 — 한 번 환호하고 앉는다(loop 면 계속 들썩) */
function cheerFrame(d: number, loop: boolean): number {
  if (d < 0) return 0
  const i = Math.floor(d / STEP)
  if (i < RISE_F) return i
  if (loop || d < RISE_F * STEP + HOLD_MS) return pingpong(i - RISE_F, 3, 6)
  const e = Math.floor((d - RISE_F * STEP - HOLD_MS) / 95)
  return e === 0 ? 7 : e === 1 ? 8 : 0
}

export default function DraftCrowd({ t, cheerFrom, loop, reduced, ext }: {
  /** 무대 시각(ms, 멈춤 동안에도 흐르는 시각) */
  t: number
  /** 이 시각부터 환호(같은 시각 축) — 없으면 가만히 */
  cheerFrom: number | null
  /** 추첨이 끝난 뒤 — 환호를 멈추지 않는다 */
  loop: boolean
  reduced: boolean
  /** 넓은 그림 칸의 자리(부모의 EXT) */
  ext: React.CSSProperties
}) {
  usePreload(['crowd-1', 'crowd-2', 'crowd-3', 'crowd-4', 'crowd-5', 'crowd-6'])
  const fans: { f: Fan; side: 'L' | 'R'; idx: number }[] = [
    ...LEFT.map((f, idx) => ({ f, side: 'L' as const, idx })),
    ...RIGHT.map((f, idx) => ({ f, side: 'R' as const, idx: idx + LEFT.length })),
  ]
  return (
    <div aria-hidden data-crowd className="absolute pointer-events-none" style={ext}>
      {fans.map(({ f, side, idx }) => {
        const delay = (idx * 137) % 420
        const frame = cheerFrom == null ? 0
          : reduced ? 5
          : cheerFrame(t - cheerFrom - delay, loop)
        const w = f.h * W_PER_H
        const left = side === 'L' ? f.x : 100 - f.x
        // 가만히 있을 땐 사람마다 다른 박자로 살짝 들썩(숨 쉬듯)
        const bob = reduced || frame !== 0 ? 0 : Math.sin((t + idx * 911) / (900 + (idx % 3) * 170)) * 0.6
        return (
          <div key={`${side}${idx}`} className="absolute"
            style={{ left: `${left}%`, bottom: `${f.bottom}%`, width: `${w}%`, height: `${f.h}%`,
              transform: `translate(-50%, ${bob.toFixed(2)}%)${side === 'R' ? ' scaleX(-1)' : ''}`,
              filter: `brightness(${f.dim})`, zIndex: Math.round(100 - f.bottom) }}>
            <Sprite src={`crowd-${f.art}`} pick={() => frame} />
          </div>
        )
      })}
    </div>
  )
}
