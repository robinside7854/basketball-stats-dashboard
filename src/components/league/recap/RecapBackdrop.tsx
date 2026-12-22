// 흰 장 배경 — 위에서 내려다본 반코트 선(2026-12-22 운영진 A안 시험)
//   · 코트는 하나이고 장을 넘기면 카메라가 옮겨 가듯 다른 자리가 보인다.
//   · 글자를 가리지 않게 아주 옅은 선만. 저장 그림(RecapExport)도 같은 자리를 쓴다.
const SPOT = [
  { x: 60, y: -120, r: 12 }, { x: 420, y: 60, r: 38 }, { x: -40, y: 240, r: -28 },
  { x: 330, y: -210, r: -8 }, { x: 180, y: 330, r: 160 }, { x: -60, y: 20, r: -52 },
]

/** spot = 그 장이 몇 번째 흰 장인지 */
export default function RecapBackdrop({ spot, show = true }: { spot: number; show?: boolean }) {
  const p = SPOT[Math.max(0, spot) % SPOT.length]
  return (
    <div aria-hidden data-recap-court className="absolute inset-0 -z-10 overflow-hidden pointer-events-none transition-opacity duration-300" style={{ opacity: show ? 1 : 0 }}>
      <svg viewBox="0 0 390 664" className="block w-full h-full" style={{ overflow: 'visible' }}>
        <g className="motion-safe:transition-transform motion-safe:duration-700 motion-safe:ease-out" fill="none" stroke="#F7EDDB" strokeWidth={4}
          style={{ transformOrigin: '0 0', transform: `translate(${p.x}px, ${p.y}px) rotate(${p.r}deg) scale(1.5)` }}>
          <rect x="-250" y="0" width="500" height="470" />
          <rect x="-80" y="0" width="160" height="190" />
          <circle cx="0" cy="190" r="60" />
          <path d="M-220 0V90A237 237 0 0 0 220 90V0" />
          <path d="M-60 470a60 60 0 0 1 120 0" />
          <circle cx="0" cy="52" r="9" />
          <path d="M-30 40h60M-40 52a40 40 0 0 0 80 0" />
        </g>
      </svg>
    </div>
  )
}

/** 이 장이 몇 번째 흰 장인지 */
export const courtSpot = (slides: { key: string; theme: string }[], key?: string) => slides.filter(s => s.theme === 'paper').findIndex(s => s.key === key)
