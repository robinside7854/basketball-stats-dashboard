'use client'
// 종이 한 장이 휘며 왼쪽으로 넘어가는 그림 (2026-12-25 운영진 「책처럼 부드럽게」)
//   종이를 세로 띠로 나눠 앞 띠에 뒤 띠를 경첩처럼 잇고, 바깥 띠일수록 먼저 돌린다 → 오른쪽 끝부터 말려 올라간다.
//   움직이는 값은 transform·opacity 뿐(globals 규칙) — 각도는 미리 찍어 두고 브라우저가 잇는다.
import type { ReactNode } from 'react'

const STRIPS = 10
const STEPS = 30
/** 책등 쪽이 바깥 끝보다 늦게 도는 몫 — 클수록 더 말린다 */
const LAG = 0.38
/** 종이 그늘 — 우드톤에 맞춘 따뜻한 갈색 */
const SHADE = '#5b3a17'

const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return 0.5 - Math.cos(Math.PI * c) / 2 }
/** t(0~1) 때 i 번째 띠가 바닥에서 들린 각도 */
function angleAt(i: number, t: number): number {
  const s = i / (STRIPS - 1)
  return (115 + 65 * s) * smooth((t - LAG * (1 - s)) / (1 - LAG))
}
const TIMES = Array.from({ length: STEPS + 1 }, (_, k) => k / STEPS)

/** 넘기기 시작 — 모든 띠를 한꺼번에 움직인다. 돌려준 목록의 cancel 로 치운다 */
export function turnPaper(root: HTMLElement, ms: number): Animation[] {
  const opts: KeyframeAnimationOptions = { duration: ms, easing: 'linear', fill: 'forwards' }
  const rad = (deg: number) => (deg * Math.PI) / 180
  const out: Animation[] = []
  root.querySelectorAll<HTMLElement>('[data-strip]').forEach((el, i) => {
    out.push(el.animate(TIMES.map(t => ({ transform: `rotateY(${-(angleAt(i, t) - (i ? angleAt(i - 1, t) : 0)).toFixed(2)}deg)` })), opts))
    // 띠마다 왼쪽 그늘 + 오른쪽 그늘을 겹쳐 옆 띠와 밝기가 이어지게 — 한 가지로 칠하면 줄무늬처럼 층져 보인다
    el.querySelectorAll<HTMLElement>(':scope > [data-face] > [data-shade]').forEach(sh => {
      const [side, edge] = (sh.dataset.shade ?? '').split('-')
      const at = i + Number(edge) - 0.5
      sh.animate(TIMES.map(t => {
        const a = rad(angleAt(Math.max(0, Math.min(STRIPS - 1, at)), t))
        return { opacity: side === 'front' ? 0.34 * Math.sin(Math.min(Math.PI / 2, a)) : 0.06 + 0.28 * Math.sin(Math.max(Math.PI / 2, a)) }
      }), opts)
    })
  })
  return out
}

export default function PaperPage({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  const w = width / STRIPS
  const strip = (i: number): ReactNode => {
    if (i >= STRIPS) return null
    // 띠 사이에 실금이 보이지 않게 1px 겹친다
    const face = { width: w + (i < STRIPS - 1 ? 1 : 0), height, background: 'var(--mm-panel)', backfaceVisibility: 'hidden' as const, WebkitBackfaceVisibility: 'hidden' as const }
    const shade = (side: 'front' | 'back') => [0, 1].map(edge => (
      // 뒷면은 뒤집혀 있어 왼쪽·오른쪽이 반대다
      <span key={edge} data-shade={`${side}-${edge}`} className="absolute inset-0"
        style={{ opacity: 0, background: `linear-gradient(to ${(edge === 1) === (side === 'front') ? 'left' : 'right'}, ${SHADE}, transparent)` }} />
    ))
    return (
      <div data-strip className="absolute top-0" style={{ left: i ? w : 0, width: w, height, transformOrigin: 'left center', transformStyle: 'preserve-3d', willChange: 'transform' }}>
        <div data-face className="absolute inset-0 overflow-hidden" style={face}>
          <div className="absolute top-0" style={{ left: -i * w, width, height }}>{children}</div>
          {shade('front')}
        </div>
        <div data-face className="absolute inset-0 overflow-hidden" style={{ ...face, transform: 'rotateY(180deg)' }}>{shade('back')}</div>
        {strip(i + 1)}
      </div>
    )
  }
  return <>{strip(0)}</>
}
