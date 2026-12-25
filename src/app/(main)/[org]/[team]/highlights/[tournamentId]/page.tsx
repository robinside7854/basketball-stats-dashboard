// 대회 하이라이트 상세 — Server 로드(unstable_cache) → HighlightsBrowser(리그와 공용) 재사용
import Link from 'next/link'
import { unstable_cache } from 'next/cache'
import { notFound } from 'next/navigation'
import { ChevronLeft, Film } from 'lucide-react'
import { createClient } from '@/lib/supabase/admin'
import HighlightsBrowser from '@/components/highlights/HighlightsBrowser'
import { loadTournamentHighlightDetail } from '@/lib/highlights/teamLoader'
import { TEAM_HIGHLIGHT_META } from '@/lib/highlights/teamMeta'
import { tournamentShortName } from '@/lib/tournament/shortName'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const getCached = (org: string, team: string, tournamentId: string) =>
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
      const meta = TEAM_HIGHLIGHT_META[team]
      return loadTournamentHighlightDetail(sb, teamRow.id as string, tournamentId, meta.label, meta.color)
    },
    ['team-highlights-tournament', org, team, tournamentId],
    { tags: [`team-${org}-${team}-highlights`], revalidate: 60 },
  )

export default async function TournamentHighlightsPage({
  params,
}: {
  params: Promise<{ org: string; team: string; tournamentId: string }>
}) {
  const { org, team, tournamentId } = await params
  if (!TEAM_HIGHLIGHT_META[team] || !UUID_RE.test(tournamentId)) notFound()

  const data = await getCached(org, team, tournamentId)()
  if (!data) notFound()
  const { tournament, detail } = data

  const base = `/${org}/${team}`

  return (
    <div className="space-y-24px mm-brand">
      <div className="flex items-center justify-between gap-16px flex-wrap">
        <div className="flex items-center gap-16px min-w-0">
          <Link
            href={`${base}/highlights`}
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] cursor-pointer transition-colors"
            style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', color: 'var(--mm-ink-soft)', borderRadius: 'var(--mm-radius-ctl)' }}
            aria-label="대회 목록으로"
          >
            <ChevronLeft size={20} />
          </Link>
          <div className="min-w-0">
            <h1 className="mm-page-title break-keep" style={{ color: 'var(--mm-ink)' }}>
              {tournamentShortName(tournament.name, tournament.year)}
            </h1>
            <p className="text-sm font-bold mt-4px break-keep" style={{ color: 'var(--mm-muted)' }}>
              <span className="whitespace-nowrap">{tournament.year}년</span>
              {' · '}<span className="whitespace-nowrap">클립 {detail.clips.length}개</span>
              {' · '}<span className="whitespace-nowrap">선수 {detail.players.length}명</span>
            </p>
          </div>
        </div>
      </div>

      {detail.clips.length === 0 ? (
        <div
          className="rounded p-24px text-center"
          style={{ background: 'var(--mm-panel)', border: '1px dashed var(--mm-rule)' }}
        >
          <Film size={24} className="mx-auto mb-8px" style={{ color: 'var(--mm-muted)' }} aria-hidden />
          <p className="text-sm font-bold" style={{ color: 'var(--mm-ink-soft)' }}>이 대회에는 하이라이트가 없습니다</p>
          <p className="text-xs mt-4px" style={{ color: 'var(--mm-muted)' }}>
            YouTube 영상 연동 + 타임스탬프 기록된 성공 슛만 표시됩니다.
          </p>
        </div>
      ) : (
        <HighlightsBrowser
          detail={detail}
          teamSectionLabel="상대"
          hideCategories={['andones', 'defense']}
          clutchTitle="4쿼터·연장 종료 5분 이내 · 최종 6점차 이내 접전 경기"
        />
      )}
    </div>
  )
}
