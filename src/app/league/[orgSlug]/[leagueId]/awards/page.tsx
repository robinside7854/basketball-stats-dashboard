// 스탯 → 「어워즈」(2026-12-12 운영진 — 옛 이름 시상식) — 끝난 분기마다 상 (2026-12-11 운영진).
//   · (2026-12-12) 해마다 「YY 시즌」 칩 = ?q=season-YYYY — 시즌 누적 상 + 하루 최다 기록(lib/stats/dayBests.ts, 캐시 1회).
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
import { getCachedSeasonAwards } from '@/lib/stats/dayBests'
import { SEASON_MVPS } from '@/lib/stats/seasonMvp'
import { redirect } from 'next/navigation'
import { featureOnForLeague } from '@/lib/club/settings'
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
  // 동호회 기능 스위치(2026-12-15) — 어워즈를 끈 동호회는 리더보드로
  if (!(await featureOnForLeague(leagueId, 'awards'))) redirect(`${base}/stats`)

  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
  const { quarters } = await getLeagueQuarters(leagueId)
  const ended = (quarters ?? [])
    .filter(q => q.kind !== 'tournament' && q.end_date && q.end_date < today)
    .sort((a, b) => (b.end_date ?? '').localeCompare(a.end_date ?? ''))
  const live = (quarters ?? [])
    .find(q => q.kind !== 'tournament' && q.start_date && q.start_date <= today && (!q.end_date || q.end_date >= today)) ?? null
  const qChips = [...ended, ...(live ? [live] : [])]
    .sort((a, b) => (a.start_date ?? '').localeCompare(b.start_date ?? ''))
  // 칩 = 분기들 + 해마다 맨 끝 「YY 시즌」(그 해 분기가 하나라도 시작됐을 때)
  const years = [...new Set(qChips.map(q => q.year))].sort((a, b) => a - b)
  const curYear = Number(today.slice(0, 4))
  type Chip = { id: string; label: string; live: boolean }
  const chips: Chip[] = years.flatMap(y => [
    ...qChips.filter(q => q.year === y).map(q => ({ id: q.id, label: `${String(q.year).slice(2)}.${q.quarter}Q`, live: q.id === live?.id })),
    { id: `season-${y}`, label: `${String(y).slice(2)} 시즌`, live: y === curYear && !!live },
  ])
  const seasonYear = wanted?.startsWith('season-') && years.includes(Number(wanted.slice(7))) ? Number(wanted.slice(7)) : null
  const sel = seasonYear ? null : (qChips.find(q => q.id === wanted) ?? ended[0] ?? live ?? null)
  const isLive = !!sel && sel.id === live?.id

  let data: AwardsData | null = null
  if (seasonYear) {
    const sb = createClient()
    const [{ stats, bests }, pRows] = await Promise.all([
      getCachedSeasonAwards(leagueId, seasonYear),
      resolveTeamId(leagueId).then(tid => tid
        ? sb.from('league_players').select('id, name, photo_url, team_id').eq('team_id', tid)
          .then(r => (r.data ?? []) as Array<{ id: string; name: string; photo_url: string | null; team_id: string }>)
        : []),
    ])
    const total = stats.total_rounds ?? 0
    const pMap = new Map(pRows.map(p => [p.id, p]))
    const teamId = pRows[0]?.team_id
    const mvpId = teamId ? SEASON_MVPS[teamId]?.find(m => m.year === seasonYear)?.player_id : undefined
    const mvp = mvpId ? pMap.get(mvpId) : undefined
    data = {
      quarterId: `season-${seasonYear}`,
      season: true,
      live: seasonYear === curYear && !!live,
      title: `${seasonYear} 시즌`,
      totalRounds: total,
      champions: [],
      mvp: mvp ? { player_id: mvp.id, name: mvp.name, photo_url: mvp.photo_url } : null,
      dayBests: bests.map(b => ({
        ...b,
        entries: b.entries.map(e => {
          const p = pMap.get(e.player_id)
          return { ...e, name: p?.name ?? '알 수 없음', photo_url: p?.photo_url ?? null }
        }),
      })),
      ...buildQuarterAwards(stats.players ?? [], total, '시즌'),
    }
  } else if (sel) {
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
      season: false,
      mvp: null,
      dayBests: [],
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
      quarters={chips}
      data={data}
    />
  )
}
