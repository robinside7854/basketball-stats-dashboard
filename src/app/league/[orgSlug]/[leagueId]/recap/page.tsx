// 시즌 리캡 (2026-12-21 운영진) — 한 장씩 넘기며 한 해를 돌아보는 화면.
//   입구 = 운영진·CEO 는 늘 / 승인 회원은 올해 마지막 경기일 기록이 끝나면 저절로(lib/recap/gate.ts). 회원은 본인 것만 본다.
//   ?player= 는 운영진 미리보기 전용(적게 나온 회원 화면 확인용).
import { redirect } from 'next/navigation'
import { isLeaguePrivateGated } from '@/lib/auth/guard'
import { fetchLeagueMode } from '@/lib/league/competitions'
import { resolveTeamId } from '@/lib/league/teamScope'
import { getClubName } from '@/lib/league/clubName'
import { clubLogoOf } from '@/lib/league/leagueLogo'
import { createClient } from '@/lib/supabase/admin'
import { getCachedRecap, playedInYear, recapAccess } from '@/lib/recap/loadRecap'
import { RECAP_MUSIC, RECAP_YEAR } from '@/lib/recap/config'
import { makeRecapShare } from '@/lib/recap/shareToken'
import RecapStory from '@/components/league/recap/RecapStory'

export default async function RecapPage({
  params, searchParams,
}: {
  params: Promise<{ orgSlug: string; leagueId: string }>
  searchParams: Promise<{ player?: string }>
}) {
  const { orgSlug, leagueId } = await params
  const base = `/league/${orgSlug}/${leagueId}`
  if (await isLeaguePrivateGated(leagueId)) return null
  const [access, mode] = await Promise.all([recapAccess(leagueId), fetchLeagueMode(leagueId)])
  if (!access.ok || mode === 'tournament') redirect(base)

  const { player } = await searchParams
  // 운영진만 다른 선수를 미리 본다 · 그 팀 선수인지는 명단에서 확인한다 · 게스트와 올해 안 뛴 사람은 뺀다(2026-12-22 운영진)
  const played = access.staff ? await playedInYear(leagueId, RECAP_YEAR) : null
  const roster = played
    ? await createClient().from('league_players').select('id, name').eq('team_id', (await resolveTeamId(leagueId)) ?? '').not('is_guest', 'is', true)
      .then(r => ((r.data ?? []) as { id: string; name: string }[]).filter(p => played.has(p.id)).sort((a, b) => a.name.localeCompare(b.name, 'ko')))
    : []
  const pid = roster.some(p => p.id === player) ? player! : access.pid
  const [data, club, logo] = await Promise.all([
    pid ? getCachedRecap(leagueId, pid, RECAP_YEAR) : Promise.resolve(null),
    getClubName(leagueId),
    clubLogoOf(leagueId),
  ])
  // 공유 링크는 본인 리캡에만 준다 — 운영진이 미리보는 다른 선수 화면에는 없다
  const key = data && pid && pid === access.pid ? makeRecapShare({ leagueId, pid, year: RECAP_YEAR }) : null
  return <RecapStory key={pid ?? 'none'} data={data} year={RECAP_YEAR} base={base} club={club ?? ''} logo={logo} roster={roster}
    music={RECAP_MUSIC} share={key ? `/r/${key}` : null} live={access.open && pid === access.pid} />
}
