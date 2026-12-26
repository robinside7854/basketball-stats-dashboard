// 선수 카드 「수상」 재료 (2026-12-11 운영진) — 시즌 MVP + 끝난 분기 시상식.
//   기록상(득점·리바·어시·스틸·블록·출석)은 1위만 · 구역별 득점왕(레이업·골밑·미드·3점)은 3위까지(플레이스타일 탭에 그린다).
//   상 고르기는 시상식 화면과 같은 정본(buildQuarterAwards) — 다시 고르지 않는다.
//   분기 스탯은 loadPeriodStatsMany 한 번(캐시 읽기 1회).
import { getLeagueQuarters } from '@/lib/league/loadQuarters'
import { isQuarterOver, isSeasonOver } from '@/lib/league/currentQuarter'
import { loadPeriodStatsMany, quarterPeriod } from '@/lib/stats/playerTotals'
import { buildQuarterAwards } from '@/lib/stats/awards'
import { resolveTeamId } from '@/lib/league/teamScope'
import { SEASON_MVPS } from '@/lib/stats/seasonMvp'
import { SEASON_HONORS } from '@/lib/stats/seasonHonors'

export type PlayerAward = {
  /** 'mvp' = 시즌 MVP · 그 밖 = 분기 상 key(pts·reb·…·attendance) */
  kind: string
  /** 「2025」 · 「26.3Q」 */
  label: string
  /** 「시즌 MVP」 · 「득점왕」 */
  title: string
  quarter_id: string | null
  /** 'mvp' · 'season'(끝난 시즌 누적 1위 — 시즌 뱃지, 2026-12-13) · 'record'(분기 기록상) · 'shot'(플레이스타일 구역별 득점왕)
   *  'honor'(퍼스트팀·MIP 등 시즌 시상) · 'perfect'(분기 개근상) = 2026-12-26 운영진 「수상」 탭 */
  group: 'mvp' | 'honor' | 'season' | 'record' | 'shot' | 'perfect'
  rank: number
}

export async function loadPlayerAwards(leagueId: string, playerId: string): Promise<PlayerAward[]> {
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
  const [{ quarters }, teamId] = await Promise.all([getLeagueQuarters(leagueId), resolveTeamId(leagueId)])
  const ended = (quarters ?? [])
    .filter(q => q.kind !== 'tournament' && isQuarterOver(q, today))
    .sort((a, b) => (b.end_date ?? '').localeCompare(a.end_date ?? ''))
  const out: PlayerAward[] = []
  for (const m of (teamId ? SEASON_MVPS[teamId] ?? [] : []).filter(m => m.player_id === playerId).sort((a, b) => b.year - a.year)) {
    out.push({ kind: 'mvp', label: String(m.year), title: '시즌 MVP', quarter_id: null, group: 'mvp', rank: 1 })
  }
  for (const h of [...(teamId ? SEASON_HONORS[teamId] ?? [] : [])].sort((a, b) => b.year - a.year)) {
    for (const a of [...h.teams, ...h.specials]) {
      if (a.players.includes(playerId)) out.push({ kind: a.key, label: String(h.year), title: a.title, quarter_id: null, group: 'honor', rank: 1 })
    }
  }
  // 끝난 시즌 = 12월 31일이 지났거나 4분기가 마감된 해(2026-12-26) — 시즌 누적 기록상 1위가 시즌 뱃지(2026-12-13 운영진)
  const seasons = [...new Set((quarters ?? []).filter(q => q.kind !== 'tournament').map(q => q.year))]
    .filter(y => isSeasonOver(y, quarters ?? [], today)).sort((a, b) => b - a)
  if (ended.length === 0 && seasons.length === 0) return out
  // 분기 + 시즌 기간을 한 번에(캐시 읽기 1회)
  const stats = await loadPeriodStatsMany(leagueId, [
    ...ended.map(q => quarterPeriod({ id: q.id, start_date: q.start_date ?? null, end_date: q.end_date ?? null })),
    ...seasons.map(y => ({ from: `${y}-01-01`, to: `${y}-12-31` })),
  ])
  seasons.forEach((y, j) => {
    const st = stats[ended.length + j]
    const built = buildQuarterAwards(st?.players ?? [], st?.total_rounds ?? 0, '시즌')
    for (const g of built.groups) {
      if (g.key === 'shot') continue
      for (const a of g.awards) {
        const e = a.entries.find(e => e.player_id === playerId && e.rank === 1)
        if (e) out.push({ kind: a.key, label: `${y} 시즌`, title: a.title, quarter_id: null, group: 'season', rank: 1 })
      }
    }
  })
  ended.forEach((q, i) => {
    const built = buildQuarterAwards(stats[i]?.players ?? [], stats[i]?.total_rounds ?? 0)
    for (const g of built.groups) for (const a of g.awards) {
      const shot = g.key === 'shot'
      const e = a.entries.find(e => e.player_id === playerId && (shot ? e.rank <= 3 : e.rank === 1))
      if (e) out.push({ kind: a.key, label: `${String(q.year).slice(2)}.${q.quarter}Q`, title: a.title, quarter_id: q.id, group: shot ? 'shot' : 'record', rank: e.rank })
    }
    if (built.perfect.some(e => e.player_id === playerId)) {
      out.push({ kind: 'perfect', label: `${String(q.year).slice(2)}.${q.quarter}Q`, title: '개근상', quarter_id: q.id, group: 'perfect', rank: 1 })
    }
  })
  return out
}
