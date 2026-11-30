// 하이라이트 첫 화면 「지난 경기 하이라이트 · 바로 재생」에 넣을 장면 고르기 (2026-11-10 운영진 · 2026-11-30 옮김)
//   그날 클립 중 볼 만한 것 REEL_MAX 개 — 클러치 · 앤드원 · 3점 · 어시스트 순으로 점수, 순서는 경기 흐름 그대로.
//   자유투·스틸은 뺀다. 서버(하이라이트 화면 묶음 캐시)가 골라 WeekReel 에 넘긴다 — 종전엔 카드가 그날 클립 전체를
//   따로 받아(캐시 읽기 1회 더) 브라우저에서 골랐다.
import type { HighlightClip } from './types'

export const REEL_MAX = 12

function score(c: HighlightClip): number {
  return (c.is_clutch ? 4 : 0) + (c.has_and_one ? 2 : 0) + (c.shot_type === 'shot_3p' ? 2 : 0) + (c.assist_player_id ? 1 : 0)
}

export function pickReel(clips: HighlightClip[], max = REEL_MAX): HighlightClip[] {
  const playable = clips
    .filter(c => !!c.video_id && !c.shot_type.startsWith('ft_') && c.shot_type !== 'free_throw' && c.shot_type !== 'steal')
    .map((c, i) => ({ c, i }))
  const picked = [...playable].sort((a, b) => score(b.c) - score(a.c) || a.i - b.i).slice(0, max)
  return picked.sort((a, b) => a.i - b.i).map(x => x.c)
}
