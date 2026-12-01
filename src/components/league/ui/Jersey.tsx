// 공유 그림(정규권 결과 · 참가 명단)의 팀 유니폼 색 표시 — 색 점보다 알아보기 쉽다(2026-12-01 운영진)
/** 민소매 농구 유니폼 그림 — 그 달 유니폼 색(색 점보다 알아보기 쉽다, 2026-12-01 운영진). 흰색도 보이게 회색 테두리. */
export function Jersey({ color }: { color: string }) {
  return (
    <svg width="30" height="34" viewBox="0 0 30 34" aria-hidden style={{ flex: 'none' }}>
      <path d="M8 1H11.5C12 6 13.4 8.2 15 8.2S18 6 18.5 1H22C22 7 24.5 11 28 12V33H2V12C5.5 11 8 7 8 1Z"
        fill={color} stroke="#9ca3af" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  )
}
