'use client'
// 추첨 무대 관중(2026-12-15 운영진 — 1차 「객석 그림 위에 얹은 관중」은 철제 기둥·뒷줄 의자 위에 떠 보여 바꿨다)
//   미라클 선수들이 노란 농구 유니폼(번호·헤어밴드·속에 받친 흰 티 등 각자 다르게)을 입고 팀장들을 U자로 둘러앉아
//   뒷모습으로 무대를 바라본다. PixelLab 으로 그린 6명(public/draft-show/fan-1~6.png · 128칸 × 9칸:
//   0 = 가만히 앉음 → 두 팔 들고 환호 → 다시 앉음). 뒷모습이라 좌우를 뒤집지 않는다(등 번호가 거꾸로 된다).
//   · 평소 = 가만히(살짝 숨 쉬듯 들썩) · 공에 팀 이름이 뜨는 순간 = 다 같이 환호(사람마다 조금씩 늦게) · 추첨이 끝나면 = 계속 환호
//   · 자리 = 넓은 무대 그림(studio-ultra-clean 1382×576) 기준 % — 바닥(아래 30% 안)에만, 팀장 셋(가로 31~69%)과는 겹치지 않게.
//     앞(아래)일수록 크고 밝게, 무대 쪽(위·안쪽)일수록 작고 어둡게 — 양쪽 팔이 무대로 모여드는 U자.
import { Sprite, pingpong, usePreload } from './draftShowArt'

/** 한 사람: 그림 번호 · 가로 가운데(%) · 바닥 높이(%) · 크기(그림 높이의 %) · 밝기 */
interface Fan { art: number; x: number; bottom: number; h: number; dim: number }
// 왼쪽 팔 [가로 가운데, 바닥, 크기] — 오른쪽은 가로만 100 − x 로 옮긴다
const SEATS: [number, number, number][] = [
  [26.5, 22, 15], [19.5, 24, 15], [12.5, 25, 15],   // 무대 쪽 — 작게
  [24, 12, 20], [15.5, 13, 20], [7, 15, 20],         // 가운데
  [19.5, 1, 26], [9, -2, 28],                        // 앞(화면 아래) — 크게
]
const dimOf = (h: number) => (h >= 26 ? 0.95 : h >= 20 ? 0.8 : 0.62)
// 이웃끼리 같은 사람이 겹치지 않게 그림 번호를 흩어 둔다
const LEFT_ART = [3, 1, 5, 6, 2, 4, 1, 5]
const RIGHT_ART = [2, 6, 4, 1, 5, 3, 4, 2]
function layout(arts: number[], right: boolean): Fan[] {
  return SEATS.map(([x, bottom, h], n) => ({ art: arts[n], x: right ? 100 - x : x, bottom, h, dim: dimOf(h) }))
}
const LEFT = layout(LEFT_ART, false)
const RIGHT = layout(RIGHT_ART, true)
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
  usePreload(['fan-1', 'fan-2', 'fan-3', 'fan-4', 'fan-5', 'fan-6'])
  const fans: { f: Fan; side: 'L' | 'R'; idx: number }[] = [
    ...LEFT.map((f, idx) => ({ f, side: 'L' as const, idx })),
    ...RIGHT.map((f, idx) => ({ f, side: 'R' as const, idx: idx + LEFT.length })),
  ]
  return (
    <div aria-hidden data-crowd className="absolute pointer-events-none" style={{ ...ext, zIndex: 21 }}>
      {fans.map(({ f, side, idx }) => {
        const delay = (idx * 137) % 420
        const frame = cheerFrom == null ? 0
          : reduced ? 5
          : cheerFrame(t - cheerFrom - delay, loop)
        const w = f.h * W_PER_H
                // 가만히 있을 땐 사람마다 다른 박자로 살짝 들썩(숨 쉬듯)
        const bob = reduced || frame !== 0 ? 0 : Math.sin((t + idx * 911) / (900 + (idx % 3) * 170)) * 0.6
        return (
          <div key={`${side}${idx}`} className="absolute"
            style={{ left: `${f.x}%`, bottom: `${f.bottom}%`, width: `${w}%`, height: `${f.h}%`,
              transform: `translate(-50%, ${bob.toFixed(2)}%)`,
              filter: `brightness(${f.dim})`, zIndex: Math.round(100 - f.bottom) }}>
            <Sprite src={`fan-${f.art}`} pick={() => frame} />
          </div>
        )
      })}
    </div>
  )
}
