// 선수 카드 묶음 캐시 — 정본(2026-12-06 미리 데우기로 라우트 밖으로 옮김).
//   카드 한 번에 필요한 리그 단위 재료(이벤트 색인 · 연속 기록 · 기간 스탯 · 분기 비교 · 슛 존 평균)를 캐시 한 항목에 담는다.
//   선수마다가 아니라 리그·기간마다 한 벌이라, 한 번 계산해 두면 모든 선수 카드가 빠르다.
//   ⚠ 캐시 키에 콜백 소스가 들어가므로 이 함수를 다른 곳에 또 만들지 말 것 — detail 라우트와 데우기 cron 이 같이 쓴다.
import { unstable_cache } from 'next/cache'
import { computeZoneBaseline } from '@/lib/stats/zoneBaseline'
import { loadPeriodStats, loadPeriodStatsMany, quarterPeriod, type StatsPeriod } from '@/lib/stats/playerTotals'
import { getCachedDashboardBase } from '@/lib/stats/dashboardBase'
import { getCachedLeagueEventPacked } from '@/lib/stats/leagueEventIndex'
import { pickCurrentQuarter } from '@/lib/league/currentQuarter'

export type CardQuarter = { id: string; year: number; quarter: number; is_current: boolean | null; start_date: string | null; end_date: string | null; kind: string | null }

export function getPlayerCardBundle(
  leagueId: string,
  qs: CardQuarter[],
  opts: { quarterId?: string; season?: number | null; lite?: boolean; withTimeless: boolean },
) {
  const { quarterId, season = null, lite = false, withTimeless } = opts
  let per: StatsPeriod = season ? { from: `${season}-01-01`, to: `${season}-12-31` } : 'all'
  if (quarterId) {
    const qRow = qs.find(q => q.id === quarterId)
    per = qRow ? quarterPeriod(qRow) : { quarterId }
  }
  const lq = qs.filter(q => q.kind !== 'tournament').sort((a, b) => a.year - b.year || a.quarter - b.quarter)
  const target = lite ? null : (quarterId ? lq.find(q => q.id === quarterId) : pickCurrentQuarter(season ? lq.filter(q => q.year === season) : lq)) ?? null
  const ti = target ? lq.findIndex(q => q.id === target.id) : -1
  const prev = ti > 0 ? lq[ti - 1] : null
  return unstable_cache(
    async () => {
      const [packed, base, stats, pair, zoneAvg] = await Promise.all([
        getCachedLeagueEventPacked(leagueId),
        withTimeless ? getCachedDashboardBase(leagueId) : Promise.resolve(null),
        loadPeriodStats(leagueId, per),
        target && prev ? loadPeriodStatsMany(leagueId, [quarterPeriod(target), quarterPeriod(prev)]) : Promise.resolve(null),
        computeZoneBaseline(leagueId, per).catch(() => null),
      ])
      return { packed, base, stats, pair, zoneAvg }
    },
    ['player-card-bundle-v2', leagueId, JSON.stringify(per), target?.id ?? '', prev?.id ?? '', withTimeless ? 't' : ''],
    { tags: [`league-${leagueId}`, `league-${leagueId}-games`], revalidate: 3600 },
  )()
}
