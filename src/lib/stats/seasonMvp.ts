// 시즌 MVP (2026-12-11 운영진) — 동호회가 시즌마다 직접 뽑는 상이라 기록에서 계산하지 않는다.
//   동호회(teams.id)마다 { 연도, 선수 id }. 새 해 MVP 가 정해지면 여기 한 줄 더한다.
export type SeasonMvp = { year: number; player_id: string }

export const SEASON_MVPS: Record<string, SeasonMvp[]> = {
  // 미라클
  'ec4b250b-e3ab-4f7e-a83d-9d9cb6816981': [
    { year: 2025, player_id: '23c180f8-4e03-4e40-9f5b-098b8b38e16f' }, // 천세원
    { year: 2026, player_id: 'de588497-78ed-472c-b3b0-f2b43c63e506' }, // 김로빈
  ],
}
