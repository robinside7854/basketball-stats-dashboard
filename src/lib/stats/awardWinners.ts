// 선수 카드 「수상」 줄 재료 (2026-12-11 운영진) — 끝난 분기 시상식의 1위 + 시즌 MVP.
//   상 고르기는 시상식 화면과 같은 정본(buildQuarterAwards) — 다시 고르지 않는다.
//   분기 스탯은 loadPeriodStatsMany 한 번(캐시 읽기 1회).
import { getLeagueQuarters } from '@/lib/league/loadQuarters'
import { loadPeriodStatsMany, quarterPeriod } from '@/lib/stats/playerTotals'
import { buildQuarterAwards } from '@/lib/stats/awards'
import { resolveTeamId } from '@/lib/league/teamScope'
import { SEASON_MVPS } from '@/lib/stats/seasonMvp'

export type PlayerAward = {
  /** 'mvp' = 시즌 MVP · 그 밖 = 분기 상 key(pts·reb·…·attendance) */
  kind: string
  /** 「2025」 · 「26.3Q」 */
  label: string
  /** 「시즌 MVP」 · 「득점왕」 */
  title: string
  quarter_id: string | null
}

export async function loadPlayerAwards(leagueId: string, playerId: string): Promise<PlayerAward[]> {
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
  const [{ quarters }, teamId] = await Promise.all([getLeagueQuarters(leagueId), resolveTeamId(leagueId)])
  const ended = (quarters ?? [])
    .filter(q => q.kind !== 'tournament' && q.end_date && q.end_date < today)
    .sort((a, b) => (b.end_date ?? '').localeCompare(a.end_date ?? ''))
  const out: PlayerAward[] = []
  for (const m of (teamId ? SEASON_MVPS[teamId] ?? [] : []).filter(m => m.player_id === playerId).sort((a, b) => b.year - a.year)) {
    out.push({ kind: 'mvp', label: String(m.year), title: '시즌 MVP', quarter_id: null })
  }
  if (ended.length === 0) return out
  const stats = await loadPeriodStatsMany(leagueId, ended.map(q => quarterPeriod({ id: q.id, start_date: q.start_date ?? null, end_date: q.end_date ?? null })))
  ended.forEach((q, i) => {
    const built = buildQuarterAwards(stats[i]?.players ?? [], stats[i]?.total_rounds ?? 0)
    for (const g of built.groups) for (const a of g.awards) {
      if (a.entries.some(e => e.rank === 1 && e.player_id === playerId)) {
        out.push({ kind: a.key, label: `${String(q.year).slice(2)}.${q.quarter}Q`, title: a.title, quarter_id: q.id })
      }
    }
  })
  return out
}
