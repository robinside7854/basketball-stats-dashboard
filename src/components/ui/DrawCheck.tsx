/** 성공 표시 체크 — 나타날 때 선이 「톡」 그려진다(2026-12-18 운영진 · 릴스 「움직임 더하기」 4번).
 *  circle = 동그라미 테두리도 같이 그림(알림 아이콘용). 다시 그리려면 key 를 바꿔 다시 붙인다.
 *  동작 줄이기 기기는 처음부터 다 그려진 채(globals.css `mm-check-draw`). */
export default function DrawCheck({ size = 20, circle = false, strokeWidth = 2.5 }: { size?: number; circle?: boolean; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`mm-check-draw${circle ? ' mm-check-circle' : ''}`}>
      {circle && <circle cx="12" cy="12" r="10" pathLength={1} />}
      <path d={circle ? 'm7.5 12.5 3 3 6-6.5' : 'M4 12l5 5L20 6'} pathLength={1} />
    </svg>
  )
}
