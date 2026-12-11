// 스탯 → 「시상식」 — 끝난 분기마다 상 (2026-12-11 운영진).
//   · 분기는 ?q=<quarter_id>, 없으면 가장 최근에 끝난 분기. 진행 중·대회 분기는 없다.
//   · 숫자 = 정본 loadPeriodStats(그 분기 날짜 범위 — 리더보드와 같은 캐시 항목 · 화면당 캐시 읽기 1회)
//     + 우승 팀 = computeQuarterStandings(분기 마지막 날, 캐시 없음 — /champions 와 같은 함수).
//   · 상 고르기는 lib/stats/awards.ts 한 곳.
import { isLeaguePrivateGated } from '@/lib/auth/guard'
import { getLeagueQuarters } from '@/lib/league/loadQuarters'
import { loadPeriodStats, quarterPeriod } from '@/lib/stats/playerTotals'
import { buildQuarterAwards } from '@/lib/stats/awards'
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
  const sel = ended.find(q => q.id === wanted) ?? ended[0] ?? null

  let data: AwardsData | null = null
  if (sel) {
    const sb = createClient()
    const [stats, standings] = await Promise.all([
      loadPeriodStats(leagueId, quarterPeriod({ id: sel.id, start_date: sel.start_date ?? null, end_date: sel.end_date ?? null })),
      loadIdentityResolver(sb, leagueId)
        .then(r => computeQuarterStandings(sb, leagueId, sel.end_date as string, r))
        .catch(() => null),
    ])
    const total = stats.total_rounds ?? 0
    const built = buildQuarterAwards(stats.players ?? [], total)
    data = {
      quarterId: sel.id,
      title: `${sel.year} ${sel.quarter}분기`,
      totalRounds: total,
      champions: (standings?.teams ?? []).filter(t => t.rank === 1)
        .map(t => ({ name: t.name, W: t.W, L: t.L, D: t.D })),
      ...built,
    }
  }

  return (
    <AwardsClient
      base={base}
      quarters={ended.map(q => ({ id: q.id, label: `${String(q.year).slice(2)}.${q.quarter}Q` }))}
      data={data}
    />
  )
}
