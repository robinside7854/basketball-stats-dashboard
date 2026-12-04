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

/** 이 분기 단장 코드를 모두 끈다(2026-12-04 점검) — 시험 세션 팀장이 받은 코드가 실전 세션까지 살아 있어,
 *  실전 팀장이 들어오기 전엔 시험 팀장이 그 팀 지명을 할 수 있었다. 새 세션·세션 삭제·팀장 변경 때 부른다.
 *  진짜 팀장은 로그인하면 /me 가 자기 코드를 다시 켜 준다(픽 기록이 코드 id 를 가리켜 지우지는 않는다). */
export async function deactivateManagerCodes(sb: SupabaseClient, leagueId: string, quarterId: string): Promise<void> {
  await sb.from('league_draft_codes').update({ is_active: false })
    .eq('league_id', leagueId).eq('quarter_id', quarterId).eq('role', 'manager')
}
