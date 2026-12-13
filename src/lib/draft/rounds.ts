/**
 * 화면에 보이는 라운드 수 = 풀 인원 ÷ 팀 수 내림(2026-12-13 운영진).
 * 마지막 라운드가 팀 수보다 적게 남으면 서버가 그 선수를 직전 픽과 함께 바로 붙이므로(attachLeftovers)
 * 그 라운드는 따로 보이지 않는다 — 팀마다 자리 수는 max(이 값, 실제로 뽑은 수).
 */
export function draftRounds(pool: number, teams: number): number {
  const n = Math.max(1, teams)
  return pool >= n ? Math.floor(pool / n) : 1
}
