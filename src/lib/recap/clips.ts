// 「올해의 장면」 고르기 (2026-12-21 운영진) — 베스트샷 · 숏폼에 담긴 장면 · 클러치를 먼저, 모자라면 볼 만한 장면으로 채운다.
import type { HighlightClip } from '@/lib/highlights/types'
import type { RecapClip } from './types'

export const RECAP_CLIP_MAX = 15
/** 클러치는 꼭 들어간다 — 베스트샷·숏폼이 많아도 이만큼은 자리를 남긴다 */
const CLUTCH_MIN = 5

const KIND: Record<string, number> = { shot_3p: 2, block: 2, steal: -1, free_throw: -9, ft_2pt: -9, ft_3pt_1: -9, ft_3pt_2: -9 }
const fun = (c: HighlightClip) => (KIND[c.shot_type] ?? 0) + (c.has_and_one ? 3 : 0) + (c.assist_player_id ? 1 : 0)

export function pickRecapClips(clips: HighlightClip[], pins: ReadonlySet<string>, marks: ReadonlySet<string>, max = RECAP_CLIP_MAX): RecapClip[] {
  const playable = clips.filter(c => !!c.video_id)
  // 최근 장면이 먼저 뽑히게 — 같은 점수면 뒤 날짜
  const by = (a: HighlightClip, b: HighlightClip) => fun(b) - fun(a) || (b.game_day ?? '').localeCompare(a.game_day ?? '')
  const picked = new Map<string, HighlightClip>()
  const take = (list: HighlightClip[], upTo: number) => { for (const c of list) { if (picked.size >= upTo) return; picked.set(c.event_id, c) } }
  const clutch = playable.filter(c => c.is_clutch && fun(c) > -5).sort(by)
  const room = max - Math.min(CLUTCH_MIN, clutch.length)
  take(playable.filter(c => pins.has(c.event_id)).sort(by), room)
  take(playable.filter(c => marks.has(c.event_id)).sort(by), room)
  take(clutch, max)
  take(playable.filter(c => fun(c) > 0).sort(by), max)
  return [...picked.values()]
    .sort((a, b) => (a.game_day ?? '').localeCompare(b.game_day ?? '') || (a.game_slot ?? 0) - (b.game_slot ?? 0) || a.video_timestamp - b.video_timestamp)
    .map(c => ({
      ...c,
      recap_tags: [c.is_clutch ? '클러치' : null, pins.has(c.event_id) ? '베스트샷' : null, marks.has(c.event_id) ? '숏폼' : null].filter((x): x is string => !!x),
    }))
}
