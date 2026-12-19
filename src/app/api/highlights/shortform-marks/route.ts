// 파란날개 숏폼 후보 장면 (2026-12-19 사용자) — 리그 `/api/leagues/[id]/shortform-marks` 의 팀 트리판.
// 한 장면 = 기록(game_events) 하나 · 표 team_game_marks · 팀 PIN(X-Team-Pin) 편집 모드에서만.
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/admin'
import { getTeamId } from '@/lib/supabase/get-team-id'
import { verifyTeamPinForTeam } from '@/lib/teamPinAuth'
import { loadTeamClipsByEventIds } from '@/lib/highlights/teamLoader'
import { TEAM_HIGHLIGHT_META } from '@/lib/highlights/teamMeta'

async function guard(req: Request) {
  const u = new URL(req.url)
  const org = u.searchParams.get('org') ?? ''
  const team = u.searchParams.get('team') ?? ''
  if (!org || !TEAM_HIGHLIGHT_META[team]) return { err: NextResponse.json({ error: 'Not found' }, { status: 404 }) }
  const teamId = await getTeamId(org, team)
  if (!teamId) return { err: NextResponse.json({ error: 'Not found' }, { status: 404 }) }
  if (!await verifyTeamPinForTeam(req, teamId)) return { err: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  return { teamId, team, u }
}

export async function GET(req: Request) {
  const g = await guard(req)
  if (g.err) return g.err
  const sb = createClient()
  const { data, error } = await sb.from('team_game_marks')
    .select('game_event_id, games(date)').eq('team_id', g.teamId).order('created_at', { ascending: true })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const rows = (data ?? []) as unknown as Array<{ game_event_id: string; games: { date: string | null } | null }>
  if (g.u.searchParams.get('clips') === '1') {
    const meta = TEAM_HIGHLIGHT_META[g.team]
    const ids = rows.map(r => r.game_event_id)
    const detail = await loadTeamClipsByEventIds(sb, g.teamId, ids, meta.label, meta.color)
    return NextResponse.json({ detail, total: ids.length, missing: Math.max(0, ids.length - detail.clips.length) })
  }
  return NextResponse.json({ marks: rows.map(r => ({ event_id: r.game_event_id, date: r.games?.date ?? null })) })
}

export async function POST(req: Request) {
  const g = await guard(req)
  if (g.err) return g.err
  const body = await req.json().catch(() => ({})) as { event_id?: string; youtube_url?: string }
  if (!body.event_id) return NextResponse.json({ error: 'event_id 필요' }, { status: 400 })
  const sb = createClient()
  // 그 팀 대회 경기의 기록인지 확인
  const { data: ev } = await sb.from('game_events')
    .select('id, quarter, video_timestamp, game_id, games!inner(tournaments!inner(team_id))')
    .eq('id', body.event_id).eq('games.tournaments.team_id', g.teamId).maybeSingle()
  if (!ev) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { data: had } = await sb.from('team_game_marks').select('id').eq('game_event_id', ev.id).maybeSingle()
  if (had) return NextResponse.json({ ok: true })
  const { error } = await sb.from('team_game_marks').insert({
    team_id: g.teamId, game_id: ev.game_id, game_event_id: ev.id,
    quarter: ev.quarter, video_timestamp: ev.video_timestamp,
    youtube_url: typeof body.youtube_url === 'string' ? body.youtube_url.slice(0, 300) : null,
  })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true }, { status: 201 })
}

export async function DELETE(req: Request) {
  const g = await guard(req)
  if (g.err) return g.err
  const eventId = g.u.searchParams.get('eventId')
  if (!eventId) return NextResponse.json({ error: 'eventId 필요' }, { status: 400 })
  const { error } = await createClient().from('team_game_marks').delete()
    .eq('team_id', g.teamId).eq('game_event_id', eventId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
