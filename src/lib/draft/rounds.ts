/**
 * 화면에 보이는 라운드 수 = 풀 인원 ÷ 팀 수 내림(2026-12-13 운영진).
 * 마지막 라운드가 팀 수보다 적게 남으면 그 라운드는 일부 팀만 뽑는다(그 줄은 지명 중·뽑힌 칸만 그린다) — 팀마다 자리 수는 max(이 값, 실제로 뽑은 수).
 */
export function draftRounds(pool: number, teams: number): number {
  const n = Math.max(1, teams)
  return pool >= n ? Math.floor(pool / n) : 1
}

/** 실제로 열리는 라운드 수 = 올림 — 팀 수보다 적게 남은 마지막 라운드도 팀장이 직접 뽑는다(2026-12-17, 자동 붙임 폐지) */
export function draftRoundsCeil(pool: number, teams: number): number {
  const n = Math.max(1, teams)
  return Math.max(1, Math.ceil(pool / n))
}

/** 팀마다 뽑게 될 인원(지명 순서·스네이크 그대로 시뮬레이션) — 16명 · 3팀 스네이크면 마지막 6R 을 뽑는 팀만 6 */
export function teamSlotCounts(pool: number, order: string[], method: 'snake' | 'linear' = 'snake'): Record<string, number> {
  const out: Record<string, number> = {}
  const n = order.length
  if (!n) return out
  for (let k = 0; k < pool; k++) {
    const round = Math.floor(k / n) + 1, i = k % n
    const t = method === 'snake' && round % 2 === 0 ? order[n - 1 - i] : order[i]
    out[t] = (out[t] ?? 0) + 1
  }
  return out
}
