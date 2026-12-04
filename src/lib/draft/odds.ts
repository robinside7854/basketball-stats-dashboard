/** 추첨 가중 확률 정리 — 0 보다 큰 값만, 합이 1 이 되게. 두 팀 미만이면 null(= 균등). */
export function cleanOdds(o: unknown): Record<string, number> | null {
  if (!o || typeof o !== 'object') return null
  const e = Object.entries(o as Record<string, unknown>).filter(([k, v]) => typeof k === 'string' && typeof v === 'number' && Number.isFinite(v) && v > 0) as [string, number][]
  const sum = e.reduce((a, [, v]) => a + v, 0)
  if (e.length < 2 || sum <= 0) return null
  return Object.fromEntries(e.map(([k, v]) => [k, v / sum]))
}
