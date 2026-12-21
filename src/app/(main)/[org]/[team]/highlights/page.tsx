// 팀 하이라이트 첫 화면 (Server Component + unstable_cache)
// 2026-12-20 리뉴얼 — 판 [최근 대회 | 선수 | 대회 목록] · 최근 대회 큰 카드 (`TeamHighlightsLanding`)
import { unstable_cache } from 'next/cache'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/admin'
import TeamHighlightsLanding from '@/components/highlights/TeamHighlightsLanding'
import TeamShortformLink from '@/components/highlights/TeamShortformLink'
import { loadTeamTournamentHighlights } from '@/lib/highlights/teamLoader'
import { TEAM_HIGHLIGHT_META } from '@/lib/highlights/teamMeta'

const getCached = (org: string, team: string) =>
  unstable_cache(
    async () => {
      const sb = createClient()
      const { data: teamRow, error: teamErr } = await sb
        .from('teams')
        .select('id')
        .eq('org_slug', org)
        .eq('sub_slug', team)
        .maybeSingle()
      // DB 가 잠깐 실패하면 「팀 없음」으로 캐시돼 60초 동안 404 가 굳었다 — 던져서 캐시에 안 남긴다(2026-12-22)
      if (teamErr) throw new Error(`teams: ${teamErr.message}`)
      if (!teamRow) return null
      return loadTeamTournamentHighlights(sb, teamRow.id as string)
    },
    ['team-highlights-landing-v2', org, team],
    { tags: [`team-${org}-${team}-highlights`], revalidate: 60 },
  )

export default async function TeamHighlightsLandingPage({
  params,
}: {
  params: Promise<{ org: string; team: string }>
}) {
  const { org, team } = await params
  const meta = TEAM_HIGHLIGHT_META[team]
  if (!meta) notFound()

  const tournaments = await getCached(org, team)()
  if (tournaments === null) notFound()

  const base = `/${org}/${team}`
  const clips = tournaments.reduce((a, t) => a + t.clips_count, 0)

  return (
    <div className="space-y-3 lg:space-y-4 mm-brand">
      <div>
        <h1 className="mm-page-title" style={{ color: 'var(--mm-ink)' }}>하이라이트</h1>
        <p className="mt-1 text-sm font-bold break-keep" style={{ color: 'var(--mm-muted)' }}>
          <span className="whitespace-nowrap">{meta.label}</span>
          {' · '}<span className="whitespace-nowrap">대회 {tournaments.length}개</span>
          {' · '}<span className="whitespace-nowrap">클립 {clips}개</span>
        </p>
      </div>

      {/* 편집 모드 — 「숏폼에 담기」로 모은 장면 (2026-12-19 사용자) */}
      <TeamShortformLink href={`${base}/highlights/shortform`} />

      <TeamHighlightsLanding org={org} team={team} tournaments={tournaments} />
    </div>
  )
}
