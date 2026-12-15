// GET/PATCH /api/leagues/[leagueId]/club-settings — 동호회 운영 설정(2026-12-15 CEO: 콘솔에서 동호회 어드민에게로 옮김)
//   teams.settings 를 이 리그의 동호회에 쓴다. 어드민 ∥ CEO.
import { NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { createClient } from '@/lib/supabase/admin'
import { canEditLeague } from '@/lib/auth/leagueAdmin'
import { resolveTeamId } from '@/lib/league/teamScope'
import { loadClub } from '@/lib/club/settings'
import { cleanSettings } from '@/lib/club/cleanSettings'

type Ctx = { params: Promise<{ leagueId: string }> }

export async function GET(req: Request, { params }: Ctx) {
  const { leagueId } = await params
  if (!await canEditLeague(req, leagueId)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const club = await loadClub(await resolveTeamId(leagueId))
  if (!club) return NextResponse.json({ error: '동호회를 찾을 수 없어요' }, { status: 404 })
  return NextResponse.json({ settings: club.settings, configurable: club.configurable }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function PATCH(req: Request, { params }: Ctx) {
  const { leagueId } = await params
  if (!await canEditLeague(req, leagueId)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const teamId = await resolveTeamId(leagueId)
  const club = await loadClub(teamId)
  if (!club) return NextResponse.json({ error: '동호회를 찾을 수 없어요' }, { status: 404 })
  if (!club.configurable) return NextResponse.json({ error: 'DB 준비가 필요해요' }, { status: 503 })
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const s = cleanSettings(body.settings)
  if (typeof s === 'string') return NextResponse.json({ error: s }, { status: 400 })
  const sb = createClient()
  const { error } = await sb.from('teams').update({ settings: { ...(club.row.settings ?? {}), ...s } }).eq('id', teamId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const { data: ls } = await sb.from('leagues').select('id').eq('team_id', teamId)
  for (const l of ls ?? []) revalidateTag(`league-${l.id}`, 'max')
  return NextResponse.json({ ok: true })
}
