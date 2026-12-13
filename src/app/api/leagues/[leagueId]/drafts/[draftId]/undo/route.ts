// 마지막 지명 하나 되돌리기 (2026-12-04 운영진 — 점검 2단계)
//   잘못 누른 픽 하나 때문에 「드래프트부터 다시」로 전부 지우던 것을 막는다.
//   총무(감독관 코드) ∥ 운영진만. 마지막 픽 한 줄만 지우고 그 차례로 되돌린다 — 시계는 화면이 start-clock 으로 다시 건다.
//   리그에 반영했거나, 이미 시작한 분기의 실전 세션은 막는다(다시 하기와 같은 선).
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/admin'
import { isDraftSessionControllerByDraftId } from '@/lib/draftManagerAuth'
import { draftQuarterStarted } from '@/lib/draft/quarterGuard'
import { logAudit } from '@/lib/audit'
import { isSweepPick } from '@/lib/draft/autoPick'

export async function POST(req: Request, { params }: { params: Promise<{ leagueId: string; draftId: string }> }) {
  const { leagueId, draftId } = await params
  if (!await isDraftSessionControllerByDraftId(req, leagueId, draftId)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const sb = createClient()
  const { data: draft } = await sb.from('league_drafts')
    .select('id, quarter_id, status, is_test, applied_at, total_picks, draft_order, current_round, current_pick_index, completed_at')
    .eq('id', draftId).eq('league_id', leagueId).maybeSingle()
  if (!draft) return NextResponse.json({ error: '세션을 찾을 수 없습니다' }, { status: 404 })
  const d = draft as { id: string; quarter_id: string; status: string; is_test: boolean; applied_at: string | null; total_picks: number; draft_order: string[] | null; current_round: number; current_pick_index: number; completed_at: string | null }
  if (!['in_progress', 'completed'].includes(d.status) || d.total_picks < 1) {
    return NextResponse.json({ error: '되돌릴 지명이 없어요' }, { status: 409 })
  }
  if (d.applied_at) return NextResponse.json({ error: '이미 리그에 반영한 드래프트예요' }, { status: 409 })
  if (!d.is_test && await draftQuarterStarted(sb, d.quarter_id)) {
    return NextResponse.json({ error: '이미 시작한 분기의 드래프트는 되돌릴 수 없어요' }, { status: 409 })
  }
  // 화면에 보인 지명 번호(2026-12-12 점검) — 메뉴를 보는 사이 새 지명이 들어왔으면 그것을 지우지 않는다
  const body = await req.json().catch(() => ({})) as { expected_pick_number?: unknown }
  if (typeof body.expected_pick_number === 'number' && body.expected_pick_number !== d.total_picks) {
    return NextResponse.json({ error: '그사이 새 지명이 들어왔어요. 메뉴를 다시 열어 주세요' }, { status: 409 })
  }
  const n = (d.draft_order ?? []).length
  if (!n) return NextResponse.json({ error: '지명 순서가 없어요' }, { status: 409 })

  const { data: allPicks } = await sb.from('league_draft_picks')
    .select('id, pick_number, round_number, team_id, league_player_id, picked_at, picked_by_code_id')
    .eq('draft_id', draftId).order('pick_number', { ascending: true })
  type Row = { id: string; pick_number: number; round_number: number; team_id: string; league_player_id: string; picked_at: string; picked_by_code_id: string | null }
  const rows = (allPicks ?? []) as Row[]
  const lastIdx = rows.findIndex(r => r.pick_number === d.total_picks)
  if (lastIdx < 0) return NextResponse.json({ error: '마지막 지명을 찾지 못했어요' }, { status: 409 })
  // 마지막 지명들이 「남은 선수 자동 붙임」(attachLeftovers — 앞 픽과 같은 시각)이면 그것을 부른
  // 진짜 지명부터 함께 되돌린다(2026-12-13) — 붙임만 빼면 고를 의미 없는 차례가 다시 열린다.
  let firstIdx = lastIdx
  while (firstIdx > 0 && isSweepPick(rows[firstIdx], rows[firstIdx - 1])) firstIdx--
  const p = rows[firstIdx]
  const base = p.pick_number
  const { data: upd, error: uErr } = await sb.from('league_drafts').update({
    status: 'in_progress',
    completed_at: null,
    current_round: p.round_number,
    current_pick_index: (base - 1) % n,
    total_picks: base - 1,
    pick_deadline: null,
  }).eq('id', draftId).eq('total_picks', d.total_picks).select('id').maybeSingle()
  if (uErr) return NextResponse.json({ error: uErr.message }, { status: 500 })
  if (!upd) return NextResponse.json({ error: '그사이 새 지명이 들어왔어요. 다시 눌러 주세요' }, { status: 409 })

  const { error: dErr } = await sb.from('league_draft_picks').delete().eq('draft_id', draftId).gte('pick_number', base)
  if (dErr) {
    // 픽을 못 지웠으면 진행 칸을 원래대로 — 둘이 어긋나면 다음 픽이 같은 번호로 계속 막힌다
    await sb.from('league_drafts').update({ total_picks: d.total_picks, status: d.status, current_round: d.current_round, current_pick_index: d.current_pick_index, completed_at: d.completed_at }).eq('id', draftId)
    return NextResponse.json({ error: dErr.message }, { status: 500 })
  }

  const { data: pl } = await sb.from('league_players').select('name').eq('id', p.league_player_id).maybeSingle()
  const name = (pl as { name?: string } | null)?.name ?? '선수'
  await logAudit({
    req, action: 'draft.undo_pick', targetTable: 'league_drafts', targetId: draftId,
    leagueId, quarterId: d.quarter_id,
    detail: { pickNumber: p.pick_number, teamId: p.team_id, playerId: p.league_player_id, isTest: d.is_test },
  })
  return NextResponse.json({ ok: true, undone: { pick_number: p.pick_number, player_name: name, team_id: p.team_id } })
}
