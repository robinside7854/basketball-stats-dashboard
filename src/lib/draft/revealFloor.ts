// 지명 카드 공개가 끝나는 시각(서버 기준, 2026-12-17) — start-clock(시계 시작)과 pick(지명 받기)이 같이 쓴다.
//   누가 카드를 「탭하여 닫기」로 일찍 닫아도 다른 기기는 공개 연출을 끝까지 본다.
//   그 사이 지명이 들어오면 다른 화면에서 카드·목소리가 겹치므로 이 시각 전에는 지명을 받지 않는다.
// ⚠ 길이를 바꾸면 DraftPickReveal(FIRST_PICK_INTRO_MS 등)·DraftRoundSlate 도 같이.
export const REVEAL_MS_ROUND1 = 6_000 + 3_600 // 팀 첫 픽 = 암전 스포트라이트 3.6초 + 카드
export const REVEAL_MS = 6_000
export const ROUND_SLATE_MS = 5_500
/** 드래프트 시작 안내(「드래프트를 시작합니다」+「1라운드」) */
export const INTRO_MS = 9_000

/** 직전 픽 공개(+ 라운드가 바뀌면 라운드 장면)가 끝나는 시각(ms). 직전 픽이 없으면 시작 안내 끝. */
export function revealFloorMs(last: { picked_at: string; round_number: number } | null, currentRound: number, startedAt: string | null): number {
  if (!last) {
    const t0 = startedAt ? new Date(startedAt).getTime() : NaN
    return Number.isFinite(t0) ? t0 + INTRO_MS : 0
  }
  const revealMs = last.round_number === 1 ? REVEAL_MS_ROUND1 : REVEAL_MS
  const slateMs = (currentRound ?? last.round_number) > last.round_number ? ROUND_SLATE_MS : 0
  const t = new Date(last.picked_at).getTime()
  return Number.isFinite(t) ? t + revealMs + slateMs : 0
}
