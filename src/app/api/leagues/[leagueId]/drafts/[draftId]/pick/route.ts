// 단장 픽 API
//
// 흐름:
//   1. verifyDraftCode 로 (quarter, team) 단장 권한 확인
//   2. draft.status='in_progress' 확인
//   3. 현재 차례의 team_id 가 본인 팀과 같은지 확인 (snake/linear 둘 다 처리)
//   4. 선수가 이 드래프트에서 이미 픽되지 않았는지 확인 (UNIQUE 제약도 보장)
//   5. league_draft_picks INSERT (분기 소속은 끝난 뒤 운영진이 「리그에 반영」할 때 쓴다 — 2026-11-10)
//   6. draft.current_pick_index/current_round/total_picks 갱신
//   7. 모든 선수 픽 완료 시 status='completed'
//
// 동시성: UNIQUE (draft_id, league_player_id) + UNIQUE (draft_id, pick_number) 가
//   동시 픽 충돌을 막아줌. 한쪽이 실패하면 400 반환.

import { revealFloorMs } from '@/lib/draft/revealFloor'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/admin'
import { verifyDraftCode } from '@/lib/leagueDraftAuth'
import { resolveTeamId } from '@/lib/league/teamScope'
import { graceOver } from '@/lib/draft/autoPick'

interface DraftRow {
  id: string
  league_id: string
  quarter_id: string
  status: string
  draft_order: string[]
  current_pick_index: number
  current_round: number
  total_picks: number
  method: 'snake' | 'linear'
  pick_seconds: number
  /** 리허설 세션 — true 면 분기 멤버십(league_player_quarters)을 쓰지 않는다 */
  is_test: boolean
  started_at: string | null
  pick_deadline: string | null
}

/**
 * draft_order 와 (current_round, current_pick_index) 로 다음 차례 팀 결정.
 *   linear: 매 라운드 동일 순서
 *   snake : 짝수 라운드는 역순
 */
function teamOnTurn(draft: DraftRow): string | null {
  const order = draft.draft_order
  if (!order || order.length === 0) return null
  const idx = draft.current_pick_index
  if (idx < 0 || idx >= order.length) return null
  if (draft.method === 'snake' && draft.current_round % 2 === 0) {
    return order[order.length - 1 - idx]
  }
  return order[idx]
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ leagueId: string; draftId: string }> },
) {
  const { leagueId, draftId } = await params
  const body = await req.json().catch(() => null) as
    | { team_id?: string; league_player_id?: string }
    | null
  if (!body?.team_id || !body?.league_player_id) {
    return NextResponse.json({ error: 'team_id, league_player_id 필요' }, { status: 400 })
  }

  const supabase = createClient()

  // 드래프트 조회
  const { data: draft } = await supabase
    .from('league_drafts')
    .select('id, league_id, quarter_id, status, draft_order, current_pick_index, current_round, total_picks, method, pick_seconds, is_test, started_at, pick_deadline')
    .eq('id', draftId)
    .eq('league_id', leagueId)
    .maybeSingle()
  if (!draft) return NextResponse.json({ error: '세션을 찾을 수 없습니다' }, { status: 404 })
  const d = draft as DraftRow
  if (d.status !== 'in_progress') {
    return NextResponse.json({ error: `진행 중이 아닙니다 (status=${d.status})` }, { status: 409 })
  }
  // 첫 픽은 시작 안내(약 9초)가 끝난 뒤에만(2026-12-03 운영진 — 픽이 먼저 되고 안내가 뒤늦게 나왔다).
  // 2026-12-17: 둘째 픽부터도 직전 카드 공개(+ 라운드 장면)가 끝난 뒤에만 — 카드를 「탭하여 닫기」로 일찍 닫은 팀장이
  //   바로 지명하면 다른 기기는 아직 앞 카드를 보는 중이라 카드·목소리가 겹쳤다. 1.5초는 기기 시계·네트워크 여유.
  {
    const { data: lastPick } = await supabase
      .from('league_draft_picks')
      .select('picked_at, round_number')
      .eq('draft_id', draftId)
      .order('pick_number', { ascending: false })
      .limit(1)
      .maybeSingle()
    const floor = revealFloorMs(lastPick as { picked_at: string; round_number: number } | null, d.current_round, d.started_at)
    if (Date.now() < floor - (d.total_picks === 0 ? 0 : 1_500)) {
      return NextResponse.json({ error: d.total_picks === 0 ? '시작 안내 중이에요. 잠시 뒤에 지명해 주세요.' : '앞 지명 공개 중이에요. 잠시 뒤에 지명해 주세요.', code: 'revealing' }, { status: 409 })
    }
  }

  // 마감 + 유예(10초)까지 지났으면 손 지명은 받지 않는다(2026-12-04 점검) — 그때부터는 자동 지명 차례다.
  //   종전엔 시간 제한 없이 받아, 자동 지명과 손 지명이 같은 차례를 두고 다퉜다. 3초는 화면·네트워크 여유.
  if (graceOver(d.pick_deadline, Date.now(), 3_000)) {
    return NextResponse.json({ error: '시간이 지나 자동 지명 중이에요' }, { status: 409 })
  }

  // 단장 코드 검증
  const auth = await verifyDraftCode(req, leagueId, d.quarter_id, body.team_id)
  if (!auth.valid) {
    return NextResponse.json({ error: '단장 코드 인증 실패' }, { status: 401 })
  }

  // 본인 차례 확인
  const expectedTeamId = teamOnTurn(d)
  if (expectedTeamId !== body.team_id) {
    return NextResponse.json(
      { error: `본인 차례가 아닙니다 (현재 차례: ${expectedTeamId})` },
      { status: 403 },
    )
  }

  // 선수가 이 팀 소속인지 + 드래프트 풀 대상인지 + 이미 픽되지 않았는지
  //   league_id 대신 team_id 로 확인한다 — 명단이 공유되므로 대회 화면에서만 추가된
  //   선수도 이 리그의 드래프트 대상일 수 있다(풀 자체는 league_draft_pool 이 이미 좁힌다).
  const teamId = await resolveTeamId(leagueId)
  const [{ data: player }, { data: inPool }, { data: existPick }] = await Promise.all([
    supabase
      .from('league_players')
      .select('id')
      .eq('id', body.league_player_id)
      .eq('team_id', teamId)
      .maybeSingle(),
    supabase
      .from('league_draft_pool')
      .select('league_player_id')
      .eq('draft_id', draftId)
      .eq('league_player_id', body.league_player_id)
      .maybeSingle(),
    supabase
      .from('league_draft_picks')
      .select('id')
      .eq('draft_id', draftId)
      .eq('league_player_id', body.league_player_id)
      .maybeSingle(),
  ])
  if (!player) return NextResponse.json({ error: '해당 선수가 이 리그에 없습니다' }, { status: 400 })
  if (!inPool) return NextResponse.json({ error: '드래프트 대상(풀)에 없는 선수입니다' }, { status: 400 })
  if (existPick) return NextResponse.json({ error: '이미 픽된 선수입니다' }, { status: 409 })

  // pick_number 계산
  const pickNumber = d.total_picks + 1
  const roundNumber = d.current_round

  // 1) 픽 기록
  const { error: pickErr } = await supabase
    .from('league_draft_picks')
    .insert({
      draft_id: draftId,
      pick_number: pickNumber,
      round_number: roundNumber,
      team_id: body.team_id,
      league_player_id: body.league_player_id,
      picked_by_code_id: auth.codeId ?? null,
    })
  if (pickErr) {
    // UNIQUE 충돌 = 동시 픽
    if (pickErr.code === '23505') {
      return NextResponse.json({ error: '동시 픽 충돌 — 다시 시도하세요' }, { status: 409 })
    }
    return NextResponse.json({ error: pickErr.message }, { status: 500 })
  }

  // 2) 분기 소속(league_player_quarters)은 여기서 쓰지 않는다(2026-11-10 운영진) —
  //    드래프트가 끝나면 운영진이 「리그에 반영」(admin …/drafts/[draftId]/apply)을 눌러 한 번에 쓴다.

  // 3) 드래프트 진행 상태 갱신
  //    다음 인덱스 = current_pick_index + 1
  //    인덱스가 draft_order.length 도달하면 새 라운드 시작 (인덱스 0, round++)
  let nextIndex = d.current_pick_index + 1
  let nextRound = d.current_round
  if (nextIndex >= d.draft_order.length) {
    nextRound = d.current_round + 1
    nextIndex = 0
  }
  const newTotalPicks = pickNumber

  // 풀의 모든 선수가 픽되면 자동 완료. 마지막 한 명까지 팀장이 직접 뽑는다(자동 붙임 폐지, 2026-12-17 운영진)
  const { data: poolRows } = await supabase.from('league_draft_pool').select('league_player_id').eq('draft_id', draftId)
  const poolCount = (poolRows ?? []).length
  const lastPick = newTotalPicks
  const isComplete = poolCount > 0 && lastPick >= poolCount

  // 완료 픽이면 라운드를 올리지 않는다 — 올리면 완료 후 "6라운드"로 표시되고
  // 픽 기록표에 아무도 없는 마지막 줄이 하나 더 생긴다.
  const finalRound = isComplete ? roundNumber : nextRound

  const { data: updated, error: updErr } = await supabase
    .from('league_drafts')
    .update({
      current_pick_index: nextIndex,
      current_round: finalRound,
      total_picks: lastPick,
      // 시계는 클라이언트가 공개 연출을 닫은 뒤 start-clock 으로 시작한다.
      // (여기서 마감을 걸면 4.5초~13.5초짜리 픽 공개가 도는 동안 다음 단장의 시간이 먼저 흐른다)
      ...(isComplete
        ? { status: 'completed', completed_at: new Date().toISOString(), pick_deadline: null }
        : { pick_deadline: null }),
    })
    .eq('id', draftId)
    // 진행 칸이 그사이 바뀌지 않았을 때만(2026-11-10 리뷰) — 실패하면 방금 넣은 픽을 지워 픽 기록과 진행 칸을 맞춘다.
    //   종전엔 갱신이 실패하면 픽만 남아 다음 픽이 같은 번호로 계속 충돌(409)해 드래프트가 멈췄다.
    .eq('total_picks', d.total_picks)
    .select()
    .maybeSingle()
  if (updErr || !updated) {
    // 방금 넣은 내 픽 한 줄만 지운다 — 다른 지명을 함께 지우지 않게(2026-12-17)
    await supabase.from('league_draft_picks').delete().eq('draft_id', draftId).eq('pick_number', pickNumber).eq('league_player_id', body.league_player_id)
    return NextResponse.json({ error: updErr ? updErr.message : '동시 픽 충돌 — 다시 시도하세요' }, { status: updErr ? 500 : 409 })
  }

  return NextResponse.json({
    ok: true,
    pick: { pick_number: pickNumber, round_number: roundNumber, team_id: body.team_id, league_player_id: body.league_player_id },
    next_team_id: teamOnTurn(updated as DraftRow),
    draft: updated,
  })
}
