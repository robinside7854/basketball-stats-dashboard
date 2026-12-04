// 실전 드래프트가 리그 데이터를 건드리지 못하게 막는 공용 검사(2026-12-04 점검)
//   이미 시작한 분기(시작일 ≤ 오늘, KST)는 팀이 정해져 운영 중이다 — 그 분기의 실전 세션을
//   새로 만들거나, 팀장을 바꾸거나, 지우면 지금 쓰는 팀장·소속이 흔들린다. 시험 세션은 막지 않는다.
import type { SupabaseClient } from '@supabase/supabase-js'

export async function draftQuarterStarted(sb: SupabaseClient, quarterId: string): Promise<boolean> {
  const { data: q } = await sb.from('league_quarters').select('start_date').eq('id', quarterId).maybeSingle()
  const start = (q as { start_date: string | null } | null)?.start_date
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
  return !!start && start <= today
}

export const STARTED_QUARTER_MSG = '이미 시작한 분기라 실전 드래프트의 팀장·소속을 바꿀 수 없어요 — 시험 세션으로 연습해 주세요'
