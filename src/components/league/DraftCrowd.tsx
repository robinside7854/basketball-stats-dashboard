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
import { useEffect, useRef, useState } from 'react'
import { Sprite, pingpong, usePreload } from './draftShowArt'

/** 한 사람: 그림 번호 · 가로 가운데(%) · 바닥(%) · 크기(그림 높이 %) · 밝기 */
interface Fan { art: number; x: number; bottom: number; h: number; dim: number }
// 그림 안에서 머리 꼭대기 = 그림 위에서 31%(40/128)
// 한 줄로 같은 크기(2026-12-15 운영진 5차 「가운데만 밑으로 내리니 어색 · 일렬로 동일하게」) — 10명을 화면 폭에 고르게
//   좌표는 장면 픽셀(가로 1382 · 무대 그림 576 + 관중 띠) — 관중 띠 높이는 화면 높이에 맞춰 바뀌므로(아래 여백을 채움) 그림 기준 픽셀로 둔다
//   머리 꼭대기 = 무대 그림 바닥 바로 위(팀장 발 아래) · 이름표는 관중보다 위 층이라 가려지지 않는다
const HEAD_Y = 571
const ROW_H = 354
// 그림 1~4 = 민소매(흰 티·헤어밴드) · 5~8 = 반팔·덩치 큰 선수(「반팔도 · 여자 머리 X」) — 옆사람끼리 겹치지 않게 섞음
const ROW_ART = [3, 8, 5, 1, 7, 4, 2, 6, 5, 8]
/** 무대 그림 아래 관중 띠 높이(장면 픽셀) — 화면이 세로로 남으면 늘려 아래 검은 여백을 채운다 */
export function crowdStripFor(w: number, h: number): number {
  if (!(w > 0 && h > 0)) return 80
  return Math.max(40, Math.min(240, Math.round((1382 * h) / w - 576)))
}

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

export default function DraftCrowd({ t, cheerFrom, loop, reduced, strip }: {
  /** 무대 시각(ms, 멈춤 동안에도 흐르는 시각) */
  t: number
  /** 이 시각부터 환호(같은 시각 축) — 없으면 가만히 */
  cheerFrom: number | null
  /** 추첨이 끝난 뒤 — 환호를 멈추지 않는다 */
  loop: boolean
  reduced: boolean
  /** 관중 띠 높이(장면 픽셀) */
  strip: number
  }) {
  usePreload(['fan-1', 'fan-2', 'fan-3', 'fan-4', 'fan-5', 'fan-6', 'fan-7', 'fan-8'])
  const T = 576 + strip
  const top = HEAD_Y - ROW_H * (40 / 128)
  const fans = ROW_ART.map((art, idx) => ({ side: 'R' as const, idx,
    f: { art, x: 5 + idx * 10, bottom: ((T - top - ROW_H) / T) * 100, h: (ROW_H / T) * 100, dim: 0.55 } as Fan }))
  return (
    <div aria-hidden data-crowd className="absolute pointer-events-none" style={{ inset: 0, zIndex: 40 }}>
      {fans.map(({ f, side, idx }) => {
        const delay = (idx * 137) % 420
        const frame = cheerFrom == null ? 0
          : reduced ? 5
          : cheerFrame(t - cheerFrom - delay, loop)
        const w = (ROW_H / 1382) * 100
                // 가만히 있을 땐 사람마다 다른 박자로 살짝 들썩(숨 쉬듯)
        const bob = reduced || frame !== 0 ? 0 : Math.sin((t + idx * 911) / (900 + (idx % 3) * 170)) * 0.6
        return (
          <div key={`${side}${idx}`} data-fan className="absolute"
            style={{ left: `${f.x}%`, bottom: `${f.bottom}%`, width: `${w}%`, height: `${f.h}%`,
              transform: `translate(-50%, ${bob.toFixed(2)}%)`,
              filter: `brightness(${f.dim})`, zIndex: idx % 2 }}>
            <Sprite src={`fan-${f.art}`} pick={() => frame} />
          </div>
        )
      })}
    </div>
  )
}

/** 폰·세로 화면 관중(2026-12-17 운영진 「PC 관중을 폰에서는 아래에」) — 무대 아래 남는 자리를 채운다.
 *  앞줄 = 화면 아래 끝에서 잘리는 큰 뒷모습 4명, 자리가 넉넉하면 그 뒤 줄 5명(작고 어둡게). 환호 규칙은 넓은 화면과 같다. */
export function DraftCrowdPhone({ t, cheerFrom, loop, reduced }: { t: number; cheerFrom: number | null; loop: boolean; reduced: boolean }) {
  usePreload(['fan-1', 'fan-2', 'fan-3', 'fan-4', 'fan-5', 'fan-6', 'fan-7', 'fan-8'])
  const ref = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // 2026-12-18 운영진 「너무 작다 · 3~5명 상반신만」 — 크게 3~5명 한 줄 · 몸은 칸 아래에서 허리로 잘린다(상반신만) ·
  // 환호 때 팔은 칸 위(무대 쪽)로 삐져나가도 된다
  // 그림 칸 128 안 사람 = 가로 36% · 머리 꼭대기 위에서 33.6% · 허리 ≈ 머리 + 칸의 33%
  const ideal = Math.max(box.w * 0.5, (box.h - 6) / 0.4)   // 칸 아래 끝 = 허리 근처가 되는 크기
  const n = Math.max(3, Math.min(5, Math.floor(box.w / (ideal * 0.34))))
  const fh = Math.max(110, Math.min(ideal, box.w / (n * 0.34)))
  const headTop = 6
  // 허리(그림 위에서 70%)에서 늘 자른다 · 칸이 낮으면 머리가 보이게 더 잘라 올린다
  const fBottom = Math.min(-fh * 0.3, box.h - headTop - fh * (1 - 0.336))
  const rows: { art: number; x: number; w: number; bottom: number; dim: number; z: number }[] =
    [3, 8, 5, 1, 6].slice(0, n).map((art, i) => ({ art, x: (i + 0.5) * 100 / n, w: fh, bottom: fBottom, dim: 0.62, z: 1 }))
  return (
    <div ref={ref} aria-hidden data-crowd className="absolute inset-0 pointer-events-none" style={{ clipPath: 'inset(-50vh 0 0 0)' }}>
      {box.w > 0 && rows.map((f, idx) => {
        const delay = (idx * 137) % 420
        const frame = cheerFrom == null ? 0 : reduced ? 5 : cheerFrame(t - cheerFrom - delay, loop)
        const bob = reduced || frame !== 0 ? 0 : Math.sin((t + idx * 911) / (900 + (idx % 3) * 170)) * 0.6
        return (
          <div key={idx} data-fan className="absolute"
            style={{ left: `${f.x}%`, bottom: f.bottom, width: f.w, height: f.w, transform: `translate(-50%, ${bob.toFixed(2)}%)`, filter: `brightness(${f.dim})`, zIndex: f.z }}>
            <Sprite src={`fan-${f.art}`} pick={() => frame} />
          </div>
        )
      })}
    </div>
  )
}
