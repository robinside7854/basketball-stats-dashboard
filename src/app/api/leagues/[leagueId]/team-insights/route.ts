import { NextResponse } from 'next/server'
import { canViewLeague } from '@/lib/auth/guard'
import { getCachedTeamInsights } from '@/lib/stats/teamInsights'

/**
 * GET /api/leagues/[leagueId]/team-insights?quarterId=<id|all>
 *
 * 팀 탭 「시즌 어시스트 · 공격 유형」 (2026-10-12 리뉴얼 3단계) — 날짜별 박스스코어의 「어시스트」·
 * 「공격 유형」 탭을 분기·시즌 단위로 쌓은 것.
 *
 * - 마감(is_complete) + 정규전만. 친선전은 집계 제외 원칙 그대로.
 * - 분기는 기간이 있으면 **날짜로** 고른다(`gameDateRange`) — 경기의 quarter_id 는 뒤늦게 채워지고
 *   새 분기 행을 만들기 전에 기록한 경기는 옛 분기로 박힌다. 팀 정체성·분기 소속 판정도 같은 이유로
 *   날짜가 속한 분기를 쓴다(기간이 없을 때만 경기의 quarter_id).
 * - 팀은 `(team_id, quarter_id)` 정체성(teamIdentity.ts)으로 묶는다 — 3분기 굿모닝과 1분기 락다운은
 *   같은 team_id 라도 다른 팀이다.
 * - 판정(어시스트 · 야투 유형 · 이 경기의 어느 팀)은 daily-boxscore 와 같은 `lib/stats/gameInsights.ts`.
 *   점수는 싣지 않는다(+1 가산 때문에 "성공 × 2/3" 이 실제 득점과 어긋난다 — 하루 화면과 같은 이유).
 *
 * 응답: { teams[], players[], assist_links[{ team_key, from, to, count }], shot_types[{ team_key, player_id, type, fga, fgm }] }
 *   팀 판정이 안 된 기록(옛 기록 · 정체성 없음)은 팀 단위 화면에 놓을 자리가 없으므로 뺀다.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ leagueId: string }> },
) {
  const { leagueId } = await params
  if (!(await canViewLeague(req, leagueId))) {
    return NextResponse.json({ error: 'login_required' }, { status: 401 })
  }
  const quarterId = new URL(req.url).searchParams.get('quarterId')
  // 리그·분기 단위 캐시(2026-11-10 리뷰 — 펼칠 때마다 리그 전체 이벤트를 다시 셌다). 인가는 위에서 요청마다.
  let out
  try {
    out = await getCachedTeamInsights(leagueId, quarterId)
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
  if ('error' in out) return NextResponse.json({ error: out.error }, { status: out.status })
  return NextResponse.json(out)
}
