// 하이라이트 클립 순서 — 한 날짜 안에서는 「그날 첫 장면 → 마지막 장면」(2026-12-11 운영진).
// 경기 번호(slot_num) → 쿼터 → 영상 시각. ⚠ 경기 id(무작위 문자열)로 줄 세우지 말 것 —
// 그러면 6경기·3경기·7경기…처럼 섞였다(종전 버그). 날짜 사이 순서는 화면마다 다르므로 부르는 쪽이 정한다.
import type { HighlightClip } from './types'

type Orderable = Pick<HighlightClip, 'game_id' | 'video_timestamp'> & {
  game_slot?: number | null
  game_quarter?: number | null
  event_id?: string | number | null
}

export function compareClipsInDay(a: Orderable, b: Orderable): number {
  const sa = a.game_slot ?? Number.MAX_SAFE_INTEGER
  const sb = b.game_slot ?? Number.MAX_SAFE_INTEGER
  if (sa !== sb) return sa - sb
  if (a.game_id !== b.game_id) return a.game_id.localeCompare(b.game_id)
  const qa = a.game_quarter ?? 0
  const qb = b.game_quarter ?? 0
  if (qa !== qb) return qa - qb
  if (a.video_timestamp !== b.video_timestamp) return a.video_timestamp - b.video_timestamp
  return String(a.event_id ?? '').localeCompare(String(b.event_id ?? ''))
}
