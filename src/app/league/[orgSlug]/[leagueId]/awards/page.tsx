// 스탯 → 「어워즈」(2026-12-12 운영진 — 옛 이름 시상식) — 끝난 분기마다 상 (2026-12-11 운영진).
//   · (2026-12-19 운영진) 위 판 맨 왼쪽 「통산」 · 아래 판 맨 왼쪽 「전체」(그 해) · 출석왕 삭제(개근상) · 누적 / 하루 최다 = 탭.
//   · (2026-12-18 운영진) 위 판 = 해(?y=) · 아래 판 = 1Q~4Q(?n=) · 분기 안에 누적 기록 · 하루 최다 · 구역별 최다 득점.
//     시즌 칩(?q=season-YYYY)은 없앴다 — 옛 주소는 그 해로 연다. 다음 해·시작 안 한 분기 = UPCOMING.
//   · (2026-12-12) 해마다 「YY 시즌」 칩 = ?q=season-YYYY — 시즌 누적 상 + 하루 최다 기록(lib/stats/dayBests.ts, 캐시 1회).
//   · 분기는 ?q=<quarter_id>, 없으면 가장 최근에 끝난 분기. 대회 분기는 없다.
//   · (같은 날 3차 운영진) 칩은 오래된 분기부터(1Q 왼쪽) · 진행 중 분기도 칩에 — 우승 팀 미정 · 지금까지 기록.
//   · 숫자 = 정본 loadPeriodStats(그 분기 날짜 범위 — 리더보드와 같은 캐시 항목 · 화면당 캐시 읽기 1회)
//     + 우승 팀 = computeQuarterStandings(분기 마지막 날, 캐시 없음 — /champions 와 같은 함수).
//   · 상 고르기는 lib/stats/awards.ts 한 곳.
import { isLeaguePrivateGated } from '@/lib/auth/guard'
import { getLeagueQuarters } from '@/lib/league/loadQuarters'
import { isQuarterOver, isSeasonOver } from '@/lib/league/currentQuarter'
import { loadPeriodStats, quarterPeriod } from '@/lib/stats/playerTotals'
import { buildQuarterAwards, championMembers } from '@/lib/stats/awards'
import { monthsBetween } from '@/lib/league/monthlyRoster'
import { resolveTeamId } from '@/lib/league/teamScope'
import { computeQuarterStandings } from '@/lib/stats/quarterStandings'
import { loadIdentityResolver } from '@/lib/stats/teamIdentity'
import { createClient } from '@/lib/supabase/admin'
import { getCachedRangeAwards, type DayBest } from '@/lib/stats/dayBests'
import { SEASON_MVPS } from '@/lib/stats/seasonMvp'
import { SEASON_HONORS, type SeasonHonor } from '@/lib/stats/seasonHonors'
import { redirect } from 'next/navigation'
import { featureOnForLeague } from '@/lib/club/settings'
import AwardsClient, { type AwardsData } from './AwardsClient'

export default async function AwardsPage({
  params, searchParams,
}: {
  params: Promise<{ orgSlug: string; leagueId: string }>
  searchParams: Promise<{ q?: string; y?: string; n?: string }>
}) {
  const { orgSlug, leagueId } = await params
  if (await isLeaguePrivateGated(leagueId)) return null
  const { q: wanted, y: wantedY, n: wantedN } = await searchParams
  const base = `/league/${orgSlug}/${leagueId}`
  // 동호회 기능 스위치(2026-12-15) — 어워즈를 끈 동호회는 리더보드로
  if (!(await featureOnForLeague(leagueId, 'awards'))) redirect(`${base}/stats`)

  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
  const curYear = Number(today.slice(0, 4))
  const { quarters } = await getLeagueQuarters(leagueId)
  const leagueQs = (quarters ?? []).filter(q => q.kind !== 'tournament')
  const started = (q: (typeof leagueQs)[number]) => !!q.start_date && q.start_date <= today
  const ended = leagueQs.filter(q => isQuarterOver(q, today))
    .sort((a, b) => (b.end_date ?? '').localeCompare(a.end_date ?? ''))
  const live = leagueQs.find(q => started(q) && !isQuarterOver(q, today)) ?? null

  // (2026-12-18 운영진) 위 판 = 통산 · 해(시즌) · 아래 판 = 그 해 전체 · 1Q~4Q. 다음 해는 미리 「UPCOMING」으로 둔다.
  //   (2026-12-19 운영진) 통산(?y=all) = 첫 시즌부터 지금까지 쌓인 기록 · 그 해 전체(?n=0) = 1월 1일 ~ 12월 31일.
  const startedYears = [...new Set(leagueQs.filter(started).map(q => q.year))]
  //   다음 해 칸은 4분기(10월)부터만 — 1월 1일에 2028 시즌이 벌써 보이지 않게(2026-12-26)
  const years = [...new Set([...startedYears, ...(today.slice(5) >= '10-01' ? [curYear + 1] : [])])].sort((a, b) => a - b)
  const isAll = wantedY === 'all'
  // 옛 주소(?q=분기 id · ?q=season-YYYY)도 받는다
  const byId = wanted ? leagueQs.find(q => q.id === wanted) : undefined
  const wantYear = Number(wantedY ?? (byId ? byId.year : wanted?.startsWith('season-') ? wanted.slice(7) : NaN))
  const defaultQ = ended[0] ?? live
  const year = years.includes(wantYear) ? wantYear : (defaultQ?.year ?? curYear)
  const inYear = (n: number) => leagueQs.find(q => q.year === year && q.quarter === n) ?? null
  const wantN = Number(wantedN ?? (byId ? byId.quarter : wanted?.startsWith('season-') ? 0 : NaN))
  const qn = wantN >= 0 && wantN <= 4 ? wantN
    : defaultQ?.year === year ? defaultQ.quarter
    : (([4, 3, 2, 1].find(n => { const q = inYear(n); return q && started(q) })) ?? 1)
  const sel = qn > 0 ? inYear(qn) : null
  const isLive = !!sel && sel.id === live?.id
  const selUpcoming = !sel || !started(sel)
  const yearStarted = startedYears.includes(year)

  const yearTabs = years.map(y => ({ year: y, upcoming: !startedYears.includes(y), live: !!live && live.year === y }))
  const quarterTabs = [1, 2, 3, 4].map(n => { const q = inYear(n); return { n, live: !!q && q.id === live?.id } })

  // 시즌 MVP(동호회가 뽑은 상 — lib/stats/seasonMvp.ts) · 해 판 아래 머리에
  const sb = createClient()
  const teamId = await resolveTeamId(leagueId)
  // ⚠ 선수는 팀 소유 — league_id 로 찾지 않는다(CLAUDE.md)
  const pRows = teamId
    ? await sb.from('league_players').select('id, name, photo_url, position, is_guest').eq('team_id', teamId)
      .then(r => (r.data ?? []) as Array<{ id: string; name: string; photo_url: string | null; position: string | null; is_guest: boolean | null }>)
    : []
  const pMap = new Map(pRows.map(p => [p.id, p]))
  // (2026-12-26 운영진) MVP · 퍼스트팀 · 특별상 = 그 해 「전체」에만
  const seasonAll = !isAll && qn === 0
  const mvpId = seasonAll && teamId ? SEASON_MVPS[teamId]?.find(m => m.year === year)?.player_id : undefined
  const mvpP = mvpId ? pMap.get(mvpId) : undefined
  const mvp = mvpP ? { player_id: mvpP.id, name: mvpP.name, photo_url: mvpP.photo_url } : null
  const honorsRaw = seasonAll && teamId ? SEASON_HONORS[teamId]?.find(h => h.year === year) : undefined
  const fillHonor = (h: SeasonHonor) => ({
    key: h.key, title: h.title, desc: h.desc,
    players: h.players.map(id => pMap.get(id)).filter((p): p is NonNullable<typeof p> => !!p)
      .map(p => ({ player_id: p.id, name: p.name, photo_url: p.photo_url, position: p.position })),
  })
  const honors = honorsRaw ? { teams: honorsRaw.teams.map(fillHonor), specials: honorsRaw.specials.map(fillHonor) } : null
  const withNames = (bests: DayBest[]) => bests.map(b => ({
    ...b,
    entries: b.entries.map(e => {
      const p = pMap.get(e.player_id)
      return { ...e, name: p?.name ?? '알 수 없음', photo_url: p?.photo_url ?? null }
    }),
  }))

  let data: AwardsData | null = null
  if (isAll || (qn === 0 && yearStarted)) {
    // 통산 · 그 해 전체 — 날짜 범위 한 번(스탯 + 하루 최다 = 캐시 1회) · 우승 팀은 분기에만
    const firstStart = leagueQs.filter(started).map(q => q.start_date as string).sort()[0] ?? `${curYear}-01-01`
    const from = isAll ? firstStart : `${year}-01-01`
    const yEnd = `${year}-12-31`
    const to = isAll ? today : (yEnd < today ? yEnd : today)
    const { stats, bests } = await getCachedRangeAwards(leagueId, from, to)
    const total = stats.total_rounds ?? 0
    const scope = isAll ? '통산' : '시즌'
    data = {
      quarterId: null,
      live: !isAll && !isSeasonOver(year, leagueQs, today),
      title: isAll ? `통산 (${Number(from.slice(2, 4))}시즌~)` : `${year} 시즌 전체`,
      scope,
      totalRounds: total,
      champions: [],
      dayBests: withNames(bests),
      ...buildQuarterAwards(stats.players ?? [], total, scope),
    }
  } else if (sel && !selUpcoming) {
    const months = monthsBetween(sel.start_date, sel.end_date)
    const period = quarterPeriod({ id: sel.id, start_date: sel.start_date ?? null, end_date: sel.end_date ?? null })
    const [{ stats, bests }, standings, qRows, mRows] = await Promise.all([
      // 분기 스탯 + 그 분기 하루 최다 = 캐시 1회(기간이 없는 옛 분기만 스탯만)
      period !== 'all' && 'from' in period
        ? getCachedRangeAwards(leagueId, period.from, period.to)
        : loadPeriodStats(leagueId, period).then(st => ({ stats: st, bests: [] as DayBest[] })),
      isLive ? Promise.resolve(null) : loadIdentityResolver(sb, leagueId)
        .then(r => computeQuarterStandings(sb, leagueId, sel.end_date as string, r))
        .catch(() => null),
      sb.from('league_player_quarters').select('league_player_id, team_id, is_regular').eq('quarter_id', sel.id)
        .then(r => (r.data ?? []) as Array<{ league_player_id: string; team_id: string | null; is_regular: boolean | null }>),
      months.length
        ? sb.from('league_player_months').select('league_player_id, month, team_id, is_regular').eq('league_id', leagueId).in('month', months)
          .then(r => (r.data ?? []) as Array<{ league_player_id: string; month: string; team_id: string | null; is_regular: boolean | null }>)
        : Promise.resolve([]),
    ])
    const total = stats.total_rounds ?? 0
    const members = new Map(pRows.filter(p => !p.is_guest).map(p => [p.id, p]))
    data = {
      quarterId: sel.id,
      live: isLive,
      title: `${sel.year} ${sel.quarter}분기`,
      scope: '분기',
      totalRounds: total,
      champions: (standings?.teams ?? []).filter(t => t.rank === 1).map(t => ({
        name: t.name, W: t.W, L: t.L, D: t.D,
        members: championMembers(t.team_id, months, qRows, mRows)
          .map(id => members.get(id)).filter((p): p is NonNullable<typeof p> => !!p)
          .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
          .map(p => ({ player_id: p.id, name: p.name, photo_url: p.photo_url, position: p.position })),
      })),
      dayBests: withNames(bests),
      ...buildQuarterAwards(stats.players ?? [], total),
    }
  }

  return (
    <AwardsClient
      base={base}
      year={isAll ? 'all' : year}
      quarterN={qn}
      yearTabs={yearTabs}
      quarterTabs={quarterTabs}
      mvp={mvp}
      honors={honors}
      data={data}
    />
  )
}
