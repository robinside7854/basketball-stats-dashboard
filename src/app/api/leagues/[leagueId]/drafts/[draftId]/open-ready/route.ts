// 준비 체크 단계 시작 — 어드민(NextAuth) 또는 감독관 코드
//   status: 'setup' → 'ready_check', ready_state 초기화
//
// 감독관/어드민이 "준비 체크 시작"을 누르면 단장들이 준비 버튼을 누를 수 있게 된다.

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/admin'
import { requireCeoSession } from '@/lib/auth/ceo'
import { verifySupervisorCode } from '@/lib/leagueDraftAuth'
import { canEditLeague } from '@/lib/auth/leagueAdmin'
import { draftQuarterStarted, STARTED_QUARTER_MSG, deactivateManagerCodes } from '@/lib/draft/quarterGuard'
import { logAudit } from '@/lib/audit'

export async function POST(
  req: Request,
  { params }: { params: Promise<{ leagueId: string; draftId: string }> },
) {
  const { leagueId, draftId } = await params
  const supabase = createClient()

  const { data: draft } = await supabase
    .from('league_drafts')
    .select('id, quarter_id, status, is_test, test_leaders')
    .eq('id', draftId)
    .eq('league_id', leagueId)
    .maybeSingle()
  if (!draft) return NextResponse.json({ error: '세션을 찾을 수 없습니다' }, { status: 404 })
  const d = draft as { id: string; quarter_id: string; status: string; is_test: boolean; test_leaders: Record<string, string> | null }
  // 세션을 열 때 테스트·실전을 고른다(2026-12-17 운영진) — 고른 값이 지금과 다르면 setup 단계에서 바꾼다
  const body = await req.json().catch(() => null) as { is_test?: boolean } | null
  const wantTest = typeof body?.is_test === 'boolean' ? body.is_test : null

  // 권한: 어드민 세션 OR 감독관 코드 OR 리그 편집 PIN
  const session = await requireCeoSession()
  if (!session) {
    const sup = await verifySupervisorCode(req, leagueId, d.quarter_id)
    if (!sup.valid && !await canEditLeague(req, leagueId)) {
      return NextResponse.json({ error: '권한 없음 (어드민/감독관/PIN 전용)' }, { status: 401 })
    }
  }

  if (d.status !== 'setup' && d.status !== 'ready_check') {
    return NextResponse.json({ error: `준비 체크 시작 불가 — 현재 상태: ${d.status}` }, { status: 409 })
  }

  if (wantTest !== null && wantTest !== d.is_test) {
    if (d.status !== 'setup') return NextResponse.json({ error: '테스트·실전은 세션을 열기 전에만 바꿀 수 있어요' }, { status: 409 })
    const err = await switchMode(supabase, leagueId, d, wantTest)
    if (err) return NextResponse.json({ error: err.msg }, { status: err.status })
    await logAudit({ req, action: 'draft.set_mode', targetTable: 'league_drafts', targetId: draftId, leagueId, quarterId: d.quarter_id, detail: { isTest: wantTest } })
  }

  const { data: updated, error } = await supabase
    .from('league_drafts')
    .update({ status: 'ready_check', ready_state: {} })
    .eq('id', draftId)
    .select()
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json(updated)
}

/** 테스트 ↔ 실전 바꾸기 — 세션 만들기(POST)·설정 저장(PATCH)과 같은 규칙.
 *  실전 = 팀장을 리그 표(league_team_quarter_leaders)에 쓰고 팀장 본인을 그 팀 정규로 · test_leaders 비움.
 *  테스트 = 팀장을 세션 행(test_leaders)으로 옮기고 이 세션이 리그 표에 쓴 팀장·팀장 소속을 걷는다(시작 전 분기만). */
async function switchMode(
  supabase: ReturnType<typeof createClient>,
  leagueId: string,
  d: { id: string; quarter_id: string; test_leaders: Record<string, string> | null },
  toTest: boolean,
): Promise<{ msg: string; status: number } | null> {
  if (await draftQuarterStarted(supabase, d.quarter_id)) return { msg: STARTED_QUARTER_MSG, status: 409 }
  if (!toTest) {
    const leaders = Object.entries(d.test_leaders ?? {}).filter(([, pid]) => typeof pid === 'string' && pid)
    for (const [teamId, playerId] of leaders) {
      const { error: e1 } = await supabase.from('league_team_quarter_leaders')
        .upsert({ quarter_id: d.quarter_id, team_id: teamId, leader_player_id: playerId })
      if (e1) return { msg: `팀장 저장 실패: ${e1.message}`, status: 500 }
      await supabase.from('league_player_quarters').upsert(
        { league_id: leagueId, quarter_id: d.quarter_id, league_player_id: playerId, team_id: teamId, is_regular: true },
        { onConflict: 'quarter_id,league_player_id' },
      )
    }
    const { error } = await supabase.from('league_drafts').update({ is_test: false, test_leaders: null }).eq('id', d.id)
    if (error) return { msg: error.message, status: 500 }
  } else {
    const { data: rows } = await supabase.from('league_team_quarter_leaders')
      .select('team_id, leader_player_id').eq('quarter_id', d.quarter_id)
    const testLeaders: Record<string, string> = {}
    for (const r of (rows ?? []) as { team_id: string; leader_player_id: string | null }[]) {
      if (r.leader_player_id) testLeaders[r.team_id] = r.leader_player_id
    }
    const { error } = await supabase.from('league_drafts').update({ is_test: true, test_leaders: testLeaders }).eq('id', d.id)
    if (error) return { msg: error.message, status: 500 }
    await supabase.from('league_team_quarter_leaders').delete().eq('quarter_id', d.quarter_id)
    const ids = Object.values(testLeaders)
    if (ids.length) await supabase.from('league_player_quarters').delete().eq('quarter_id', d.quarter_id).in('league_player_id', ids)
  }
  // 팀장 자리가 옮겨 갔다 — 단장 코드는 끄고, 팀장이 다시 들어오면 /me 가 켠다
  await deactivateManagerCodes(supabase, leagueId, d.quarter_id)
  return null
}
