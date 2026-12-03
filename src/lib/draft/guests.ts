// 게스트 판별 — 게스트 표시(is_guest) 또는 이름에 「게스트」.
// 이름만 보던 때 「노아」「권민창」처럼 이름에 게스트가 없는 게스트가 드래프트 후보에 섞였다(2026-12-03).
export function isGuestPlayer(p: string | { name: string; is_guest?: boolean | null }): boolean {
  if (typeof p === 'string') return p.includes('게스트')
  return !!p.is_guest || p.name.includes('게스트')
}
