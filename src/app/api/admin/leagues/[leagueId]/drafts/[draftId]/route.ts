// 드래프트 세션 — 개별 세션 수정/삭제 (어드민 or 리그 PIN)
//
// PATCH  : setup 상태에서 풀(참여 선수) + 팀장 수정
//          body { leaders?: {team_id: player_id|null}, pool_player_ids?: string[] }
// DELETE : 세션 전체 삭제 (picks/pool/chat cascade). 픽으로 만든 멤버십은 되돌림.
//
// 테스트 세션(is_test):
//   - PATCH 는 리그 표(팀장·멤버십) 쓰기를 건너뛰고, 팀장을 세션 행의 test_leaders jsonb 에
//     저장한다(migration 116 — 생성 라우트와 같은 규칙).
//   - DELETE 는 멤버십을 지우지 않는다 — 애초에 쓴 적이 없으므로, 지우면 이 분기에
//     다른 경로로 들어온 진짜 소속을 대신 지우게 된다.
//   - DELETE 권한: 실전 세션은 종전대로 어드민/PIN 만. **테스트 세션에 한해** 감독관 코드로도
//     지울 수 있다 — 리허설을 마치고 흔적을 치우는 것이 감독관의 일이기 때문.

import { isGuestPlayer } from '@/lib/draft/guests'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/admin'
import { isDraftManager, isDraftSessionControllerByDraftId } from '@/lib/draftManagerAuth'
import { logAudit } from '@/lib/audit'
import { cleanOdds } from '@/lib/draft/odds'
import { scopeProblem } from '@/lib/league/scopeCheck'
import { draftQuarterStarted, STARTED_QUARTER_MSG, deactivateManagerCodes } from '@/lib/draft/quarterGuard'

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ leagueId: string; draftId: string }> },
) {
  const { leagueId, draftId } = await params
  // PATCH (풀·팀장) 는 감독관도 가능 — 방 모델
  if (!await isDraftSessionControllerByDraftId(req, leagueId, draftId)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => null) as
    | { leaders?: Record<string, string | null>; pool_player_ids?: string[]; voice_on?: boolean; chat_on?: boolean; observer_on?: boolean; lottery_odds?: unknown; settings_only?: boolean }
    | null
  if (!body) return NextResponse.json({ error: '본문 누락' }, { status: 400 })

  const supabase = createClient()
  const { data: draft } = await supabase
    .from('league_drafts')
    .select('id, quarter_id, status, is_test')
    .eq('id', draftId)
    .eq('league_id', leagueId)
    .maybeSingle()
  if (!draft) return NextResponse.json({ error: '세션을 찾을 수 없습니다' }, { status: 404 })
  const d = draft as { id: string; quarter_id: string; status: string; is_test: boolean }

  // 운영 패널 설정(2026-12-04 운영진) — 사회자 목소리는 언제든, 추첨 확률은 추첨 전까지
  if (body.settings_only) {
    const patch: Record<string, unknown> = {}
    if (typeof body.voice_on === 'boolean') patch.voice_on = body.voice_on
    if (typeof body.chat_on === 'boolean') patch.chat_on = body.chat_on
    // 참관인 입장(2026-12-14 운영진) — 켜면 로그인한 회원 누구나 진행 화면을 보고 응원 채팅을 보낸다
    if (typeof body.observer_on === 'boolean') patch.observer_on = body.observer_on
    if ('lottery_odds' in body) {
      if (!['setup', 'ready_check', 'lottery_waiting'].includes(d.status)) {
        return NextResponse.json({ error: '추첨 확률은 추첨 전까지만 바꿀 수 있어요' }, { status: 409 })
      }
      patch.lottery_odds = cleanOdds(body.lottery_odds)
    }
    if (Object.keys(patch).length === 0) return NextResponse.json({ error: '바꿀 값이 없어요' }, { status: 400 })
    const { error } = await supabase.from('league_drafts').update(patch).eq('id', draftId).eq('league_id', leagueId)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }
  if (d.status !== 'setup') {
    return NextResponse.json({ error: `참여 설정은 준비(setup) 단계에서만 수정 가능합니다 (현재: ${d.status})` }, { status: 409 })
  }

  const leaders = body.leaders ?? {}
  const leaderPlayerIds = new Set(Object.values(leaders).filter((v): v is string => typeof v === 'string' && v.length > 0))
  // 이 리그의 팀·선수인지 · 시작한 분기의 실전 세션은 팀장을 못 바꾼다(2026-12-04 점검)
  const scopeErr = await scopeProblem(supabase, leagueId, {
    teamIds: Object.keys(leaders),
    playerIds: [...Object.values(leaders), ...(Array.isArray(body.pool_player_ids) ? body.pool_player_ids : [])],
  })
  if (scopeErr) return NextResponse.json({ error: scopeErr }, { status: 400 })
  if (!d.is_test && Object.keys(leaders).length && await draftQuarterStarted(supabase, d.quarter_id)) {
    return NextResponse.json({ error: STARTED_QUARTER_MSG }, { status: 409 })
  }

  // 팀장 기록 + 본인 팀 정규 멤버십
  // 테스트 세션은 리그 표 대신 세션 행(test_leaders)에 팀장을 저장한다.
  if (d.is_test) {
    const testLeaders: Record<string, string> = {}
    for (const [teamId, playerId] of Object.entries(leaders)) {
      if (typeof playerId === 'string' && playerId) testLeaders[teamId] = playerId
    }
    const { error: tlErr } = await supabase
      .from('league_drafts')
      .update({ test_leaders: testLeaders })
      .eq('id', draftId)
      .eq('league_id', leagueId)
    if (tlErr) return NextResponse.json({ error: `팀장 저장 실패: ${tlErr.message}` }, { status: 500 })
  } else {
    for (const [teamId, playerId] of Object.entries(leaders)) {
      await supabase
        .from('league_team_quarter_leaders')
        .upsert({ quarter_id: d.quarter_id, team_id: teamId, leader_player_id: playerId ?? null })
      if (playerId) {
        await supabase
          .from('league_player_quarters')
          .upsert(
            { league_id: leagueId, quarter_id: d.quarter_id, league_player_id: playerId, team_id: teamId, is_regular: true },
            { onConflict: 'quarter_id,league_player_id' },
          )
      }
    }
  }

  // 팀장이 바뀌었을 수 있다 — 옛 팀장의 단장 코드를 끈다(새 팀장은 로그인하면 /me 가 켠다)
  if (Object.keys(leaders).length) await deactivateManagerCodes(supabase, leagueId, d.quarter_id)

  // 풀 교체 (팀장 제외)
  if (Array.isArray(body.pool_player_ids)) {
    const rawPool = body.pool_player_ids.filter(id => typeof id === 'string' && id && !leaderPlayerIds.has(id))
    // 게스트는 드래프트 대상이 아니다 — 화면을 거치지 않은 요청도 서버가 거른다(2026-12-03)
    const { data: guestRows } = rawPool.length
      ? await createClient().from('league_players').select('id, name, is_guest').in('id', rawPool)
      : { data: [] }
    const guestIds = new Set(((guestRows ?? []) as { id: string; name: string; is_guest: boolean | null }[]).filter(g => isGuestPlayer(g)).map(g => g.id))
    const finalPool = rawPool.filter(id => !guestIds.has(id))
    if (finalPool.length === 0) {
      return NextResponse.json({ error: '팀장을 제외하면 풀이 비어 있습니다' }, { status: 400 })
    }
    await supabase.from('league_draft_pool').delete().eq('draft_id', draftId)
    const { error: poolErr } = await supabase
      .from('league_draft_pool')
      .insert(finalPool.map(pid => ({ draft_id: draftId, league_player_id: pid })))
    if (poolErr) return NextResponse.json({ error: `풀 저장 실패: ${poolErr.message}` }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ leagueId: string; draftId: string }> },
) {
  const { leagueId, draftId } = await params
  const isManager = await isDraftManager(req, leagueId)

  const supabase = createClient()
  const { data: draft } = await supabase
    .from('league_drafts')
    .select('id, quarter_id, is_test, applied_at')
    .eq('id', draftId)
    .eq('league_id', leagueId)
    .maybeSingle()
  const d = draft as { id: string; quarter_id: string; is_test: boolean; applied_at: string | null } | null

  // 실전 세션은 종전대로 어드민/PIN 만 삭제할 수 있다. 테스트 세션은 감독관 코드도 허용 —
  // 리허설 뒷정리까지 감독관이 방 안에서 끝낼 수 있어야 하기 때문.
  // (세션 존재 여부를 흘리지 않도록 404 보다 401 을 먼저 낸다)
  if (!isManager) {
    const testDeletable = !!d?.is_test && await isDraftSessionControllerByDraftId(req, leagueId, draftId)
    if (!testDeletable) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (!d) return NextResponse.json({ error: '세션을 찾을 수 없습니다' }, { status: 404 })
  // 반영했거나 이미 시작한 분기의 실전 세션은 지우지 않는다(2026-12-04 점검 — 「삭제 → 다시 생성」으로
  //   다시 하기 막음을 피해 갔고, 다시 만드는 순간 지금 팀장·소속이 덮였다)
  if (!d.is_test && (d.applied_at || await draftQuarterStarted(supabase, d.quarter_id))) {
    return NextResponse.json({ error: '이미 시작했거나 리그에 반영한 분기의 실전 드래프트는 지울 수 없어요' }, { status: 409 })
  }

  // 세션을 지워도 분기 소속은 건드리지 않는다(2026-11-10) — 반영 전이면 쓴 적이 없고, 반영 뒤면 이미 리그 데이터다.
  const { data: picks } = await supabase
    .from('league_draft_picks')
    .select('team_id, league_player_id')
    .eq('draft_id', draftId)

  // 세션 삭제 (picks/pool/chat cascade)
  const { error } = await supabase.from('league_drafts').delete().eq('id', draftId).eq('league_id', leagueId)
  if (error) {
    await logAudit({
      req, action: 'draft.delete', targetTable: 'league_drafts', targetId: draftId,
      leagueId, quarterId: d.quarter_id, result: 'failure',
    })
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  // 이 세션 팀장의 단장 코드도 끈다 — 다음 세션까지 살아 있으면 남의 팀을 지명할 수 있다
  await deactivateManagerCodes(supabase, leagueId, d.quarter_id)
  // 세션 삭제 기록(분기 소속은 건드리지 않는다 — revertedMemberships 는 늘 0).
  await logAudit({
    req, action: 'draft.delete', targetTable: 'league_drafts', targetId: draftId,
    leagueId, quarterId: d.quarter_id,
    detail: { revertedMemberships: 0, isTest: d.is_test, picks: (picks ?? []).length },
  })
  return NextResponse.json({ ok: true })
}
