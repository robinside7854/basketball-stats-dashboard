import { NextResponse } from 'next/server'
import { canViewLeague } from '@/lib/auth/guard'
import { loadPlayerAwards } from '@/lib/stats/awardWinners'

/** GET /api/leagues/[leagueId]/awards?playerId= — 선수 카드 「수상」 줄(끝난 분기 1위 + 시즌 MVP, 2026-12-11 운영진) */
export async function GET(req: Request, { params }: { params: Promise<{ leagueId: string }> }) {
  const { leagueId } = await params
  if (!(await canViewLeague(req, leagueId))) return NextResponse.json({ error: 'login_required' }, { status: 401 })
  const playerId = new URL(req.url).searchParams.get('playerId')
  if (!playerId) return NextResponse.json({ error: 'playerId' }, { status: 400 })
  return NextResponse.json({ awards: await loadPlayerAwards(leagueId, playerId) })
}
