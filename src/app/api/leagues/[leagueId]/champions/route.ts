import { createClient } from '@/lib/supabase/admin'
import { NextResponse } from 'next/server'
import { canViewLeague } from '@/lib/auth/guard'
import { loadIdentityResolver } from '@/lib/stats/teamIdentity'
import { computeQuarterStandings } from '@/lib/stats/quarterStandings'

/**
 * GET /api/leagues/[leagueId]/champions — 끝난 분기마다 우승 팀(2026-12-03 운영진, 팀 탭 트로피)
 * 순위는 정본 computeQuarterStandings(분기 마지막 날까지 · 승률 → 득실, 공동 1위면 둘 다). 진행 중 분기는 뺀다.
 * unstable_cache 를 쓰지 않는다(팀 탭은 캐시 읽기 1회 원칙 — 분기 몇 개라 조회가 가볍다).
 */
export async function GET(req: Request, { params }: { params: Promise<{ leagueId: string }> }) {
  const { leagueId } = await params
  if (!(await canViewLeague(req, leagueId))) return NextResponse.json({ error: 'login_required' }, { status: 401 })
  const sb = createClient()
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
  const { data: qs } = await sb.from('league_quarters').select('id, year, quarter, end_date, kind')
    .eq('league_id', leagueId).not('end_date', 'is', null).lt('end_date', today).order('end_date')
  const done = ((qs ?? []) as Array<{ id: string; year: number; quarter: number; end_date: string; kind: string | null }>)
    .filter(q => q.kind !== 'tournament')
  if (done.length === 0) return NextResponse.json({ champions: [] })
  const resolver = await loadIdentityResolver(sb, leagueId)
  const champions = (await Promise.all(done.map(async q => {
    const st = await computeQuarterStandings(sb, leagueId, q.end_date, resolver).catch(() => null)
    const winners = (st?.teams ?? []).filter(t => t.rank === 1)
    if (winners.length === 0) return null
    return {
      quarter_id: q.id, label: `${String(q.year).slice(2)}.${q.quarter}Q`,
      teams: winners.map(t => ({ name: t.name, color: t.color, W: t.W, L: t.L, D: t.D })),
    }
  }))).filter(Boolean)
  return NextResponse.json({ champions })
}
