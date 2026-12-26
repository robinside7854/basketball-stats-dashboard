// 리캡을 회원에게 열어도 되는가 (2026-12-22 운영진 「12월 26일 기록이 완료되는 대로 자동으로」)
//   하루 기록은 「한 경기 마감 → 다음 경기 시작」으로 이어져, 1경기만 마감한 순간에도 「시작한 경기는 모두 마감」이 된다.
//   그래서 ① 시작했거나 영상이 붙은 경기가 모두 마감 + ② 8경기 마감(그날 실제 경기 수) — 8보다 적은 날은 마지막 기록 뒤 3시간 조용할 때.
import { cache } from 'react'
import { createClient } from '@/lib/supabase/admin'
import { RECAP_LAST_DAY } from './config'
import { recapGateOf, type GateGame, type RecapGate } from './gateRule'

export type { RecapGate } from './gateRule'

/** 그날 전에는 DB 를 읽지 않는다. 읽기가 실패하면 닫힌 채로 둔다(먼저 열리는 것보다 낫다) */
export const loadRecapGate = cache(async (leagueId: string): Promise<RecapGate> => {
  const closed: RecapGate = { open: false, done: 0, total: 0 }
  const now = Date.now()
  if (new Date(now + 9 * 3600_000).toISOString().slice(0, 10) < RECAP_LAST_DAY) return closed
  const sb = createClient()
  const { data, error } = await sb.from('league_games').select('id, is_started, is_complete, youtube_url')
    .eq('league_id', leagueId).eq('date', RECAP_LAST_DAY).limit(100)
  if (error || !data?.length) return closed
  const games = data as GateGame[]
  const quick = recapGateOf(games, null, now)
  if (quick.open || quick.done === 0 || quick.done < quick.total) return quick
  const { data: ev } = await sb.from('league_game_events').select('created_at')
    .in('league_game_id', games.map(g => g.id)).order('created_at', { ascending: false }).limit(1)
  const last = (ev?.[0] as { created_at: string } | undefined)?.created_at
  return recapGateOf(games, last ? Date.parse(last) : null, now)
})
