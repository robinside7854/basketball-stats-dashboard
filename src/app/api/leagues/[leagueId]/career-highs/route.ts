import { NextResponse } from 'next/server'
import { canViewLeague } from '@/lib/auth/guard'
import { getCachedCareerHighs } from '@/lib/stats/dayBests'

// GET /api/leagues/[leagueId]/career-highs?date=YYYY-MM-DD — 그날 커리어 하이를 갱신한 선수
export async function GET(req: Request, { params }: { params: Promise<{ leagueId: string }> }) {
  const { leagueId } = await params
  if (!(await canViewLeague(req, leagueId))) return NextResponse.json({ error: 'login_required' }, { status: 401 })
  const date = new URL(req.url).searchParams.get('date')
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: 'date required' }, { status: 400 })
  const highs = await getCachedCareerHighs(leagueId, date)
  return NextResponse.json({ highs }, { headers: { 'Cache-Control': 'private, no-store' } })
}
