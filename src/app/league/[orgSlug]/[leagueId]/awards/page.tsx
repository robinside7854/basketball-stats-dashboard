// 스탯 → 「시상식」 — 끝난 분기마다 상 (2026-12-11 운영진).
//   · 분기는 ?q=<quarter_id>, 없으면 가장 최근에 끝난 분기. 대회 분기는 없다.
//   · (같은 날 3차 운영진) 칩은 오래된 분기부터(1Q 왼쪽) · 진행 중 분기도 칩에 — 우승 팀 미정 · 지금까지 기록.
//   · 숫자 = 정본 loadPeriodStats(그 분기 날짜 범위 — 리더보드와 같은 캐시 항목 · 화면당 캐시 읽기 1회)
//     + 우승 팀 = computeQuarterStandings(분기 마지막 날, 캐시 없음 — /champions 와 같은 함수).
//   · 상 고르기는 lib/stats/awards.ts 한 곳.
import { isLeaguePrivateGated } from '@/lib/auth/guard'
import { getLeagueQuarters } from '@/lib/league/loadQuarters'
import { loadPeriodStats, quarterPeriod } from '@/lib/stats/playerTotals'
import { buildQuarterAwards, championMembers } from '@/lib/stats/awards'
import { monthsBetween } from '@/lib/league/monthlyRoster'
import { resolveTeamId } from '@/lib/league/teamScope'
import { computeQuarterStandings } from '@/lib/stats/quarterStandings'
import { loadIdentityResolver } from '@/lib/stats/teamIdentity'
import { createClient } from '@/lib/supabase/admin'
import AwardsClient, { type AwardsData } from './AwardsClient'

export default async function AwardsPage({
  params, searchParams,
}: {
  params: Promise<{ orgSlug: string; leagueId: string }>
  searchParams: Promise<{ q?: string }>
}) {
  const { orgSlug, leagueId } = await params
  if (await isLeaguePrivateGated(leagueId)) return null
  const { q: wanted } = await searchParams
  const base = `/league/${orgSlug}/${leagueId}`

  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
  const { quarters } = await getLeagueQuarters(leagueId)
  const ended = (quarters ?? [])
    .filter(q => q.kind !== 'tournament' && q.end_date && q.end_date < today)
    .sort((a, b) => (b.end_date ?? '').localeCompare(a.end_date ?? ''))
  const live = (quarters ?? [])
    .find(q => q.kind !== 'tournament' && q.start_date && q.start_date <= today && (!q.end_date || q.end_date >= today)) ?? null
  const chips = [...ended, ...(live ? [live] : [])]
    .sort((a, b) => (a.start_date ?? '').localeCompare(b.start_date ?? ''))
  const sel = chips.find(q => q.id === wanted) ?? ended[0] ?? live ?? null
  const isLive = !!sel && sel.id === live?.id

  let data: AwardsData | null = null
  if (sel) {
    const sb = createClient()
    const months = monthsBetween(sel.start_date, sel.end_date)
    const [stats, standings, qRows, mRows, pRows] = await Promise.all([
      loadPeriodStats(leagueId, quarterPeriod({ id: sel.id, start_date: sel.start_date ?? null, end_date: sel.end_date ?? null })),
      isLive ? Promise.resolve(null) : loadIdentityResolver(sb, leagueId)
        .then(r => computeQuarterStandings(sb, leagueId, sel.end_date as string, r))
        .catch(() => null),
      sb.from('league_player_quarters').select('league_player_id, team_id, is_regular').eq('quarter_id', sel.id)
        .then(r => (r.data ?? []) as Array<{ league_player_id: string; team_id: string | null; is_regular: boolean | null }>),
      months.length
        ? sb.from('league_player_months').select('league_player_id, month, team_id, is_regular').eq('league_id', leagueId).in('month', months)
          .then(r => (r.data ?? []) as Array<{ league_player_id: string; month: string; team_id: string | null; is_regular: boolean | null }>)
        : Promise.resolve([]),
      // ⚠ 선수는 팀 소유 — league_id 로 찾지 않는다(CLAUDE.md)
      resolveTeamId(leagueId).then(tid => tid
        ? sb.from('league_players').select('id, name, photo_url, position, is_guest').eq('team_id', tid)
          .then(r => (r.data ?? []) as Array<{ id: string; name: string; photo_url: string | null; position: string | null; is_guest: boolean | null }>)
        : []),
    ])
    const total = stats.total_rounds ?? 0
    const built = buildQuarterAwards(stats.players ?? [], total)
    const pMap = new Map(pRows.filter(p => !p.is_guest).map(p => [p.id, p]))
    data = {
      quarterId: sel.id,
      live: isLive,
      title: `${sel.year} ${sel.quarter}분기`,
      totalRounds: total,
      champions: (standings?.teams ?? []).filter(t => t.rank === 1).map(t => ({
        name: t.name, W: t.W, L: t.L, D: t.D,
        members: championMembers(t.team_id, months, qRows, mRows)
          .map(id => pMap.get(id)).filter((p): p is NonNullable<typeof p> => !!p)
          .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
          .map(p => ({ player_id: p.id, name: p.name, photo_url: p.photo_url, position: p.position })),
      })),
      ...built,
    }
  }

  return (
    <AwardsClient
      base={base}
      quarters={chips.map(q => ({ id: q.id, label: `${String(q.year).slice(2)}.${q.quarter}Q`, live: q.id === live?.id }))}
      data={data}
    />
  )
}
