/**
 * 기간별 존 평균 성공률(2026-12-03 운영진) — 선수 카드 코트 그림의 「존별 평균 기준」이
 * 분기를 바꿔도 고정값(LEAGUE_BASELINE)이던 것을 그 기간 리그 전체 실측으로.
 * 친선 제외 · 이 리그 경기만. 선수 카드 묶음 캐시 안에서만 부른다(캐시 읽기 추가 없음).
 */
import { createClient } from '@/lib/supabase/admin'
import { fetchAllPaged } from '@/lib/supabase/paged'
import { gameInPeriod, type StatsPeriod } from '@/lib/stats/playerPeriod'
import { LEAGUE_BASELINE } from '@/lib/stats/shootingBaseline'

export type ZoneAvg = { post: number; layup: number; mid: number; three: number }
const TYPE_ZONE: Record<string, keyof ZoneAvg> = { shot_post: 'post', shot_layup: 'layup', shot_2p_mid: 'mid', shot_3p: 'three' }

export async function computeZoneBaseline(leagueId: string, per: StatsPeriod): Promise<ZoneAvg> {
  const sb = createClient()
  const { data: games } = await sb.from('league_games')
    .select('id, date, quarter_id, is_exhibition').eq('league_id', leagueId)
  const ids = new Set((games ?? []).filter(g => !g.is_exhibition && gameInPeriod(g, per)).map(g => g.id as string))
  if (ids.size === 0) return LEAGUE_BASELINE.zone
  type Row = { league_game_id: string; type: string; result: string | null }
  const rows = await fetchAllPaged<Row>((from, to) => sb.from('league_game_events')
    .select('league_game_id, type, result, league_games!inner(league_id)')
    .eq('league_games.league_id', leagueId)
    .in('type', Object.keys(TYPE_ZONE))
    .order('id').range(from, to))
  const m: ZoneAvg = { post: 0, layup: 0, mid: 0, three: 0 }
  const a: ZoneAvg = { post: 0, layup: 0, mid: 0, three: 0 }
  for (const r of rows) {
    if (!ids.has(r.league_game_id)) continue
    const z = TYPE_ZONE[r.type]; if (!z) continue
    a[z]++; if (r.result === 'made') m[z]++
  }
  const pct = (z: keyof ZoneAvg) => a[z] >= 20 ? Math.round(m[z] / a[z] * 100) : LEAGUE_BASELINE.zone[z]
  return { post: pct('post'), layup: pct('layup'), mid: pct('mid'), three: pct('three') }
}
