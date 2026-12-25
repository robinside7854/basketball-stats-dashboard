// 박스스코어 열 목록 — 정본(2026-12-25 운영진 「광고 리포트처럼 열을 고르게」).
//   PC 표(statTable)·폰 밀기 표(MobileScrollTable)가 같은 열 이름(key)을 쓴다.
//   고른 열이 없으면(null) 두 표 모두 종전 열 그대로.
export const BOX_COLS = [
  { key: 'pts', label: '득점' },
  { key: 'reb', label: '리바' },
  { key: 'oreb', label: '공격 리바' },
  { key: 'dreb', label: '수비 리바' },
  { key: 'ast', label: '어시' },
  { key: 'stl', label: '스틸' },
  { key: 'blk', label: '블록' },
  { key: 'tov', label: '턴오버' },
  { key: 'fg', label: '야투' },
  { key: 'fg3', label: '3점' },
  { key: 'ft', label: '자유투' },
  { key: 'lay', label: '레이업' },
  { key: 'post', label: '골밑' },
  { key: 'mid', label: '미들' },
  { key: 'fb_pts', label: '속공 득점' },
  { key: 'pf', label: '파울' },
] as const
export type BoxColKey = typeof BOX_COLS[number]['key']
const KEYS = new Set<string>(BOX_COLS.map(c => c.key))

/** 저장값 검사 — 아는 열만 · 목록 순서대로 · 하나 이상 */
export function cleanBoxCols(v: unknown): BoxColKey[] | null {
  if (!Array.isArray(v)) return null
  const set = new Set(v.map(String).filter(k => KEYS.has(k)))
  const out = BOX_COLS.map(c => c.key).filter(k => set.has(k))
  return out.length ? out : null
}
