// 선수 카드 묶음 캐시 — 정본(2026-12-06 미리 데우기로 라우트 밖으로 옮김).
//   카드 한 번에 필요한 리그 단위 재료(이벤트 색인 · 연속 기록 · 기간 스탯 · 분기 비교 · 슛 존 평균)를 캐시 한 항목에 담는다.
//   선수마다가 아니라 리그·기간마다 한 벌이라, 한 번 계산해 두면 모든 선수 카드가 빠르다.
//   ⚠ 캐시 키에 콜백 소스가 들어가므로 이 함수를 다른 곳에 또 만들지 말 것 — detail 라우트와 데우기 cron 이 같이 쓴다.
import { unstable_cache } from 'next/cache'
import { computeZoneBaseline } from '@/lib/stats/zoneBaseline'
import { loadPeriodStats, loadPeriodStatsMany, quarterPeriod, type StatsPeriod } from '@/lib/stats/playerTotals'
import { getCachedDashboardBase } from '@/lib/stats/dashboardBase'
import { getCachedLeagueEventPacked } from '@/lib/stats/leagueEventIndex'
import { buildNbaBase } from '@/lib/stats/nbaBase'
import { pickCurrentQuarter } from '@/lib/league/currentQuarter'

export type CardQuarter = { id: string; year: number; quarter: number; is_current: boolean | null; start_date: string | null; end_date: string | null; kind: string | null }

export function getPlayerCardBundle(
  leagueId: string,
  qs: CardQuarter[],
  opts: { quarterId?: string; season?: number | null; lite?: boolean },
) {
  const { quarterId, season = null, lite = false } = opts
  // (2026-12-06) 연속 기록(base)은 늘 담는다 — 종전엔 분기를 바꿔 연 카드(withTimeless 없음)가 데우기와 다른 칸이라
  //   데워 둔 묶음을 못 쓰고 빈 캐시를 다시 계산했다(「미리 데우기가 안 느껴진다」).
  let per: StatsPeriod = season ? { from: `${season}-01-01`, to: `${season}-12-31` } : 'all'
  if (quarterId) {
    const qRow = qs.find(q => q.id === quarterId)
    per = qRow ? quarterPeriod(qRow) : { quarterId }
  }
  const lq = qs.filter(q => q.kind !== 'tournament').sort((a, b) => a.year - b.year || a.quarter - b.quarter)
  const target = lite ? null : (quarterId ? lq.find(q => q.id === quarterId) : pickCurrentQuarter(season ? lq.filter(q => q.year === season) : lq)) ?? null
  const ti = target ? lq.findIndex(q => q.id === target.id) : -1
  const prev = ti > 0 ? lq[ti - 1] : null
  // 「닮은 NBA 선수」 = 시즌 누적(2026-12-25 운영진) — 보고 있는 분기·시즌의 해, 없으면 올해. 올해 초반이면 지난해(nbaBase.ts)
  const thisYear = Number(new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 4))
  const nbaYear = lite ? null : (quarterId ? lq.find(q => q.id === quarterId)?.year : season) ?? thisYear
  const yearPeriod = (y: number): StatsPeriod => ({ from: `${y}-01-01`, to: `${y}-12-31` })
  const nbaPrev = nbaYear === thisYear && lq.some(q => q.year === thisYear - 1)
  return unstable_cache(
    async () => {
      const [packed, base, stats, pair, zoneAvg, nba] = await Promise.all([
        getCachedLeagueEventPacked(leagueId),
        getCachedDashboardBase(leagueId),
        loadPeriodStats(leagueId, per),
        target && prev ? loadPeriodStatsMany(leagueId, [quarterPeriod(target), quarterPeriod(prev)]) : Promise.resolve(null),
        computeZoneBaseline(leagueId, per).catch(() => null),
        nbaYear == null ? null : loadPeriodStatsMany(leagueId, nbaPrev ? [yearPeriod(nbaYear), yearPeriod(nbaYear - 1)] : [yearPeriod(nbaYear)])
          .then(([cur, prevYear]) => buildNbaBase(nbaYear, cur, prevYear ?? null)).catch(() => null),
      ])
      return { packed, base, stats, pair, zoneAvg, nba }
    },
    ['player-card-bundle-v6', leagueId, JSON.stringify(per), target?.id ?? '', prev?.id ?? '', String(nbaYear ?? ''), nbaPrev ? 'p' : ''],
    { tags: [`league-${leagueId}`, `league-${leagueId}-games`], revalidate: 3600 },
  )()
}
