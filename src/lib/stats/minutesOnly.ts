/**
 * 출전 시간 줄만 있고 기록이 없는 선수가 정말 이 경기에 나왔는가 (2026-12-26).
 * 기록 화면에서 쉬는 팀 선수가 선발로 잘못 저장된 경기가 있어 「나온 경기 수」가 부풀었다(하루 6경기가 8경기로).
 * 이 경기 한정 배정이 있으면 인정 · 그날 다른 경기 기록에 남은 팀이 모두 이 경기의 두 팀이 아니면 안 나온 것 ·
 * 그날 기록이 하나도 없으면 알 수 없으니 그대로 둔다.
 */
export function minutesOnlyPlayed(
  assignedTeamId: string | null | undefined,
  dayTeamIds: ReadonlySet<string> | undefined,
  homeTeamId: string | null | undefined,
  awayTeamId: string | null | undefined,
): boolean {
  if (assignedTeamId || !dayTeamIds || dayTeamIds.size === 0) return true
  return (!!homeTeamId && dayTeamIds.has(homeTeamId)) || (!!awayTeamId && dayTeamIds.has(awayTeamId))
}
