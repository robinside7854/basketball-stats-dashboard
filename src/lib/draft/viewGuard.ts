// 드래프트는 운영진과 그 세션 팀장만 본다 (2026-12-05 운영진).
//
// 「드래프트는 본인이 하순위로 뽑힌 걸 보면 기분 나쁠 수 있다」 — 관전(일반 회원) 입장을 없앴다.
// 볼 수 있는 사람:
//   · CEO · 리그 어드민(canEditLeague)
//   · 그 분기의 팀장(league_team_quarter_leaders) — 실전 세션
//   · 리허설 세션의 지정 팀장(league_drafts.test_leaders)
// 화면만 막으면 주소(API)로 들어오므로 드래프트 데이터를 주는 라우트는 전부 이 함수를 거친다.
import { createClient } from '@/lib/supabase/admin'
import { canEditLeague } from '@/lib/auth/leagueAdmin'
import { getApprovedSession } from '@/lib/auth/guard'

export type DraftViewResult = 'ok' | 'login' | 'forbidden'

export async function draftViewAccess(req: Request, leagueId: string, quarterId: string): Promise<DraftViewResult> {
  if (await canEditLeague(req, leagueId)) return 'ok'
  const session = await getApprovedSession(leagueId)
  if (!session) return 'login'
  const sb = createClient()
  const [{ data: lead }, { data: tests }] = await Promise.all([
    sb.from('league_team_quarter_leaders').select('team_id')
      .eq('quarter_id', quarterId).eq('leader_player_id', session.pid).limit(1),
    sb.from('league_drafts').select('test_leaders')
      .eq('league_id', leagueId).eq('quarter_id', quarterId).eq('is_test', true),
  ])
  if ((lead ?? []).length > 0) return 'ok'
  for (const row of (tests ?? []) as { test_leaders: Record<string, string> | null }[]) {
    if (Object.values(row.test_leaders ?? {}).includes(session.pid)) return 'ok'
  }
  return 'forbidden'
}

/** 라우트용 — 막히면 응답을, 통과면 null 을 돌려준다 */
export function draftViewDenied(r: DraftViewResult): Response | null {
  if (r === 'ok') return null
  return Response.json(
    { error: r === 'login' ? 'login_required' : 'draft_forbidden' },
    { status: r === 'login' ? 401 : 403 },
  )
}
