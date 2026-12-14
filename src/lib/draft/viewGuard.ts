// 드래프트는 운영진과 그 세션 팀장만 본다 (2026-12-05 운영진).
//
// 「드래프트는 본인이 하순위로 뽑힌 걸 보면 기분 나쁠 수 있다」 — 관전(일반 회원) 입장을 없앴다.
// 볼 수 있는 사람:
//   · CEO · 리그 어드민(canEditLeague)
//   · 그 분기의 팀장(league_team_quarter_leaders) — 실전 세션
//   · 리허설 세션의 지정 팀장(league_drafts.test_leaders)
//   · 참관인(2026-12-14 운영진) — 세션 설정에서 「참관인 입장」을 켠 세션이 있으면 로그인한 승인 회원 누구나
//     (보기 + 응원 채팅만. 지명·준비 같은 버튼은 전부 드래프트 코드로 인가하므로 참관인은 못 누른다)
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
  const [{ data: lead }, { data: drafts }] = await Promise.all([
    sb.from('league_team_quarter_leaders').select('team_id')
      .eq('quarter_id', quarterId).eq('leader_player_id', session.pid).limit(1),
    sb.from('league_drafts').select('is_test, test_leaders, observer_on')
      .eq('league_id', leagueId).eq('quarter_id', quarterId),
  ])
  if ((lead ?? []).length > 0) return 'ok'
  for (const row of (drafts ?? []) as { is_test: boolean | null; test_leaders: Record<string, string> | null; observer_on: boolean | null }[]) {
    if (row.observer_on) return 'ok'
    if (row.is_test && Object.values(row.test_leaders ?? {}).includes(session.pid)) return 'ok'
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
