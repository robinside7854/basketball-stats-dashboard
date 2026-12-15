'use client'
// 추첨 무대 앞 관중(2026-12-15 운영진 3차 — 화면 = 객석에서 찍는 카메라)
//   카메라 바로 앞에 앉은 미라클 선수들의 머리·어깨 뒷모습을 화면 아래쪽에 크게 깐다(1인칭 원근 — 앞사람일수록 크고,
//   화면 아래 끝에서 잘린다). 무대 그림 위가 아니라 장면 앞(확대 층 밖)이라 총무 쪽으로 당겨도 관중은 그대로다.
//   그림 = PixelLab 미라클 선수 뒷모습 8명(public/draft-show/fan-1~8.png · 128칸 × 9칸: 0 = 가만히 → 두 팔 들고 환호 → 다시 앉음,
//   노란 민소매·반팔 유니폼 · 번호·헤어밴드·흰 티·덩치 등 각자 다르게 · 남자만). 뒷모습이라 좌우를 뒤집지 않는다(등 번호가 거꾸로 된다).
//   · 평소 = 가만히(살짝 숨 쉬듯 들썩) · 공에 팀 이름이 뜨는 순간 = 다 같이 환호(사람마다 조금씩 늦게) · 추첨이 끝나면 = 계속 환호
//   · 장면 = 무대 그림(1382×576)을 위로 올리고 그 아래 관중 띠(CROWD_STRIP)를 덧댄 1382×646 — % 는 이 장면 기준.
//     양쪽 = 맨 앞줄 크게·어둡게(역광), 그 뒤 줄 조금 작게 · 가운데(팀장 앞) = 머리만 관중 띠 안에 — 팔을 들어도
//     팀장 발(장면 아래에서 약 15%)에 닿지 않는 높이까지(팀장·이름을 가리지 않게).
import { Sprite, pingpong, usePreload } from './draftShowArt'

/** 한 사람: 그림 번호 · 가로 가운데(%) · 바닥(%) · 크기(그림 높이 %) · 밝기 */
interface Fan { art: number; x: number; bottom: number; h: number; dim: number }
// 왼쪽 [가로 가운데, 머리 꼭대기 높이(%), 크기] — 오른쪽은 가로만 100 − x
//   그림 안에서 머리 꼭대기 = 그림 위에서 31%(40/128) → 바닥 = 머리 높이 − 크기 × 0.69
const HEAD_AT = 1 - 40 / 128
const SEATS: [number, number, number][] = [
  [13, 26, 54], [24.5, 22, 50],   // 뒷줄 — 조금 작게
  [5, 30, 64], [18.5, 27, 62],    // 맨 앞줄 — 크게(화면 아래에서 잘림) · 가운데 줄과 크기 차이가 너무 나지 않게(2026-12-15 운영진)
]
// 가운데 = 팀장 바로 앞줄 — 팀장 사이 틈에 앉아 머리만(관중 띠 안) · 팔을 들어도 팀장 발 높이까지 · 이름표 자리(팀장 바로 아래)는 비운다
const CENTER: [number, number, number, number][] = [
  [29, 9, 54, 6], [42.8, 8, 56, 7], [57.2, 8, 56, 2], [71, 9, 54, 5],
]
const dimOf = (h: number) => (h >= 60 ? 0.45 : 0.6)
// 그림 1~4 = 민소매(흰 티·헤어밴드) · 5~8 = 반팔·덩치 큰 선수(2026-12-15 운영진 「반팔도 · 여자 머리 X」)
const LEFT_ART = [3, 8, 5, 1]
const RIGHT_ART = [7, 4, 2, 6]
function layout(arts: number[], right: boolean): Fan[] {
  return SEATS.map(([x, top, h], n) => ({ art: arts[n], x: right ? 100 - x : x, bottom: top - h * HEAD_AT, h, dim: dimOf(h) }))
}
const LEFT = layout(LEFT_ART, false)
const RIGHT = layout(RIGHT_ART, true)
const MID: Fan[] = CENTER.map(([x, top, h, art]) => ({ art, x, bottom: top - h * HEAD_AT, h, dim: 0.5 }))
/** 무대 그림 아래 덧대는 관중 띠(그림 가로 1382 기준 높이) — 장면 = 1382 × (576 + 이 값) */
export const CROWD_STRIP = 80
/** 장면 가로:세로 — 정사각 그림의 폭(%) = 높이(%) × 이 값 */
const W_PER_H = (576 + CROWD_STRIP) / 1382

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

export default function DraftCrowd({ t, cheerFrom, loop, reduced }: {
  /** 무대 시각(ms, 멈춤 동안에도 흐르는 시각) */
  t: number
  /** 이 시각부터 환호(같은 시각 축) — 없으면 가만히 */
  cheerFrom: number | null
  /** 추첨이 끝난 뒤 — 환호를 멈추지 않는다 */
  loop: boolean
  reduced: boolean
  }) {
  usePreload(['fan-1', 'fan-2', 'fan-3', 'fan-4', 'fan-5', 'fan-6', 'fan-7', 'fan-8'])
  const fans: { f: Fan; side: 'L' | 'R' | 'M'; idx: number }[] = [
    ...LEFT.map((f, idx) => ({ f, side: 'L' as const, idx })),
    ...RIGHT.map((f, idx) => ({ f, side: 'R' as const, idx: idx + LEFT.length })),
    ...MID.map((f, idx) => ({ f, side: 'M' as const, idx: idx + LEFT.length * 2 })),
  ]
  return (
    <div aria-hidden data-crowd className="absolute pointer-events-none" style={{ inset: 0, zIndex: 40 }}>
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
              filter: `brightness(${f.dim})`, zIndex: Math.round(f.h) }}>
            <Sprite src={`fan-${f.art}`} pick={() => frame} />
          </div>
        )
      })}
    </div>
  )
}
